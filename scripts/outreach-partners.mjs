import { randomUUID } from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath, pathToFileURL } from "url";
import { Pool } from "pg";
import { sendFollowupEmail } from "./followups-mailer.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_CAMPAIGN_FILE = path.join(__dirname, "data", "partner-outreach-2027-01.json");
export const CAMPAIGN_ID = "partner_outreach_2027_01";

export const STEP_TYPES = {
  STEP1: "partner_outreach_step1",
  STEP2: "partner_outreach_step2",
};

export const MAX_DAILY_CAP = 10;
export const DEFAULT_DAILY_LIMIT = 6;
export const FOLLOWUP1_DELAY_DAYS = 7; // >= 5 business days after initial email; max 1 follow-up then auto-pause
export const MAX_CONSECUTIVE_FAILURES = 2;
export const MAX_CAMPAIGN_BOUNCES = 2;
export const MAX_SYNC_AGE_MINUTES = 65;

const PUBLIC_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "hotmail.com",
  "hotmail.nl",
  "outlook.com",
  "outlook.nl",
  "live.com",
  "live.nl",
  "msn.com",
  "icloud.com",
  "me.com",
  "yahoo.com",
  "yahoo.nl",
  "proton.me",
  "protonmail.com",
  "ziggo.nl",
  "kpnmail.nl",
  "hetnet.nl",
  "planet.nl",
  "xs4all.nl",
  "casema.nl",
  "chello.nl",
  "upcmail.nl",
  "home.nl",
  "quicknet.nl",
]);

/**
 * Checks whether `now` falls inside Dutch B2B sending hours:
 * Monday–Thursday, 09:00–16:30 Europe/Amsterdam (Fridays skipped per NL B2B deliverability guidance).
 */
export function isWithinB2BSendWindow(now = new Date()) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Amsterdam",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = Object.fromEntries(
    formatter.formatToParts(now).map((p) => [p.type, p.value]),
  );
  const weekday = parts.weekday;
  if (!["Mon", "Tue", "Wed", "Thu"].includes(weekday)) return false;
  const hour = Number(parts.hour);
  const minute = Number(parts.minute);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return false;
  const totalMinutes = hour * 60 + minute;
  return totalMinutes >= 9 * 60 && totalMinutes <= 16 * 60 + 30;
}

export function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

export function extractOrgDomain(email) {
  const normalized = normalizeEmail(email);
  const atIndex = normalized.lastIndexOf("@");
  if (atIndex === -1) return null;
  const domain = normalized.slice(atIndex + 1);
  if (!domain || PUBLIC_EMAIL_DOMAINS.has(domain)) return null;
  return domain;
}

export function clampLimit(rawLimit) {
  const parsed = Number(rawLimit);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_DAILY_LIMIT;
  return Math.min(Math.floor(parsed), MAX_DAILY_CAP);
}

/**
 * Classifies an SMTP/mailer error for reputation-safe backoff:
 * - "hard_bounce" (5xx): permanently mark do_not_contact and count toward campaign bounce halt
 * - "rate_or_temp" (4xx / 451 / timeout): immediately abort current batch for 24h cooldown
 * - "other": count toward consecutive failure circuit breaker
 */
export function classifySmtpError(error) {
  const code = Number(error?.responseCode);
  const message = String(error?.message || error || "");
  const codeFromMsg = Number(message.match(/\b([45]\d\d)\b/)?.[1]);
  const numeric = Number.isFinite(code) && code >= 400 ? code : codeFromMsg;
  const errCode = String(error?.code || "").toUpperCase();

  if (Number.isFinite(numeric) && numeric >= 500 && numeric < 600) {
    return "hard_bounce";
  }
  if (
    (Number.isFinite(numeric) && numeric >= 400 && numeric < 500) ||
    ["ETIMEDOUT", "ESOCKET", "ECONNECTION", "ECONNRESET", "EAI_AGAIN"].includes(errCode) ||
    /timeout|rate.?limit|too many|try again later|temporarily deferred/i.test(message)
  ) {
    return "rate_or_temp";
  }
  return "other";
}

export function loadCampaignTargets(filePath = DEFAULT_CAMPAIGN_FILE) {
  const raw = fs.readFileSync(filePath, "utf8");
  const data = JSON.parse(raw);
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error(`Campaign file ${filePath} must contain a non-empty JSON array`);
  }
  const seen = new Set();
  const active = [];
  for (let idx = 0; idx < data.length; idx += 1) {
    const item = data[idx];
    if (item.doNotEmail === true) {
      continue;
    }
    const email = normalizeEmail(item.email);
    if (!email || !email.includes("@")) {
      throw new Error(`Invalid email at index ${idx}: ${item.email}`);
    }
    if (seen.has(email)) {
      throw new Error(`Duplicate target email in campaign: ${email}`);
    }
    seen.add(email);
    for (const field of ["name", "segment", "subject", "body", "followup1"]) {
      if (typeof item[field] !== "string" || !item[field].trim()) {
        throw new Error(`Missing required field "${field}" for ${email}`);
      }
    }
    if (item.addressType === "named_sole_proprietor" && !item.body.includes("werkcv.nl/privacy")) {
      throw new Error(`AVG art. 14 privacy notice URL missing for named sole proprietor: ${email}`);
    }
    active.push({
      ...item,
      email,
      orgDomain: extractOrgDomain(email),
      replySubject: item.subject.startsWith("Re:") ? item.subject : `Re: ${item.subject}`,
    });
  }
  return active;
}

/**
 * Schedules at most 1 follow-up (>= 5 business days / 7 calendar days later), then auto-pauses.
 */
export function buildNextStepDraft(currentType, target) {
  if (currentType === STEP_TYPES.STEP1) {
    return {
      type: STEP_TYPES.STEP2,
      subject: target.replySubject,
      body: target.followup1,
      delayDays: FOLLOWUP1_DELAY_DAYS,
    };
  }
  return null;
}

function preview(targets, { segment }) {
  const filtered = segment ? targets.filter((t) => t.segment === segment) : targets;
  console.log(`Campaign: ${CAMPAIGN_ID} | Active Sendable Targets: ${filtered.length}\n`);
  for (const t of filtered) {
    console.log(`================================================================`);
    console.log(`[${t.id}] ${t.name} (${t.segment}, ${t.locale}, ${t.addressType || "role"}) -> ${t.email}`);
    console.log(`Hook: ${t.personalizationFact}`);
    console.log(`Code: ${t.couponCode} | Subject: ${t.subject}`);
    console.log(`----------------------------------------------------------------`);
    console.log(t.body);
    console.log(`\n--- Follow-up after 5 business days (${t.replySubject}) ---\n${t.followup1}\n`);
  }
}

async function hasTargetBlocker(pool, email, orgDomain) {
  // 1. Contact explicitly paused or opted out
  const { rows: contactRows } = await pool.query(
    `SELECT status FROM "FollowupContact" WHERE LOWER(email) = $1 AND status <> 'active' LIMIT 1`,
    [email],
  );
  if (contactRows.length > 0) {
    return `contact_${contactRows[0].status}`;
  }

  // 2. Direct inbound reply from recipient address
  const { rows: directReply } = await pool.query(
    `SELECT 1 FROM "EmailMessage" WHERE LOWER(email) = $1 AND direction = 'inbound' LIMIT 1`,
    [email],
  );
  if (directReply.length > 0) {
    return "inbound_reply_received";
  }

  // 3. Inbound reply from any colleague on the same organizational domain (skipping public webmail)
  if (orgDomain) {
    const { rows: domainReply } = await pool.query(
      `SELECT 1 FROM "EmailMessage"
       WHERE direction = 'inbound'
         AND LOWER(SPLIT_PART(email, '@', 2)) = $1
       LIMIT 1`,
      [orgDomain],
    );
    if (domainReply.length > 0) {
      return "org_domain_reply_received";
    }
  }

  // 4. Inbound bounce / DSN referencing this recipient address
  const { rows: bounceRows } = await pool.query(
    `SELECT 1 FROM "EmailMessage"
     WHERE direction = 'inbound'
       AND (
         LOWER(COALESCE("fromAddress", email)) LIKE '%mailer-daemon%'
         OR LOWER(COALESCE("fromAddress", email)) LIKE '%postmaster%'
         OR LOWER(COALESCE(subject, '')) LIKE '%undeliverable%'
         OR LOWER(COALESCE(subject, '')) LIKE '%delivery status%'
       )
       AND LOWER(COALESCE("bodyPreview", '') || ' ' || COALESCE(subject, '')) LIKE $1
     LIMIT 1`,
    [`%${email}%`],
  );
  if (bounceRows.length > 0) {
    return "inbound_bounce_detected";
  }

  return null;
}

async function isMailboxSyncFresh(pool) {
  const { rows: inboxRows } = await pool.query(
    `SELECT MAX("lastSyncedAt") AS last_synced FROM "MailboxSyncState" WHERE LOWER(folder) LIKE '%inbox%'`,
  );
  let rawLastSynced = inboxRows[0]?.last_synced || null;
  if (!rawLastSynced) {
    const { rows } = await pool.query(`SELECT MAX("lastSyncedAt") AS last_synced FROM "MailboxSyncState"`);
    rawLastSynced = rows[0]?.last_synced || null;
  }
  const lastSynced = rawLastSynced ? new Date(rawLastSynced) : null;
  if (!lastSynced || Number.isNaN(lastSynced.getTime())) {
    return { fresh: false, ageMinutes: null };
  }
  const ageMinutes = Math.round((Date.now() - lastSynced.getTime()) / 60_000);
  return { fresh: ageMinutes <= MAX_SYNC_AGE_MINUTES, ageMinutes };
}

async function seed(pool, targets, { dryRun, autoApprove, campaignId }) {
  const summary = {
    mode: dryRun ? "seed-dry-run" : "seed",
    campaignId,
    initialStatus: autoApprove ? "approved" : "draft",
    totalTargets: targets.length,
    inserted: 0,
    skippedExisting: 0,
    skippedBlocked: 0,
  };

  for (const target of targets) {
    const blocker = await hasTargetBlocker(pool, target.email, target.orgDomain);
    if (blocker) {
      summary.skippedBlocked += 1;
      continue;
    }

    if (dryRun) {
      summary.inserted += 1;
      continue;
    }

    const status = autoApprove ? "approved" : "draft";
    const reason = `${target.segment} | ${target.name} | code=${target.couponCode} | ${target.personalizationFact}`.slice(0, 240);
    const res = await pool.query(
      `INSERT INTO "FollowupTask"
        (id, email, type, status, reason, "draftSubject", "draftBody", "dueAt", "relatedCvId", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), $8, NOW(), NOW())
       ON CONFLICT (email, type, "relatedCvId") DO NOTHING`,
      [
        randomUUID(),
        target.email,
        STEP_TYPES.STEP1,
        status,
        reason,
        target.subject,
        target.body,
        campaignId,
      ],
    );

    if (res.rowCount === 1) {
      summary.inserted += 1;
      await pool.query(
        `INSERT INTO "FollowupContact" (id, email, source, status, notes, "createdAt", "updatedAt")
         VALUES ($1, $2, $3, 'active', $4, NOW(), NOW())
         ON CONFLICT (email) DO NOTHING`,
        [randomUUID(), target.email, `${campaignId}:${target.segment}`, target.name],
      );
    } else {
      summary.skippedExisting += 1;
    }
  }

  console.log(JSON.stringify(summary));
}

async function approve(pool, { campaignId, segment, targets }) {
  const allowedEmails = segment
    ? targets.filter((t) => t.segment === segment).map((t) => t.email)
    : targets.map((t) => t.email);

  const res = await pool.query(
    `UPDATE "FollowupTask"
     SET status = 'approved', "updatedAt" = NOW()
     WHERE "relatedCvId" = $1
       AND status = 'draft'
       AND LOWER(email) = ANY($2::text[])`,
    [campaignId, allowedEmails],
  );
  console.log(JSON.stringify({ mode: "approve", campaignId, segment: segment || "all", approvedCount: res.rowCount }));
}

async function statusReport(pool, { campaignId }) {
  const { rows: byStep } = await pool.query(
    `SELECT type, status, "skippedReason", COUNT(*)::int AS cnt
     FROM "FollowupTask"
     WHERE "relatedCvId" = $1
     GROUP BY 1, 2, 3
     ORDER BY 1, 2, 3`,
    [campaignId],
  );
  const { rows: replies } = await pool.query(
    `SELECT DISTINCT LOWER(m.email) AS email, MAX(m."receivedAt") AS last_reply, MAX(m.subject) AS subject
     FROM "EmailMessage" m
     WHERE m.direction = 'inbound'
       AND LOWER(m.email) IN (SELECT LOWER(email) FROM "FollowupTask" WHERE "relatedCvId" = $1)
     GROUP BY 1
     ORDER BY 2 DESC`,
    [campaignId],
  );
  const syncState = await isMailboxSyncFresh(pool);
  console.log(JSON.stringify({ mode: "status", campaignId, mailboxSync: syncState, tasks: byStep, replies }, null, 2));
}

async function sendDue(pool, targets, { confirm, limit, campaignId, forceWindow, skipSyncCheck, delayMs }) {
  if (!confirm) {
    console.log(JSON.stringify({ mode: "send", skipped: "missing_confirm_flag" }));
    return;
  }
  if (!forceWindow && !isWithinB2BSendWindow()) {
    console.log(JSON.stringify({ mode: "send", skipped: "outside_mon_thu_0900_1630_amsterdam" }));
    return;
  }

  // Gate 1: Verify IMAP reply/bounce sync ran within the last 65 minutes
  if (!skipSyncCheck) {
    const syncState = await isMailboxSyncFresh(pool);
    if (!syncState.fresh) {
      console.log(JSON.stringify({ mode: "send", campaignId, skipped: "mailbox_sync_stale", ageMinutes: syncState.ageMinutes }));
      return;
    }
  }

  // Gate 2: Campaign-wide hard-bounce halt (>= 2 bounces stops entire campaign)
  const { rows: [bounceCountRow] } = await pool.query(
    `SELECT COUNT(*)::int AS cnt
     FROM "FollowupTask"
     WHERE "relatedCvId" = $1
       AND "skippedReason" IN ('smtp_5xx_hard_bounce', 'inbound_bounce_detected')`,
    [campaignId],
  );
  let totalBounces = bounceCountRow?.cnt || 0;
  if (totalBounces >= MAX_CAMPAIGN_BOUNCES) {
    console.log(JSON.stringify({ mode: "send", campaignId, totalBounces, skipped: "bounce_circuit_breaker" }));
    return;
  }

  const targetByEmail = new Map(targets.map((t) => [t.email, t]));
  const safeLimit = clampLimit(limit);

  // Gate 3: Enforce daily total cap across the entire campaign for current Amsterdam calendar day
  const { rows: [sentTodayRow] } = await pool.query(
    `SELECT COUNT(*)::int AS cnt
     FROM "FollowupTask"
     WHERE "relatedCvId" = $1
       AND status = 'sent'
       AND ("sentAt" AT TIME ZONE 'Europe/Amsterdam')::date = (NOW() AT TIME ZONE 'Europe/Amsterdam')::date`,
    [campaignId],
  );
  const sentToday = sentTodayRow?.cnt || 0;
  const remainingQuota = Math.max(0, MAX_DAILY_CAP - sentToday);
  const effectiveLimit = Math.min(safeLimit, remainingQuota);

  if (effectiveLimit === 0) {
    console.log(JSON.stringify({ mode: "send", campaignId, sentToday, skipped: "daily_cap_reached" }));
    return;
  }

  const { rows: dueTasks } = await pool.query(
    `SELECT id, LOWER(email) AS email, type, "draftSubject", "draftBody"
     FROM "FollowupTask"
     WHERE "relatedCvId" = $1
       AND type = ANY($2::text[])
       AND status = 'approved'
       AND "sentAt" IS NULL
       AND "dueAt" <= NOW()
     ORDER BY "dueAt" ASC, "createdAt" ASC
     LIMIT $3`,
    [campaignId, Object.values(STEP_TYPES), effectiveLimit],
  );

  const result = {
    mode: "send",
    campaignId,
    sentTodayBefore: sentToday,
    due: dueTasks.length,
    sent: 0,
    skipped: 0,
    followupsScheduled: 0,
    failed: 0,
    hardBounces: 0,
    abortedByRateLimit: false,
    abortedByBounceLimit: false,
    abortedByCircuitBreaker: false,
  };

  let consecutiveFailures = 0;

  for (let i = 0; i < dueTasks.length; i += 1) {
    const task = dueTasks[i];
    const target = targetByEmail.get(task.email);
    const orgDomain = target?.orgDomain || extractOrgDomain(task.email);

    const blocker = await hasTargetBlocker(pool, task.email, orgDomain);
    if (blocker) {
      result.skipped += 1;
      await pool.query(
        `UPDATE "FollowupTask"
         SET status = 'skipped', "skippedReason" = $2, "updatedAt" = NOW()
         WHERE id = $1`,
        [task.id, blocker],
      );
      continue;
    }

    const claimed = await pool.query(
      `UPDATE "FollowupTask"
       SET status = 'sending', "updatedAt" = NOW()
       WHERE id = $1 AND status = 'approved' AND "sentAt" IS NULL`,
      [task.id],
    );
    if (claimed.rowCount !== 1) continue;

    try {
      const { messageId } = await sendFollowupEmail({
        to: task.email,
        subject: task.draftSubject,
        text: task.draftBody,
      });

      await pool.query(
        `UPDATE "FollowupTask"
         SET status = 'sent', "sentAt" = NOW(), "updatedAt" = NOW()
         WHERE id = $1`,
        [task.id],
      );
      await pool.query(
        `INSERT INTO "EmailMessage"
          (id, email, direction, subject, "bodyPreview", "messageId", "sentAt", "createdAt")
         VALUES ($1, $2, 'outbound', $3, $4, $5, NOW(), NOW())
         ON CONFLICT ("messageId") DO NOTHING`,
        [randomUUID(), task.email, task.draftSubject, task.draftBody, messageId || `outreach:${task.id}`],
      );

      result.sent += 1;
      consecutiveFailures = 0;

      // Schedule max 1 follow-up (>= 5 business days later), then auto-pause
      const nextStep = target ? buildNextStepDraft(task.type, target) : null;
      if (nextStep) {
        const queued = await pool.query(
          `INSERT INTO "FollowupTask"
            (id, email, type, status, reason, "draftSubject", "draftBody", "dueAt", "relatedCvId", "createdAt", "updatedAt")
           VALUES ($1, $2, $3, 'approved', $4, $5, $6, NOW() + make_interval(days => $7::int), $8, NOW(), NOW())
           ON CONFLICT (email, type, "relatedCvId") DO NOTHING`,
          [
            randomUUID(),
            task.email,
            nextStep.type,
            `Auto follow-up (5bd) after ${task.type} for ${target.name}`,
            nextStep.subject,
            nextStep.body,
            nextStep.delayDays,
            campaignId,
          ],
        );
        if (queued.rowCount === 1) result.followupsScheduled += 1;
      }

      // Human-like pacing between sends (default 90–180s jitter) to protect contact@werkcv.nl reputation
      if (i < dueTasks.length - 1) {
        const waitMs = delayMs !== null ? delayMs : 90_000 + Math.floor(Math.random() * 90_000);
        if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
      }
    } catch (error) {
      result.failed += 1;
      const errKind = classifySmtpError(error);
      console.error("partner_outreach_send_failed", task.id, errKind, error instanceof Error ? error.message : String(error));

      if (errKind === "hard_bounce") {
        result.hardBounces += 1;
        totalBounces += 1;
        await pool.query(
          `UPDATE "FollowupTask"
           SET status = 'skipped', "skippedReason" = 'smtp_5xx_hard_bounce', "updatedAt" = NOW()
           WHERE id = $1`,
          [task.id],
        );
        await pool.query(
          `UPDATE "FollowupContact"
           SET status = 'do_not_contact', notes = COALESCE(notes, '') || ' [5xx bounce]', "updatedAt" = NOW()
           WHERE LOWER(email) = $1`,
          [task.email],
        );
        if (totalBounces >= MAX_CAMPAIGN_BOUNCES) {
          result.abortedByBounceLimit = true;
          break;
        }
      } else if (errKind === "rate_or_temp") {
        await pool.query(
          `UPDATE "FollowupTask"
           SET status = 'approved', "updatedAt" = NOW()
           WHERE id = $1 AND status = 'sending'`,
          [task.id],
        );
        result.abortedByRateLimit = true;
        break;
      } else {
        consecutiveFailures += 1;
        await pool.query(
          `UPDATE "FollowupTask"
           SET status = 'approved', "updatedAt" = NOW()
           WHERE id = $1 AND status = 'sending'`,
          [task.id],
        );
        if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
          result.abortedByCircuitBreaker = true;
          break;
        }
      }
    }
  }

  console.log(JSON.stringify(result));
}

async function main() {
  const argv = process.argv.slice(2);
  const args = new Set(argv);
  const getArg = (prefix) => argv.find((a) => a.startsWith(prefix))?.slice(prefix.length);

  const filePath = getArg("--file=") || DEFAULT_CAMPAIGN_FILE;
  const campaignId = getArg("--campaign=") || CAMPAIGN_ID;
  const segment = getArg("--segment=") || null;
  const limit = getArg("--limit=") || DEFAULT_DAILY_LIMIT;
  const delayArg = getArg("--delay-ms=");
  const delayMs = delayArg !== undefined ? Number(delayArg) : null;

  const targets = loadCampaignTargets(filePath);

  if (args.has("--preview")) {
    preview(targets, { segment });
    return;
  }

  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required");
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    if (args.has("--status")) {
      await statusReport(pool, { campaignId });
    } else if (args.has("--approve")) {
      await approve(pool, { campaignId, segment, targets });
    } else if (args.has("--send")) {
      await sendDue(pool, targets, {
        confirm: args.has("--confirm"),
        limit,
        campaignId,
        forceWindow: args.has("--force-window"),
        skipSyncCheck: args.has("--skip-sync-check"),
        delayMs,
      });
    } else {
      await seed(pool, targets, {
        dryRun: args.has("--dry-run"),
        autoApprove: args.has("--auto-approve"),
        campaignId,
      });
    }
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error("partner_outreach_failed", error?.code || "", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
