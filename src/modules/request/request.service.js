import crypto from 'node:crypto';
import { queryOne, queryAll, execute } from '../../db/database.js';
import { smsAdapter } from '../../adapters/sms.adapter.js';
import { provisioningAdapter } from '../../adapters/provisioning.adapter.js';
import { auditService } from '../audit/audit.service.js';

// Alternate contact OTP storage for SIM swap
const altContactOtps = new Map(); // connectionId -> { otpHash, expiresAt }

export class RequestService {
    // Request OTP to alternate contact for SIM replacement (BR-03)
    async requestAltContactOtp(connectionId) {
        const conn = queryOne('SELECT * FROM connections WHERE id = ?', [connectionId]);
        if (!conn) throw { status: 404, message: 'Connection not found' };
        if (!conn.alt_contact) {
            throw { status: 400, message: 'No alternate contact registered on file. Please visit a retail store with identity proof.' };
        }

        // Fraud check: 24-hour cooling off if alt_contact was modified in last 24h
        if (conn.last_alt_contact_change_at) {
            const lastChange = new Date(conn.last_alt_contact_change_at).getTime();
            if (Date.now() - lastChange < 24 * 60 * 60 * 1000) {
                throw {
                    status: 403,
                    message: 'SIM swap is temporarily locked for 24 hours following recent update to your alternate contact information for fraud protection.'
                };
            }
        }

        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        const otpHash = crypto.createHash('sha256').update(`alt-salt-${otp}`).digest('hex');

        altContactOtps.set(connectionId, {
            otpHash,
            expiresAt: Date.now() + 5 * 60 * 1000
        });

        await smsAdapter.send(
            conn.alt_contact,
            `SIM Replacement Verification OTP: ${otp}. Do not share this code. If you did not request this, contact customer care immediately.`,
            'OTP'
        );

        return {
            success: true,
            maskedAltContact: conn.alt_contact.replace(/(\d{2})\d+(\d{2})/, '$1******$2'),
            testOtpHint: otp,
            message: 'Verification OTP sent to your registered alternate contact number.'
        };
    }

    // POST /service-requests
    async createServiceRequest(user, { connectionId, type, payload = {} }) {
        const conn = queryOne('SELECT c.*, a.customer_id, a.account_type, a.balance FROM connections c JOIN accounts a ON c.account_id = a.id WHERE c.id = ?', [connectionId]);
        if (!conn) throw { status: 404, message: 'Connection not found' };

        const reqId = `sr-${Date.now()}`;

        // SIM Replacement (BR-03)
        if (type === 'sim_replacement') {
            const { altContactOtp, reason = 'Lost or Damaged SIM' } = payload;
            if (!altContactOtp) {
                throw { status: 400, message: 'BR-03 Violation: SIM replacement requires OTP verification sent to the registered alternate contact.' };
            }

            const stored = altContactOtps.get(connectionId);
            if (!stored || Date.now() > stored.expiresAt) {
                throw { status: 400, message: 'Alternate contact OTP expired or not requested' };
            }

            const inputHash = crypto.createHash('sha256').update(`alt-salt-${altContactOtp}`).digest('hex');
            if (inputHash !== stored.otpHash) {
                throw { status: 400, message: 'Invalid OTP for alternate contact' };
            }

            // OTP verified! Clear OTP
            altContactOtps.delete(connectionId);

            // Notify old/current SIM device about the swap request
            await smsAdapter.send(
                conn.msisdn,
                'Security Notice: A SIM replacement request has been authorized for your mobile number. If you did not initiate this, immediately call customer care.',
                'ALERT'
            );

            // Record swap and set 24h fraud lock timestamp
            execute(`
                UPDATE connections 
                SET last_sim_swap_at = datetime('now'), updated_at = datetime('now')
                WHERE id = ?
            `, [connectionId]);

            execute(`
                INSERT INTO service_requests (id, connection_id, type, status, payload)
                VALUES (?, ?, 'sim_replacement', 'COMPLETED', ?)
            `, [reqId, connectionId, JSON.stringify({ reason, authorizedVia: 'ALT_CONTACT_OTP' })]);

            auditService.log({
                actorId: user.customerId,
                role: user.role,
                action: 'SIM_REPLACEMENT_AUTHORIZED',
                entity: 'SIM',
                afterVal: { connectionId, msisdn: conn.msisdn }
            });

            return {
                id: reqId,
                type: 'sim_replacement',
                status: 'COMPLETED',
                message: 'SIM replacement request processed. A 24-hour security cooling period has been applied to high-risk transactions.'
            };
        }

        // Roaming Activation (BR-04)
        if (type === 'roaming_activation') {
            const activatedOn = new Date(conn.activated_on || conn.created_at);
            const now = new Date();
            const tenureMonths = (now.getFullYear() - activatedOn.getFullYear()) * 12 + (now.getMonth() - activatedOn.getMonth());

            let allowed = false;
            let reason = '';

            if (conn.account_type === 'postpaid') {
                if (tenureMonths >= 3) {
                    allowed = true;
                } else {
                    reason = `Postpaid roaming requires at least 3 months tenure (current tenure: ${tenureMonths} month(s)).`;
                }
            } else {
                // Prepaid: balance >= $50 threshold
                const ROAMING_PREPAID_THRESHOLD = 50.0;
                if (conn.balance >= ROAMING_PREPAID_THRESHOLD) {
                    allowed = true;
                } else {
                    reason = `Prepaid international roaming requires a minimum balance of $${ROAMING_PREPAID_THRESHOLD.toFixed(2)} (current balance: $${conn.balance.toFixed(2)}).`;
                }
            }

            if (!allowed) {
                throw {
                    status: 400,
                    code: 'ROAMING_ELIGIBILITY_FAILED',
                    message: `Roaming activation rejected: ${reason}`
                };
            }

            // Provision roaming
            await provisioningAdapter.provision({
                connectionId,
                msisdn: conn.msisdn,
                action: 'ACTIVATE_ROAMING',
                payload: { country: payload.country || 'GLOBAL' },
                idempotencyKey: `roam-${connectionId}-${Date.now()}`
            });

            execute(`
                INSERT INTO service_requests (id, connection_id, type, status, payload)
                VALUES (?, ?, 'roaming_activation', 'COMPLETED', ?)
            `, [reqId, connectionId, JSON.stringify(payload)]);

            await smsAdapter.send(
                conn.msisdn,
                'International roaming has been activated on your mobile connection.',
                'NOTIFICATION'
            );

            return {
                id: reqId,
                type: 'roaming_activation',
                status: 'COMPLETED',
                message: 'International roaming successfully activated.'
            };
        }

        // Number Portability Info (MNP - Static content + steps)
        if (type === 'mnp_info') {
            return {
                type: 'mnp_info',
                title: 'Mobile Number Portability (MNP) Guidelines',
                steps: [
                    'Send SMS: PORT <10-digit mobile number> to 1900 from your existing phone',
                    'You will receive a Unique Porting Code (UPC) valid for 4 days',
                    'Visit nearest store or authorized retail agent with KYC documents (Aadhaar/Passport/ID)',
                    'Porting completes within 3 to 5 business days without downtime'
                ],
                portingEligibility: 'Connection must be active for at least 90 days with no overdue bills.'
            };
        }

        throw { status: 400, message: `Unknown service request type: ${type}` };
    }

    // PUT /dnd-preferences
    async setDndPreferences(connectionId, { categories = [] }) {
        const conn = queryOne('SELECT * FROM connections WHERE id = ?', [connectionId]);
        if (!conn) throw { status: 404, message: 'Connection not found' };

        const categoriesJson = JSON.stringify(categories);

        const existing = queryOne('SELECT connection_id FROM dnd_preferences WHERE connection_id = ?', [connectionId]);
        if (existing) {
            execute('UPDATE dnd_preferences SET categories = ?, updated_at = datetime(\'now\') WHERE connection_id = ?', [categoriesJson, connectionId]);
        } else {
            execute('INSERT INTO dnd_preferences (connection_id, categories) VALUES (?, ?)', [connectionId, categoriesJson]);
        }

        // Push to provisioning mock
        await provisioningAdapter.provision({
            connectionId,
            msisdn: conn.msisdn,
            action: 'UPDATE_DND_FILTERS',
            payload: { categories },
            idempotencyKey: `dnd-${connectionId}-${Date.now()}`
        });

        return {
            connectionId,
            categories,
            message: 'Do-Not-Disturb preferences updated and synced with carrier network.'
        };
    }

    // GET /dnd-preferences
    async getDndPreferences(connectionId) {
        const pref = queryOne('SELECT * FROM dnd_preferences WHERE connection_id = ?', [connectionId]);
        return pref ? JSON.parse(pref.categories) : ['promotional'];
    }

    // GET /service-requests
    async getRequests(connectionId) {
        return queryAll('SELECT * FROM service_requests WHERE connection_id = ? ORDER BY created_at DESC', [connectionId]);
    }
}

export const requestService = new RequestService();
