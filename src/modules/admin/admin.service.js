import crypto from 'node:crypto';
import { queryOne, queryAll, execute, transaction } from '../../db/database.js';
import { auditService } from '../audit/audit.service.js';
import { eligibilityEngine } from '../catalog/eligibility.engine.js';

export class AdminService {
    // Plan Management with Versioning
    async createPlan(staffUser, planData) {
        const { code, name, type, price, validityDays, dataMb, voiceMin, sms, launchDate, expiryDate, status = 'DRAFT' } = planData;

        if (!code || !name || !type || price === undefined) {
            throw { status: 400, message: 'code, name, type, and price are required' };
        }

        const planId = `plan-${Date.now()}`;
        const finalStatus = status;

        execute(`
            INSERT INTO plans (id, code, name, type, price, validity_days, data_mb, voice_min, sms, launch_date, expiry_date, status, version)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
        `, [
            planId,
            code,
            name,
            type,
            parseFloat(price),
            parseInt(validityDays || 30, 10),
            parseInt(dataMb || 1000, 10),
            parseInt(voiceMin || 100, 10),
            parseInt(sms || 100, 10),
            launchDate || new Date().toISOString(),
            expiryDate || null,
            finalStatus
        ]);

        auditService.log({
            actorId: staffUser.staffId,
            role: staffUser.role,
            action: 'CREATE_PLAN',
            entity: 'PLAN',
            afterVal: { planId, code, name, status: finalStatus, launchDate }
        });

        return queryOne('SELECT * FROM plans WHERE id = ?', [planId]);
    }

    // Update Plan with Versioning (Existing subscribers stay on their version)
    async updatePlan(staffUser, planId, updateData) {
        const existing = queryOne('SELECT * FROM plans WHERE id = ?', [planId]);
        if (!existing) throw { status: 404, message: 'Plan not found' };

        const newVersion = existing.version + 1;

        execute(`
            UPDATE plans 
            SET name = COALESCE(?, name),
                price = COALESCE(?, price),
                validity_days = COALESCE(?, validity_days),
                data_mb = COALESCE(?, data_mb),
                voice_min = COALESCE(?, voice_min),
                sms = COALESCE(?, sms),
                launch_date = COALESCE(?, launch_date),
                expiry_date = COALESCE(?, expiry_date),
                status = COALESCE(?, status),
                version = ?,
                updated_at = datetime('now')
            WHERE id = ?
        `, [
            updateData.name,
            updateData.price !== undefined ? parseFloat(updateData.price) : null,
            updateData.validityDays !== undefined ? parseInt(updateData.validityDays, 10) : null,
            updateData.dataMb !== undefined ? parseInt(updateData.dataMb, 10) : null,
            updateData.voiceMin !== undefined ? parseInt(updateData.voiceMin, 10) : null,
            updateData.sms !== undefined ? parseInt(updateData.sms, 10) : null,
            updateData.launchDate,
            updateData.expiryDate,
            updateData.status,
            newVersion,
            planId
        ]);

        auditService.log({
            actorId: staffUser.staffId,
            role: staffUser.role,
            action: 'UPDATE_PLAN_VERSION',
            entity: 'PLAN',
            beforeVal: existing,
            afterVal: queryOne('SELECT * FROM plans WHERE id = ?', [planId])
        });

        return queryOne('SELECT * FROM plans WHERE id = ?', [planId]);
    }

    // Add-on Management
    async createAddOn(staffUser, addonData) {
        const { code, name, price, validityDays, dataMb = 0, voiceMin = 0, sms = 0, status = 'ACTIVE' } = addonData;

        const addonId = `addon-${Date.now()}`;
        execute(`
            INSERT INTO add_ons (id, code, name, price, validity_days, data_mb, voice_min, sms, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [addonId, code, name, parseFloat(price), parseInt(validityDays || 7, 10), dataMb, voiceMin, sms, status]);

        auditService.log({
            actorId: staffUser.staffId,
            role: staffUser.role,
            action: 'CREATE_ADDON',
            entity: 'ADDON',
            afterVal: { addonId, code, name, price }
        });

        return queryOne('SELECT * FROM add_ons WHERE id = ?', [addonId]);
    }

    // Eligibility Rule Builder
    async addEligibilityRule(staffUser, { targetType, targetId, ruleType, operator, value, priority = 1 }) {
        const ruleId = `rule-${Date.now()}`;
        const valStr = typeof value === 'object' ? JSON.stringify(value) : String(value);

        execute(`
            INSERT INTO eligibility_rules (id, target_type, target_id, rule_type, operator, value, priority)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `, [ruleId, targetType, targetId, ruleType, operator, valStr, priority]);

        auditService.log({
            actorId: staffUser.staffId,
            role: staffUser.role,
            action: 'ADD_ELIGIBILITY_RULE',
            entity: 'ELIGIBILITY_RULE',
            afterVal: { ruleId, targetType, targetId, ruleType, operator, value: valStr }
        });

        return queryOne('SELECT * FROM eligibility_rules WHERE id = ?', [ruleId]);
    }

    async getRulesForTarget(targetType, targetId) {
        return queryAll('SELECT * FROM eligibility_rules WHERE target_type = ? AND target_id = ? ORDER BY priority ASC', [targetType, targetId]);
    }

    async deleteEligibilityRule(staffUser, ruleId) {
        execute('DELETE FROM eligibility_rules WHERE id = ?', [ruleId]);
        return { success: true, message: 'Rule removed' };
    }

    // Preview / Test Rule against sample customer
    async testRulesAgainstCustomer({ rules, customerId, connectionId }) {
        const customer = queryOne('SELECT * FROM customers WHERE id = ?', [customerId]);
        if (!customer) throw { status: 404, message: 'Sample customer not found' };

        const conn = queryOne('SELECT * FROM connections WHERE id = ?', [connectionId]);
        if (!conn) throw { status: 404, message: 'Sample connection not found' };

        const account = queryOne('SELECT * FROM accounts WHERE id = ?', [conn.account_id]);
        const currentSub = queryOne('SELECT plan_id FROM subscriptions WHERE connection_id = ? AND status = \'ACTIVE\'', [connectionId]);

        return eligibilityEngine.evaluateRules({
            customer,
            account,
            connection: conn,
            currentPlanId: currentSub?.plan_id,
            rules
        });
    }

    // System Settings and Threshold Configuration
    async getSystemConfig() {
        return queryAll('SELECT * FROM system_config ORDER BY key ASC');
    }

    async updateSystemConfig(staffUser, key, value) {
        const existing = queryOne('SELECT * FROM system_config WHERE key = ?', [key]);
        if (existing) {
            execute("UPDATE system_config SET value = ?, updated_at = datetime(\'now\') WHERE key = ?", [value, key]);
        } else {
            execute('INSERT INTO system_config (key, value) VALUES (?, ?)', [key, value]);
        }

        auditService.log({
            actorId: staffUser.staffId,
            role: staffUser.role,
            action: 'UPDATE_SYSTEM_CONFIG',
            entity: 'CONFIG',
            afterVal: { key, value }
        });

        return { key, value, message: 'System configuration saved.' };
    }

    // Staff User Management (Admin only)
    async createStaffUser(staffUser, { name, email, password, role, mfaSecret = null }) {
        const existing = queryOne('SELECT id FROM staff_users WHERE email = ?', [email]);
        if (existing) throw { status: 409, message: 'Staff email already in use' };

        const userId = `staff-${Date.now()}`;
        const passHash = crypto.createHash('sha256').update(password).digest('hex');

        execute(`
            INSERT INTO staff_users (id, name, email, password_hash, role, mfa_secret, status)
            VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE')
        `, [userId, name, email, passHash, role, mfaSecret]);

        auditService.log({
            actorId: staffUser.staffId,
            role: staffUser.role,
            action: 'CREATE_STAFF_USER',
            entity: 'STAFF',
            afterVal: { userId, name, email, role }
        });

        return queryOne('SELECT id, name, email, role, status, created_at FROM staff_users WHERE id = ?', [userId]);
    }

    async getStaffUsers() {
        return queryAll('SELECT id, name, email, role, status, created_at FROM staff_users ORDER BY name ASC');
    }
}

export const adminService = new AdminService();
