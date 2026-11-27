import crypto from 'node:crypto';

const JWT_SECRET = process.env.JWT_SECRET || 'uc14-telecom-secret-signing-key-2026';

function base64UrlEncode(str) {
    return Buffer.from(str)
        .toString('base64')
        .replace(/=/g, '')
        .replace(/\+/g, '-')
        .replace(/\//g, '_');
}

function base64UrlDecode(str) {
    str = str.replace(/-/g, '+').replace(/_/g, '/');
    while (str.length % 4) {
        str += '=';
    }
    return Buffer.from(str, 'base64').toString('utf8');
}

export function signToken(payload, expiresInSeconds = 900) { // 15 mins default
    const header = {
        alg: 'HS256',
        typ: 'JWT'
    };

    const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
    const body = {
        ...payload,
        iat: Math.floor(Date.now() / 1000),
        exp
    };

    const headerEncoded = base64UrlEncode(JSON.stringify(header));
    const payloadEncoded = base64UrlEncode(JSON.stringify(body));
    const signature = crypto
        .createHmac('sha256', JWT_SECRET)
        .update(`${headerEncoded}.${payloadEncoded}`)
        .digest('base64')
        .replace(/=/g, '')
        .replace(/\+/g, '-')
        .replace(/\//g, '_');

    return `${headerEncoded}.${payloadEncoded}.${signature}`;
}

export function verifyToken(token) {
    if (!token) return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;

    const [headerEncoded, payloadEncoded, signature] = parts;
    const expectedSig = crypto
        .createHmac('sha256', JWT_SECRET)
        .update(`${headerEncoded}.${payloadEncoded}`)
        .digest('base64')
        .replace(/=/g, '')
        .replace(/\+/g, '-')
        .replace(/\//g, '_');

    if (signature !== expectedSig) {
        return null; // Invalid signature
    }

    try {
        const payload = JSON.parse(base64UrlDecode(payloadEncoded));
        const now = Math.floor(Date.now() / 1000);
        if (payload.exp && payload.exp < now) {
            return null; // Expired
        }
        return payload;
    } catch {
        return null;
    }
}
