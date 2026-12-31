import crypto from 'crypto';
import nodemailer from 'nodemailer';
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { AttributionSnapshot, LocaleCode } from '@/lib/attribution';
import { SMTP_TIMEOUT_MS, sendMailWithRetry } from '@/lib/mail-retry';
import { resolvePartnerPilotForSignup } from '@/lib/partner-pilot';
import { MAX_EMAIL_LENGTH, countLoginCodeAttempt } from '@/lib/auth-limits';

const SESSION_COOKIE_NAME = 'werkcv_session';
const LOGIN_CODE_TTL_MINUTES = 15;
const SESSION_TTL_DAYS = 30;

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getAuthSecret(): string {
    return process.env.AUTH_SESSION_SECRET || 'dev-auth-secret-change-me';
}

function hashValue(value: string): string {
    return crypto
        .createHash('sha256')
        .update(`${getAuthSecret()}:${value}`)
        .digest('hex');
}

function generateCode(): string {
    return String(crypto.randomInt(100000, 1000000));
}

export function normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
}

function getEmailTransporter() {
    const host = process.env.SMTP_HOST;
    const port = Number(process.env.SMTP_PORT || 587);
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;
    if (!host || !user || !pass) return null;

    return nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass },
        // 5 s made about 1 in 14 login-code mails fail in Oct 2026 (lib/mail-retry.ts).
        connectionTimeout: SMTP_TIMEOUT_MS,
        greetingTimeout: SMTP_TIMEOUT_MS,
        socketTimeout: SMTP_TIMEOUT_MS,
    });
}

export function isValidEmail(email: string): boolean {
    return email.length <= MAX_EMAIL_LENGTH && emailRegex.test(email);
}

function buildUserAttributionData(attribution: AttributionSnapshot | null) {
    const sourceLocale = attribution?.firstTouchPath?.startsWith('/en') ? 'en' : attribution?.locale || null;

    return {
        attribution: (attribution || undefined) as Prisma.InputJsonValue | undefined,
        sourceCluster: attribution?.firstTouchCluster || null,
        sourceLocale,
        sourcePath: attribution?.firstTouchPath || null,
    };
}

export async function requestEmailLoginCode(
    emailInput: string,
    locale: LocaleCode = 'nl'
): Promise<{ devCode?: string }> {
    const email = normalizeEmail(emailInput);
    if (!isValidEmail(email)) {
        throw new Error('INVALID_EMAIL');
    }

    const code = generateCode();
    const codeHash = hashValue(code);
    const expiresAt = new Date(Date.now() + LOGIN_CODE_TTL_MINUTES * 60 * 1000);

    await prisma.loginCode.create({
        data: {
            email,
            codeHash,
            expiresAt,
        },
    });

    const useLocalDevCode = process.env.NODE_ENV !== 'production' && process.env.AUTH_DEV_CODE !== 'false';
    if (useLocalDevCode) {
        console.log(`auth_dev_code ${email} ${code}`);
        return { devCode: code };
    }

    const transporter = getEmailTransporter();
    const from = process.env.AUTH_FROM_EMAIL || process.env.SMTP_USER || 'noreply@werkcv.nl';
    if (transporter) {
        try {
            const isEnglish = locale === 'en';
            await sendMailWithRetry(() => transporter.sendMail({
                from,
                to: email,
                subject: isEnglish ? 'Your WerkCV login code' : 'Je WerkCV login code',
                text: isEnglish
                    ? `Your login code is ${code}. This code expires in ${LOGIN_CODE_TTL_MINUTES} minutes.`
                    : `Je login code is ${code}. Deze code verloopt over ${LOGIN_CODE_TTL_MINUTES} minuten.`,
                html: isEnglish
                    ? `<p>Your login code is <strong>${code}</strong>.</p><p>This code expires in ${LOGIN_CODE_TTL_MINUTES} minutes.</p>`
                    : `<p>Je login code is <strong>${code}</strong>.</p><p>Deze code verloopt over ${LOGIN_CODE_TTL_MINUTES} minuten.</p>`,
            }), {
                // The error type only, never the address or the code.
                onFailure: (info) => console.error('auth_smtp_send_failed', info),
            });
            return {};
        } catch (error) {
            if (process.env.NODE_ENV === 'production') throw error;

            // Local development should remain usable when the configured SMTP
            // provider is unreachable or has an expired credential. The code
            // is shown only by the development login UI; production never uses
            // this fallback.
            console.warn('auth_smtp_failed_dev_fallback', {
                errorType: error instanceof Error ? error.name : 'UNKNOWN',
            });
        }
    }

    if (process.env.NODE_ENV === 'production') {
        throw new Error('SMTP_NOT_CONFIGURED');
    }
    console.log(`auth_dev_code ${email} ${code}`);
    return { devCode: code };
}

export async function createSessionForVerifiedEmail(
    emailInput: string,
    attribution: AttributionSnapshot | null = null
): Promise<{ token: string; userId: string; isNewUser: boolean }> {
    const email = normalizeEmail(emailInput);
    if (!isValidEmail(email)) {
        throw new Error('INVALID_EMAIL');
    }

    const now = new Date();
    const existingUser = await prisma.user.findUnique({
        where: { email },
    });
    const isNewUser = !existingUser;
    const partnerPilot = isNewUser ? resolvePartnerPilotForSignup(attribution, now) : null;
    const user = existingUser || await prisma.user.create({
        data: {
            email,
            ...buildUserAttributionData(attribution),
        },
    });

    if (partnerPilot) {
        try {
            const expiresAt = new Date(now.getTime() + partnerPilot.durationDays * 24 * 60 * 60 * 1000);

            await prisma.pilotAccess.upsert({
                where: { userId: user.id },
                update: {
                    expiresAt,
                    notes: partnerPilot.notes,
                },
                create: {
                    userId: user.id,
                    expiresAt,
                    notes: partnerPilot.notes,
                },
            });

            await prisma.analyticsEvent.create({
                data: {
                    event: 'partner_pilot_granted',
                    path: attribution?.firstTouchPath || null,
                    cluster: attribution?.firstTouchCluster || null,
                    properties: {
                        userId: user.id,
                        utmSource: attribution?.utmSource || '',
                        utmCampaign: attribution?.utmCampaign || '',
                        durationDays: partnerPilot.durationDays,
                        expiresAt: expiresAt.toISOString(),
                    } as Prisma.InputJsonValue,
                    attribution: (attribution || undefined) as Prisma.InputJsonValue | undefined,
                },
            });
        } catch (error) {
            console.error('partner_pilot_grant_failed', error);
        }
    }

    const token = crypto.randomBytes(32).toString('hex');
    await prisma.session.create({
        data: {
            tokenHash: hashValue(token),
            userId: user.id,
            expiresAt: new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000),
        },
    });

    return { token, userId: user.id, isNewUser };
}

export async function verifyEmailLoginCode(
    emailInput: string,
    codeInput: string,
    attribution: AttributionSnapshot | null = null
): Promise<{ token: string; userId: string; isNewUser: boolean } | null> {
    const email = normalizeEmail(emailInput);
    const code = codeInput.trim();
    if (!isValidEmail(email) || !/^\d{6}$/.test(code)) return null;

    const now = new Date();
    const record = await prisma.loginCode.findFirst({
        where: {
            email,
            usedAt: null,
            expiresAt: { gt: now },
        },
        orderBy: { createdAt: 'desc' },
    });

    if (!record) return null;

    // At most MAX_CODE_ATTEMPTS tries per code; then it is marked used so it stays dead after a restart.
    const attempt = countLoginCodeAttempt(record.id);
    const burn = () => prisma.loginCode.update({ where: { id: record.id }, data: { usedAt: now } });
    if (!attempt.allowed) {
        await burn();
        return null;
    }
    if (record.codeHash !== hashValue(code)) {
        if (attempt.lastAttempt) await burn();
        return null;
    }

    await prisma.loginCode.update({
        where: { id: record.id },
        data: { usedAt: now },
    });

    return createSessionForVerifiedEmail(email, attribution);
}

export function applySessionCookie(response: NextResponse, token: string) {
    response.cookies.set({
        name: SESSION_COOKIE_NAME,
        value: token,
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: SESSION_TTL_DAYS * 24 * 60 * 60,
    });
}

export function clearSessionCookie(response: NextResponse) {
    response.cookies.set({
        name: SESSION_COOKIE_NAME,
        value: '',
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: 0,
    });
}

async function findSessionByToken(token: string) {
    const tokenHash = hashValue(token);
    const now = new Date();
    const session = await prisma.session.findUnique({
        where: { tokenHash },
        include: { user: true },
    });
    if (!session) return null;
    if (session.expiresAt <= now) return null;
    return session;
}

export async function getCurrentUser() {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return null;
    const session = await findSessionByToken(token);
    return session?.user ?? null;
}

export async function getCurrentUserFromRequest(request: NextRequest) {
    const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return null;
    const session = await findSessionByToken(token);
    return session?.user ?? null;
}

export async function deleteCurrentSession(request: NextRequest) {
    const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return;
    const tokenHash = hashValue(token);
    await prisma.session.deleteMany({ where: { tokenHash } });
}
