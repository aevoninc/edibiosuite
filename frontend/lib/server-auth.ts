import { createHmac, createVerify, randomBytes, scrypt as scryptCallback, timingSafeEqual, X509Certificate } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const firebaseCertificateUrl = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const staffCookieName = 'edibio_staff_session';

type FirebaseIdentity = {
    kind: 'firebase';
    uid: string;
    email?: string;
    emailVerified: boolean;
};

type StaffIdentity = {
    kind: 'staff';
    uid: string;
    companyId: string;
    teamMemberId: string;
    role: string;
};

export type RequestIdentity = FirebaseIdentity | StaffIdentity;

let firebaseCertificates: Record<string, string> = {};
let firebaseCertificatesExpireAt = 0;

function decodeJsonSegment<T>(segment: string): T | null {
    try {
        return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8')) as T;
    } catch {
        return null;
    }
}

function getCookie(request: Request, name: string): string | null {
    const cookieHeader = request.headers.get('cookie');
    if (!cookieHeader) return null;

    for (const cookie of cookieHeader.split(';')) {
        const separator = cookie.indexOf('=');
        if (separator < 0 || cookie.slice(0, separator).trim() !== name) continue;
        return cookie.slice(separator + 1).trim();
    }

    return null;
}

function getSessionSecret(): string {
    const secret = process.env.AUTH_SESSION_SECRET;
    if (!secret || secret.length < 32) {
        throw new Error('AUTH_SESSION_SECRET must be configured with at least 32 characters');
    }
    return secret;
}

function verifyHmacJwt<T extends Record<string, unknown>>(token: string, secret: string): T | null {
    const parts = token.split('.');
    if (parts.length !== 3) return null;

    const header = decodeJsonSegment<{ alg?: string }>(parts[0]);
    const claims = decodeJsonSegment<T>(parts[1]);
    if (!header || header.alg !== 'HS256' || !claims) return null;

    const expected = createHmac('sha256', secret).update(`${parts[0]}.${parts[1]}`).digest();
    const actual = Buffer.from(parts[2], 'base64url');
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

    const now = Math.floor(Date.now() / 1000);
    if (typeof claims.exp !== 'number' || claims.exp <= now) return null;
    if (claims.iss !== 'edibio-app' || claims.aud !== 'edibio-staff') return null;
    return claims;
}

async function getFirebaseCertificates(forceRefresh = false): Promise<Record<string, string>> {
    if (!forceRefresh && Date.now() < firebaseCertificatesExpireAt) return firebaseCertificates;

    const response = await fetch(firebaseCertificateUrl, { cache: 'no-store' });
    if (!response.ok) {
        throw new Error(`Firebase certificate lookup failed with status ${response.status}`);
    }

    const certificates = await response.json() as Record<string, string>;
    const maxAge = Number(response.headers.get('cache-control')?.match(/max-age=(\d+)/i)?.[1] || 0);
    firebaseCertificates = certificates;
    firebaseCertificatesExpireAt = Date.now() + maxAge * 1000;
    return certificates;
}

async function verifyFirebaseToken(token: string): Promise<FirebaseIdentity | null> {
    const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'edibio-app';
    const parts = token.split('.');
    if (parts.length !== 3) return null;

    const header = decodeJsonSegment<{ alg?: string; kid?: string }>(parts[0]);
    const claims = decodeJsonSegment<Record<string, unknown>>(parts[1]);
    if (!header || header.alg !== 'RS256' || !header.kid || !claims) return null;

    const now = Math.floor(Date.now() / 1000);
    if (
        claims.iss !== `https://securetoken.google.com/${projectId}` ||
        claims.aud !== projectId ||
        typeof claims.sub !== 'string' ||
        claims.sub.length === 0 ||
        claims.sub.length > 128 ||
        typeof claims.exp !== 'number' ||
        claims.exp <= now ||
        typeof claims.iat !== 'number' ||
        claims.iat > now + 300
    ) {
        return null;
    }

    let certificates = await getFirebaseCertificates();
    let certificate = certificates[header.kid];
    if (!certificate) {
        certificates = await getFirebaseCertificates(true);
        certificate = certificates[header.kid];
    }
    if (!certificate) return null;

    const verifier = createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    if (!verifier.verify(new X509Certificate(certificate).publicKey, Buffer.from(parts[2], 'base64url'))) return null;

    return {
        kind: 'firebase',
        uid: claims.sub,
        email: typeof claims.email === 'string' ? claims.email : undefined,
        emailVerified: claims.email_verified === true,
    };
}

export async function getRequestIdentity(request: Request): Promise<RequestIdentity | null> {
    const authorization = request.headers.get('authorization');
    const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
    if (token) {
        const firebaseIdentity = await verifyFirebaseToken(token);
        if (firebaseIdentity) return firebaseIdentity;
    }

    const staffToken = getCookie(request, staffCookieName);
    if (staffToken) {
        const claims = verifyHmacJwt<Record<string, unknown>>(staffToken, getSessionSecret());
        if (
            claims?.typ === 'staff' &&
            typeof claims.sub === 'string' &&
            typeof claims.companyId === 'string' &&
            typeof claims.teamMemberId === 'string' &&
            typeof claims.role === 'string'
        ) {
            return {
                kind: 'staff',
                uid: claims.sub,
                companyId: claims.companyId,
                teamMemberId: claims.teamMemberId,
                role: claims.role,
            };
        }
    }

    return null;
}

export function createStaffSession(uid: string, companyId: string, teamMemberId: string, role: string): string {
    const secret = getSessionSecret();
    const now = Math.floor(Date.now() / 1000);
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const claims = Buffer.from(JSON.stringify({
        iss: 'edibio-app',
        aud: 'edibio-staff',
        typ: 'staff',
        sub: uid,
        companyId,
        teamMemberId,
        role,
        iat: now,
        exp: now + 8 * 60 * 60,
    })).toString('base64url');
    const signingInput = `${header}.${claims}`;
    const signature = createHmac('sha256', secret).update(signingInput).digest('base64url');
    return `${signingInput}.${signature}`;
}

export function getStaffSessionCookieOptions() {
    return {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax' as const,
        path: '/',
        maxAge: 8 * 60 * 60,
    };
}

export function getStaffCookieName(): string {
    return staffCookieName;
}

export async function requireAdminIdentity(request: Request): Promise<FirebaseIdentity | null> {
    const identity = await getRequestIdentity(request);
    if (!identity || identity.kind !== 'firebase' || !identity.email || !identity.emailVerified) return null;

    const allowedEmails = process.env.ADMIN_EMAILS?.split(',').map(email => email.trim().toLowerCase()).filter(Boolean);
    if (!allowedEmails?.length) {
        throw new Error('ADMIN_EMAILS must contain at least one authorized administrator email');
    }

    return allowedEmails.includes(identity.email.toLowerCase()) ? identity : null;
}

export async function getAuthorizedCompanyId(
    request: Request,
    requestedCompanyId?: string | null
): Promise<string | null> {
    const identity = await getRequestIdentity(request);
    if (!identity) return null;

    if (identity.kind === 'staff') {
        return requestedCompanyId && requestedCompanyId !== identity.companyId
            ? null
            : identity.companyId;
    }

    if (!requestedCompanyId) return null;
    const { CompanyData } = await import('@/lib/models');
    const company = await CompanyData.findOne({
        _id: requestedCompanyId,
        userId: identity.uid,
    }).select('_id').lean();
    return company ? String((company as any)._id) : null;
}

export async function hashTeamPassword(password: string): Promise<string> {
    const salt = randomBytes(16);
    const derivedKey = await scrypt(password, salt, 64) as Buffer;
    return `scrypt$${salt.toString('base64url')}$${derivedKey.toString('base64url')}`;
}

export function isTeamPasswordHash(value: string): boolean {
    return /^scrypt\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{86}$/.test(value);
}

export async function verifyTeamPassword(password: string, storedPassword: string): Promise<boolean> {
    if (!storedPassword.startsWith('scrypt$')) {
        const passwordBuffer = Buffer.from(password);
        const storedBuffer = Buffer.from(storedPassword);
        return passwordBuffer.length === storedBuffer.length && timingSafeEqual(passwordBuffer, storedBuffer);
    }
    if (!isTeamPasswordHash(storedPassword)) return false;

    const [, saltPart, keyPart] = storedPassword.split('$');
    const salt = Buffer.from(saltPart, 'base64url');
    const expected = Buffer.from(keyPart, 'base64url');
    const actual = await scrypt(password, salt, expected.length) as Buffer;
    return expected.length === actual.length && timingSafeEqual(actual, expected);
}
