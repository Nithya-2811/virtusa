import crypto from 'node:crypto';
import { queryOne, queryAll, execute, transaction } from '../../db/database.js';
import { provisioningAdapter } from '../../adapters/provisioning.adapter.js';
import { smsAdapter } from '../../adapters/sms.adapter.js';
import { auditService } from '../audit/audit.service.js';
import { dashboardService } from '../dashboard/dashboard.service.js';

export class CapsService {
    // PUT /connections/{memberId}/cap { data_cap_mb } (Owner only)
    async setCap(ownerUser, memberConnectionId, dataCapMb) {
        if (ownerUser.role !== 'AccountOwner' && ownerUser.role !== 'Admin') {
            throw { status: 403, message: 'Only account owners can set family usage caps' };
        }

        const member = queryOne(`
            SELECT c.*, a.id as account_id 
            FROM connections c 
            JOIN accounts a ON c.account_id = a.id 
            WHERE c.id = ? AND a.id = ?
        `, [memberConnectionId, ownerUser.accountId]);

        if (!member) {
            throw { status: 404, message: 'Member connection not found in your account' };
        }

        if (member.role === 'owner') {
            throw { status: 400, message: 'Cannot set family limit on primary account owner connection' };
        }

        const capMb = parseInt(dataCapMb, 10);
        if (isNaN(capMb) || capMb <= 0) {
            throw { status: 400, message: 'Valid positive data cap in MB is required' };
        }

        // Upsert usage cap
        const existing = queryOne('SELECT id FROM usage_caps WHERE member_connection_id = ?', [memberConnectionId]);
        if (existing) {
            execute(`
                UPDATE usage_caps 
                SET data_cap_mb = ?, updated_at = datetime('now')
                WHERE member_connection_id = ?
            `, [capMb, memberConnectionId]);
        } else {
            const capId = `cap-${Date.now()}`;
            execute(`
                INSERT INTO usage_caps (id, owner_connection_id, member_connection_id, data_cap_mb, period)
                VALUES (?, ?, ?, ?, 'MONTHLY')
            `, [capId, ownerUser.connectionId, memberConnectionId, capMb]);
        }

        // Check if previously restricted and new cap is higher than current usage -> unrestrict
        const currentUsage = queryOne(`
            SELECT COALESCE(SUM(quantity), 0) as total_used_mb
            FROM usage_records
            WHERE connection_id = ? AND type = 'data' AND strftime('%Y-%m', started_at) = strftime('%Y-%m', 'now')
        `, [memberConnectionId]);

        const usedMb = currentUsage ? currentUsage.total_used_mb : 0;
        if (member.data_restricted && usedMb < capMb) {
            execute('UPDATE connections SET data_restricted = 0, updated_at = datetime(\'now\') WHERE id = ?', [memberConnectionId]);
            await provisioningAdapter.provision({
                connectionId: memberConnectionId,
                msisdn: member.msisdn,
                action: 'UNRESTRICT_DATA',
                payload: { reason: 'Cap raised by owner' },
                idempotencyKey: `unrestrict-${memberConnectionId}-${Date.now()}`
            });
        }

        dashboardService.invalidateCache(memberConnectionId);

        auditService.log({
            actorId: ownerUser.customerId,
            role: ownerUser.role,
            action: 'SET_USAGE_CAP',
            entity: 'USAGE_CAP',
            afterVal: { memberConnectionId, dataCapMb: capMb }
        });

        return {
            memberConnectionId,
            dataCapMb: capMb,
            period: 'MONTHLY',
            message: `Monthly data cap set to ${capMb} MB for ${member.msisdn}`
        };
    }

    // GET /caps
    async getCaps(ownerUser) {
        if (ownerUser.role !== 'AccountOwner' && ownerUser.role !== 'Admin') {
            throw { status: 403, message: 'Only account owners can view family usage caps' };
        }

        return queryAll(`
            SELECT uc.*, c.msisdn as member_msisdn, c.data_restricted,
                   COALESCE((
                       SELECT SUM(quantity) FROM usage_records 
                       WHERE connection_id = uc.member_connection_id AND type = 'data' AND strftime('%Y-%m', started_at) = strftime('%Y-%m', 'now')
                   ), 0) as current_used_mb
            FROM usage_caps uc
            JOIN connections c ON uc.member_connection_id = c.id
            WHERE uc.owner_connection_id = ?
        `, [ownerUser.connectionId]);
    }

    // Evaluated on usage update -> Check cap threshold and restrict if 100% reached (AC-06)
    async evaluateCapThreshold(memberConnectionId) {
        const cap = queryOne('SELECT * FROM usage_caps WHERE member_connection_id = ?', [memberConnectionId]);
        if (!cap) return { restricted: false };

        const member = queryOne('SELECT * FROM connections WHERE id = ?', [memberConnectionId]);
        const owner = queryOne('SELECT * FROM connections WHERE id = ?', [cap.owner_connection_id]);

        const currentUsage = queryOne(`
            SELECT COALESCE(SUM(quantity), 0) as total_used_mb
            FROM usage_records
            WHERE connection_id = ? AND type = 'data' AND strftime('%Y-%m', started_at) = strftime('%Y-%m', 'now')
        `, [memberConnectionId]);

        const usedMb = currentUsage ? currentUsage.total_used_mb : 0;

        // When consumed data reaches or exceeds 100% of cap
        if (usedMb >= cap.data_cap_mb) {
            // Restrict data (simulated)
            execute("UPDATE connections SET data_restricted = 1, updated_at = datetime('now') WHERE id = ?", [memberConnectionId]);

            await provisioningAdapter.provision({
                connectionId: memberConnectionId,
                msisdn: member.msisdn,
                action: 'RESTRICT_DATA',
                payload: { reason: 'Family usage cap 100% reached', capMb: cap.data_cap_mb, usedMb },
                idempotencyKey: `cap-restrict-${memberConnectionId}-${Date.now()}`
            });

            // AC-06: Notify BOTH the member and the owner!
            await smsAdapter.send(
                member.msisdn,
                `Alert: You have reached 100% of your family monthly data cap (${cap.data_cap_mb} MB). High-speed mobile data has been restricted. Please ask your account owner to increase your limit.`,
                'ALERT'
            );

            if (owner && owner.msisdn) {
                await smsAdapter.send(
                    owner.msisdn,
                    `Family Alert: Member line ${member.msisdn} has reached their 100% data cap (${cap.data_cap_mb} MB). High-speed data is now restricted. You can raise their cap in the Customer Portal.`,
                    'ALERT'
                );
            }

            dashboardService.invalidateCache(memberConnectionId);

            auditService.log({
                actorId: 'SYSTEM',
                role: 'SYSTEM',
                action: 'DATA_CAP_RESTRICTION_TRIGGERED',
                entity: 'CONNECTION',
                afterVal: { memberConnectionId, usedMb, capMb: cap.data_cap_mb }
            });

            return {
                restricted: true,
                usedMb,
                capMb: cap.data_cap_mb,
                notificationsSent: 2
            };
        }

        return { restricted: false, usedMb, capMb: cap.data_cap_mb };
    }
}

export const capsService = new CapsService();
