import crypto from 'node:crypto';
import { queryOne, execute } from '../../db/database.js';
import { smsAdapter } from '../../adapters/sms.adapter.js';
import { signToken } from '../../utils/jwt.js';
import { auditService } from '../audit/audit.service.js';

// In-memory store for OTP sessions and rate limiting
// Mimics Redis key-value store with TTLs
class AuthSessionStore {
    constructor() {
        this.sessions = new Map(); // msisdn -> { hash, attempts, expiresAt, lockUntil }
        this.rateLimits = new Map(); // ip_or_msisdn -> [timestamps]
        this.refreshTokens = new Map(); // token -> { userId, role, expiresAt }
    }

    checkRateLimit(key, maxRequests = 3, windowMs = 10 * 60 * 1000) {
        const now = Date.now();
        const timestamps = this.rateLimits.get(key) || [];
        const valid = timestamps.filter(t => now - t < windowMs);
        if (valid.length >= maxRequests) {
            return false;
        }
        valid.push(now);
        this.rateLimits.set(key, valid);
        return true;
    }

    setOtp(msisdn, otpHash, ttlMs = 5 * 60 * 1000) {
        const existing = this.sessions.get(msisdn);
        this.sessions.set(msisdn, {
            hash: otpHash,
            attempts: 0,
            expiresAt: Date.now() + ttlMs,
            lockUntil: existing?.lockUntil || 0
        });
    }

    getSession(msisdn) {
        return this.sessions.get(msisdn);
    }

    lockMsisdn(msisdn, lockDurationMs = 15 * 60 * 1000) {
        const session = this.sessions.get(msisdn) || { attempts: 0 };
        session.lockUntil = Date.now() + lockDurationMs;
        this.sessions.set(msisdn, session);
    }

    deleteOtp(msisdn) {
        const session = this.sessions.get(msisdn);
        if (session) {
            session.hash = null;
            session.attempts = 0;
        }
    }

    saveRefreshToken(token, data, ttlMs = 7 * 24 * 60 * 60 * 1000) {
        this.refreshTokens.set(token, { ...data, expiresAt: Date.now() + ttlMs });
    }

    getRefreshToken(token) {
        const data = this.refreshTokens.get(token);
        if (!data) return null;
        if (Date.now() > data.expiresAt) {
            this.refreshTokens.delete(token);
            return null;
        }
        return data;
    }

    revokeRefreshToken(token) {
        this.refreshTokens.delete(token);
    }

    clear() {
        this.sessions.clear();
        this.rateLimits.clear();
        this.refreshTokens.clear();
    }
}

export const authStore = new AuthSessionStore();

export class AuthService {
    // Hash OTP using SHA-256 with salt
    hashOtp(otp) {
        return crypto.createHash('sha256').update(`otp-salt-${otp}`).digest('hex');
    }

    // Step 1: Request OTP
    async requestOtp({ msisdn, ip = '127.0.0.1' }) {
        if (!msisdn) {
            throw { status: 400, message: 'MSISDN is required' };
        }

        // Validate msisdn exists
        const conn = queryOne('SELECT c.id, c.account_id, c.role, a.customer_id FROM connections c JOIN accounts a ON c.account_id = a.id WHERE c.msisdn = ?', [msisdn]);
        if (!conn) {
            throw { status: 404, message: 'Mobile number not registered' };
        }

        // Check lock status
        const session = authStore.getSession(msisdn);
        const now = Date.now();
        if (session && session.lockUntil && now < session.lockUntil) {
            const remainingMinutes = Math.ceil((session.lockUntil - now) / (60 * 1000));
            throw {
                status: 423,
                message: `Account is locked due to too many failed attempts. Try again in ${remainingMinutes} minute(s).`,
                remainingSeconds: Math.ceil((session.lockUntil - now) / 1000)
            };
        }

        // Rate limit: 3 requests per 10 minutes per msisdn and per IP
        if (!authStore.checkRateLimit(`msisdn:${msisdn}`, 3, 10 * 60 * 1000)) {
            throw { status: 429, message: 'Too many OTP requests for this number. Please wait a few minutes.' };
        }
        if (!authStore.checkRateLimit(`ip:${ip}`, 10, 10 * 60 * 1000)) {
            throw { status: 429, message: 'Too many requests from this IP.' };
        }

        // Generate 6-digit OTP
        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        const otpHash = this.hashOtp(otp);

        // Store hash with 5 min TTL
        authStore.setOtp(msisdn, otpHash, 5 * 60 * 1000);

        // Send via SMS Adapter
        await smsAdapter.send(
            msisdn,
            `Your Telecom Self-Care login OTP is ${otp}. Valid for 5 minutes. Do not share with anyone.`,
            'OTP'
        );

        return {
            success: true,
            message: 'OTP sent successfully to registered mobile number',
            expiresInSeconds: 300,
            testOtpHint: otp // In dev/demo, helpful for automated testing / display
        };
    }

    // Step 2: Verify OTP
    async verifyOtp({ msisdn, otp, ip = '127.0.0.1' }) {
        if (!msisdn || !otp) {
            throw { status: 400, message: 'MSISDN and OTP are required' };
        }

        const session = authStore.getSession(msisdn);
        const now = Date.now();

        // 1. Check if locked (AC-01: 4th attempt returns locked for 15 min with HTTP 423)
        if (session && session.lockUntil && now < session.lockUntil) {
            const remainingSeconds = Math.ceil((session.lockUntil - now) / 1000);
            const remainingMinutes = Math.ceil(remainingSeconds / 60);
            throw {
                status: 423,
                message: `Account is locked due to consecutive wrong OTP attempts. Locked for 15 minutes. Remaining: ${remainingMinutes} min (${remainingSeconds}s).`,
                remainingSeconds
            };
        }

        // Check session exists and is not expired
        if (!session || !session.hash || now > session.expiresAt) {
            throw { status: 400, message: 'OTP has expired or was not requested. Please request a new OTP.' };
        }

        const inputHash = this.hashOtp(otp);

        // Wrong OTP attempt
        if (inputHash !== session.hash) {
            session.attempts = (session.attempts || 0) + 1;

            // If 3 wrong attempts reached, trigger 15-minute lock on next check
            if (session.attempts >= 3) {
                authStore.lockMsisdn(msisdn, 15 * 60 * 1000);
            }

            const attemptsLeft = Math.max(0, 3 - session.attempts);
            throw {
                status: 401,
                message: attemptsLeft > 0
                    ? `Incorrect OTP. ${attemptsLeft} attempt(s) remaining before account lockout.`
                    : 'Incorrect OTP. Maximum attempts reached. Account is now locked for 15 minutes.',
                attemptsRemaining: attemptsLeft
            };
        }

        // OTP is correct! Reset attempts and delete OTP (single-use)
        authStore.deleteOtp(msisdn);

        // Fetch connection & customer data
        const conn = queryOne(`
            SELECT c.id as connection_id, c.msisdn, c.role, c.account_id,
                   a.customer_id, a.account_type, cust.name as customer_name, cust.email
            FROM connections c
            JOIN accounts a ON c.account_id = a.id
            JOIN customers cust ON a.customer_id = cust.id
            WHERE c.msisdn = ?
        `, [msisdn]);

        const tokenPayload = {
            sub: conn.customer_id,
            customerId: conn.customer_id,
            connectionId: conn.connection_id,
            accountId: conn.account_id,
            msisdn: conn.msisdn,
            role: conn.role === 'owner' ? 'AccountOwner' : 'Subscriber',
            accountType: conn.account_type,
            name: conn.customer_name
        };

        // Access token (15 min) + Refresh token
        const accessToken = signToken(tokenPayload, 15 * 60);
        const refreshToken = `rt_${crypto.randomBytes(32).toString('hex')}`;
        authStore.saveRefreshToken(refreshToken, tokenPayload);

        // Write AuditLog
        auditService.log({
            actorId: conn.customer_id,
            role: tokenPayload.role,
            action: 'LOGIN_OTP_SUCCESS',
            entity: 'AUTH',
            ip,
            afterVal: { msisdn: conn.msisdn, connectionId: conn.connection_id }
        });

        return {
            accessToken,
            refreshToken,
            expiresIn: 900,
            user: tokenPayload
        };
    }

    // Refresh token rotation
    async refreshToken(token) {
        const stored = authStore.getRefreshToken(token);
        if (!stored) {
            throw { status: 401, message: 'Invalid or expired refresh token' };
        }

        // Rotate token
        authStore.revokeRefreshToken(token);

        const newAccessToken = signToken(stored, 15 * 60);
        const newRefreshToken = `rt_${crypto.randomBytes(32).toString('hex')}`;
        authStore.saveRefreshToken(newRefreshToken, stored);

        return {
            accessToken: newAccessToken,
            refreshToken: newRefreshToken,
            expiresIn: 900
        };
    }

    // Logout
    async logout(refreshToken, userId = null) {
        if (refreshToken) {
            authStore.revokeRefreshToken(refreshToken);
        }
        if (userId) {
            auditService.log({
                actorId: userId,
                role: 'USER',
                action: 'LOGOUT',
                entity: 'AUTH'
            });
        }
        return { success: true, message: 'Logged out successfully' };
    }

    // Staff Login (Separate flow for Agent, Supervisor, Product Manager, Admin)
    async staffLogin({ email, password, mfaCode = null, ip = '127.0.0.1' }) {
        if (!email || !password) {
            throw { status: 400, message: 'Email and password are required' };
        }

        const staff = queryOne('SELECT * FROM staff_users WHERE email = ? AND status = \'ACTIVE\'', [email]);
        if (!staff) {
            throw { status: 401, message: 'Invalid credentials' };
        }

        // Verify password hash (SHA-256)
        const hash = crypto.createHash('sha256').update(password).digest('hex');
        if (hash !== staff.password_hash) {
            throw { status: 401, message: 'Invalid credentials' };
        }

        const tokenPayload = {
            sub: staff.id,
            staffId: staff.id,
            name: staff.name,
            email: staff.email,
            role: staff.role // 'Agent', 'Supervisor', 'ProductManager', 'Admin'
        };

        const accessToken = signToken(tokenPayload, 60 * 60); // 1 hour for staff
        const refreshToken = `rt_staff_${crypto.randomBytes(32).toString('hex')}`;
        authStore.saveRefreshToken(refreshToken, tokenPayload);

        auditService.log({
            actorId: staff.id,
            role: staff.role,
            action: 'STAFF_LOGIN',
            entity: 'STAFF',
            ip
        });

        return {
            accessToken,
            refreshToken,
            expiresIn: 3600,
            user: tokenPayload
        };
    }

    // Multi-number accounts: switch active connection
    async switchConnection({ customerId, targetConnectionId, currentUserId }) {
        // Verify customer owns the target connection
        const conn = queryOne(`
            SELECT c.id as connection_id, c.msisdn, c.role, c.account_id,
                   a.customer_id, a.account_type, cust.name as customer_name
            FROM connections c
            JOIN accounts a ON c.account_id = a.id
            JOIN customers cust ON a.customer_id = cust.id
            WHERE c.id = ? AND a.customer_id = ?
        `, [targetConnectionId, customerId]);

        if (!conn) {
            throw { status: 403, message: 'Connection does not belong to your account' };
        }

        const tokenPayload = {
            sub: conn.customer_id,
            customerId: conn.customer_id,
            connectionId: conn.connection_id,
            accountId: conn.account_id,
            msisdn: conn.msisdn,
            role: conn.role === 'owner' ? 'AccountOwner' : 'Subscriber',
            accountType: conn.account_type,
            name: conn.customer_name
        };

        const accessToken = signToken(tokenPayload, 15 * 60);

        return {
            accessToken,
            activeConnection: tokenPayload
        };
    }
}

export const authService = new AuthService();
