import crypto from 'node:crypto';
import { execute, queryAll } from '../../db/database.js';

export class AuditService {
    log({ actorId, role, action, entity, beforeVal = null, afterVal = null, ip = '127.0.0.1', onBehalfOf = null }) {
        const id = `audit-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
        execute(`
            INSERT INTO audit_logs (id, actor_id, role, action, entity, before_val, after_val, ip, on_behalf_of, timestamp)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        `, [
            id,
            actorId,
            role,
            action,
            entity,
            beforeVal ? JSON.stringify(beforeVal) : null,
            afterVal ? JSON.stringify(afterVal) : null,
            ip,
            onBehalfOf
        ]);
        return id;
    }

    getLogs({ entity = null, actorId = null, limit = 50 } = {}) {
        let sql = 'SELECT * FROM audit_logs WHERE 1=1';
        const params = [];
        if (entity) {
            sql += ' AND entity = ?';
            params.push(entity);
        }
        if (actorId) {
            sql += ' AND actor_id = ?';
            params.push(actorId);
        }
        sql += ' ORDER BY timestamp DESC LIMIT ?';
        params.push(limit);
        return queryAll(sql, params);
    }
}

export const auditService = new AuditService();
