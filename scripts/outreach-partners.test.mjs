import assert from "node:assert/strict";
import test from "node:test";
import {
  buildNextStepDraft,
  clampLimit,
  classifySmtpError,
  DEFAULT_CAMPAIGN_FILE,
  extractOrgDomain,
  FOLLOWUP1_DELAY_DAYS,
  isWithinB2BSendWindow,
  loadCampaignTargets,
  MAX_DAILY_CAP,
  STEP_TYPES,
} from "./outreach-partners.mjs";

test("isWithinB2BSendWindow allows Mon–Thu 09:00–16:30 Amsterdam and blocks Fridays, weekends, and evenings", () => {
  // Monday Jan 4, 2027 10:00 CET = 09:00 UTC
  assert.equal(isWithinB2BSendWindow(new Date("2027-01-04T09:00:00Z")), true);
  // Thursday Jan 7, 2027 16:30 CET = 15:30 UTC
  assert.equal(isWithinB2BSendWindow(new Date("2027-01-07T15:30:00Z")), true);
  // Friday Jan 8, 2027 10:00 CET = 09:00 UTC (Fridays blocked per NL B2B deliverability guidance)
  assert.equal(isWithinB2BSendWindow(new Date("2027-01-08T09:00:00Z")), false);
  // Monday Jan 4, 2027 08:45 CET = 07:45 UTC (too early)
  assert.equal(isWithinB2BSendWindow(new Date("2027-01-04T07:45:00Z")), false);
  // Monday Jan 4, 2027 17:00 CET = 16:00 UTC (too late)
  assert.equal(isWithinB2BSendWindow(new Date("2027-01-04T16:00:00Z")), false);
  // Saturday Jan 2, 2027 11:00 CET = 10:00 UTC (weekend)
  assert.equal(isWithinB2BSendWindow(new Date("2027-01-02T10:00:00Z")), false);
});

test("clampLimit enforces safe Hostinger daily cap", () => {
  assert.equal(clampLimit(6), 6);
  assert.equal(clampLimit(50), MAX_DAILY_CAP);
  assert.equal(clampLimit(-1), 6);
  assert.equal(clampLimit("invalid"), 6);
});

test("buildNextStepDraft schedules max 1 follow-up (7 days / 5 business days) then auto-pauses", () => {
  const target = {
    replySubject: "Re: Test",
    followup1: "Followup 1",
  };
  const s2 = buildNextStepDraft(STEP_TYPES.STEP1, target);
  assert.equal(s2?.type, STEP_TYPES.STEP2);
  assert.equal(s2?.delayDays, FOLLOWUP1_DELAY_DAYS);
  assert.equal(s2?.body, "Followup 1");
  assert.equal(buildNextStepDraft(STEP_TYPES.STEP2, target), null);
});

test("extractOrgDomain returns org domain for company emails and null for public webmail", () => {
  assert.equal(extractOrgDomain("commercial@sefa.nl"), "sefa.nl");
  assert.equal(extractOrgDomain("info@het2espoor.nl"), "het2espoor.nl");
  assert.equal(extractOrgDomain("coach@gmail.com"), null);
  assert.equal(extractOrgDomain("coach@ziggo.nl"), null);
});

test("classifySmtpError separates 5xx hard bounces from 4xx/timeout temporary deferrals", () => {
  assert.equal(classifySmtpError({ responseCode: 550, message: "550 5.1.1 User unknown" }), "hard_bounce");
  assert.equal(classifySmtpError(new Error("SMTP 554 permanent rejection")), "hard_bounce");
  assert.equal(classifySmtpError({ responseCode: 451, message: "451 Temporary local problem" }), "rate_or_temp");
  assert.equal(classifySmtpError({ code: "ETIMEDOUT", message: "Connection timeout" }), "rate_or_temp");
  assert.equal(classifySmtpError(new Error("Unexpected local error")), "other");
});

test("real campaign JSON loads cleanly with 30 unique compliant targets", () => {
  const targets = loadCampaignTargets(DEFAULT_CAMPAIGN_FILE);
  assert.equal(targets.length, 30);

  const studentCount = targets.filter((t) => t.segment === "studievereniging").length;
  const coachCount = targets.filter((t) => t.segment === "noloc_coach").length;
  assert.equal(studentCount, 15);
  assert.equal(coachCount, 15);

  for (const t of targets) {
    assert.ok(t.subject.length <= 75, `Subject too long for ${t.id}: ${t.subject}`);
    assert.ok(
      /stop/i.test(t.body),
      `Missing clear "stop" opt-out instruction matching mail-sync OPT_OUT_FIRST_WORD for ${t.id}`,
    );
    assert.ok(!/opzeggen/i.test(t.body), `Forbidden competitor cancel word in ${t.id}`);
    assert.ok(!/opzeggen/i.test(t.followup1), `Forbidden competitor cancel word in ${t.id} followup1`);
    const wordCount = t.body.split(/\s+/).filter(Boolean).length;
    assert.ok(wordCount <= 165, `Body too long (${wordCount} words) for ${t.id}`);
    if (t.addressType === "named_sole_proprietor") {
      assert.ok(
        t.body.includes("https://werkcv.nl/privacy"),
        `Missing AVG art. 14 privacy URL for named sole proprietor ${t.id}`,
      );
    }
  }
});
