import express from 'express';
import { authService } from '../modules/auth/auth.service.js';
import { accountService } from '../modules/account/account.service.js';
import { dashboardService } from '../modules/dashboard/dashboard.service.js';
import { usageService } from '../modules/usage/usage.service.js';
import { catalogService } from '../modules/catalog/catalog.service.js';
import { orderService } from '../modules/order/order.service.js';
import { paymentService } from '../modules/payment/payment.service.js';
import { capsService } from '../modules/account/caps.service.js';
import { alertService } from '../modules/alert/alert.service.js';
import { requestService } from '../modules/request/request.service.js';
import { ticketService } from '../modules/ticket/ticket.service.js';
import { agentService } from '../modules/agent/agent.service.js';
import { adminService } from '../modules/admin/admin.service.js';
import { auditService } from '../modules/audit/audit.service.js';
import { usageConsumerWorker } from '../workers/usage-consumer.worker.js';
import { authenticate, optionalAuth } from '../middleware/auth.middleware.js';
import { requireRoles } from '../middleware/rbac.middleware.js';
import { sendSuccess, sendError } from '../utils/response.js';
import {
    mockState,
    setProvisioningMode,
    setPaymentMode,
    setSmsDeliveryMode,
    setMediationDelayed,
    getSmsInbox,
    clearSmsInbox
} from '../mocks/mock-state.js';

const router = express.Router();

// Helper to handle controller async errors cleanly
const asyncHandler = (fn) => (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch((err) => {
        const status = err.status || 500;
        const message = err.message || 'Internal Server Error';
        return sendError(res, message, status, err);
    });
};

/* ==========================================================================
   MODULE 1: AUTHENTICATION AND SESSION (FR-01, AC-01)
   ========================================================================== */

// POST /auth/otp/request { msisdn }
router.post('/auth/otp/request', asyncHandler(async (req, res) => {
    const { msisdn } = req.body;
    const ip = req.ip || req.headers['x-forwarded-for'] || '127.0.0.1';
    const result = await authService.requestOtp({ msisdn, ip });
    return sendSuccess(res, result, result.message);
}));

// POST /auth/otp/verify { msisdn, otp } (AC-01: 3 wrong then 4th locked for 15 min -> 423)
router.post('/auth/otp/verify', asyncHandler(async (req, res) => {
    const { msisdn, otp } = req.body;
    const ip = req.ip || req.headers['x-forwarded-for'] || '127.0.0.1';
    const result = await authService.verifyOtp({ msisdn, otp, ip });
    return sendSuccess(res, result, 'Login successful');
}));

// POST /auth/refresh
router.post('/auth/refresh', asyncHandler(async (req, res) => {
    const { refreshToken } = req.body;
    const result = await authService.refreshToken(refreshToken);
    return sendSuccess(res, result, 'Token refreshed');
}));

// POST /auth/logout
router.post('/auth/logout', optionalAuth, asyncHandler(async (req, res) => {
    const { refreshToken } = req.body;
    const result = await authService.logout(refreshToken, req.user?.sub);
    return sendSuccess(res, result, 'Logged out');
}));

// POST /auth/staff/login (Separate staff login: Agent, Supervisor, ProductManager, Admin)
router.post('/auth/staff/login', asyncHandler(async (req, res) => {
    const { email, password, mfaCode } = req.body;
    const ip = req.ip || '127.0.0.1';
    const result = await authService.staffLogin({ email, password, mfaCode, ip });
    return sendSuccess(res, result, 'Staff login successful');
}));

// POST /auth/switch-connection
router.post('/auth/switch-connection', authenticate, asyncHandler(async (req, res) => {
    const { connectionId } = req.body;
    const result = await authService.switchConnection({
        customerId: req.user.customerId,
        targetConnectionId: connectionId,
        currentUserId: req.user.sub
    });
    return sendSuccess(res, result, 'Connection switched successfully');
}));

/* ==========================================================================
   MODULE 2: ACCOUNT AND CONNECTION MANAGEMENT
   ========================================================================== */

// GET /accounts/me
router.get('/accounts/me', authenticate, asyncHandler(async (req, res) => {
    const result = await accountService.getMyAccount(req.user);
    return sendSuccess(res, result);
}));

// GET /connections
router.get('/connections', authenticate, asyncHandler(async (req, res) => {
    const result = await accountService.getConnections(req.user);
    return sendSuccess(res, result);
}));

// POST /connections/:id/invite (Owner only)
router.post('/connections/:id/invite', authenticate, asyncHandler(async (req, res) => {
    const { msisdn, altContact } = req.body;
    const result = await accountService.inviteMember(req.user, { msisdn, altContact });
    return sendSuccess(res, result, 'Member connection invited', 201);
}));

// DELETE /connections/:id (Owner only)
router.delete('/connections/:id', authenticate, asyncHandler(async (req, res) => {
    const result = await accountService.removeMember(req.user, req.params.id);
    return sendSuccess(res, result, 'Connection removed');
}));

/* ==========================================================================
   MODULE 3: DASHBOARD AND USAGE (FR-02, NFR PERFORMANCE & DEGRADATION)
   ========================================================================== */

// GET /connections/:id/dashboard
router.get('/connections/:id/dashboard', authenticate, asyncHandler(async (req, res) => {
    accountService.validateConnectionAccess(req.user, req.params.id);
    const result = await dashboardService.getDashboard(req.params.id);
    return sendSuccess(res, result);
}));

/* ==========================================================================
   MODULE 4: USAGE HISTORY AND ITEMISED USAGE (6-MONTH LIMIT)
   ========================================================================== */

// GET /connections/:id/usage
router.get('/connections/:id/usage', authenticate, asyncHandler(async (req, res) => {
    accountService.validateConnectionAccess(req.user, req.params.id);
    const { from, to, type, page, limit } = req.query;
    const result = await usageService.getUsageHistory(req.params.id, { from, to, type, page, limit });
    return sendSuccess(res, result);
}));

// GET /connections/:id/usage/summary
router.get('/connections/:id/usage/summary', authenticate, asyncHandler(async (req, res) => {
    accountService.validateConnectionAccess(req.user, req.params.id);
    const { month } = req.query;
    const result = await usageService.getUsageSummary(req.params.id, month);
    return sendSuccess(res, result);
}));

// GET /connections/:id/usage/export (CSV)
router.get('/connections/:id/usage/export', authenticate, asyncHandler(async (req, res) => {
    accountService.validateConnectionAccess(req.user, req.params.id);
    const csv = await usageService.exportCsv(req.params.id, req.query);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="usage_${req.params.id}.csv"`);
    return res.status(200).send(csv);
}));

/* ==========================================================================
   MODULE 5: PLAN CATALOG AND ELIGIBILITY (FR-03, FR-04, AC-07)
   ========================================================================== */

// GET /plans
router.get('/plans', asyncHandler(async (req, res) => {
    const plans = await catalogService.getPlans(req.query);
    return sendSuccess(res, plans);
}));

// GET /plans/compare?ids=id1,id2
router.get('/plans/compare', asyncHandler(async (req, res) => {
    const ids = req.query.ids ? req.query.ids.split(',') : [];
    const plans = await catalogService.comparePlans(ids);
    return sendSuccess(res, plans);
}));

// POST /plans/:id/eligibility-check { connection_id }
router.post('/plans/:id/eligibility-check', optionalAuth, asyncHandler(async (req, res) => {
    const connectionId = req.body.connection_id || req.user?.connectionId;
    if (!connectionId) {
        return sendError(res, 'connection_id is required', 400);
    }
    const result = await catalogService.checkEligibility(req.params.id, connectionId);
    return sendSuccess(res, result);
}));

// GET /addons
router.get('/addons', asyncHandler(async (req, res) => {
    const addons = await catalogService.getAddOns();
    return sendSuccess(res, addons);
}));

/* ==========================================================================
   MODULE 6: PLAN CHANGE, ADD-ONS & PROVISIONING (BR-01, BR-02; AC-03, 04, 05)
   ========================================================================== */

// POST /orders/plan-change { connection_id, plan_id, idempotency_key }
router.post('/orders/plan-change', authenticate, asyncHandler(async (req, res) => {
    const { connection_id, plan_id, idempotency_key } = req.body;
    accountService.validateConnectionAccess(req.user, connection_id);
    const result = await orderService.changePlan({
        connectionId: connection_id,
        planId: plan_id,
        idempotencyKey: idempotency_key,
        user: req.user
    });
    return sendSuccess(res, result, result.message);
}));

// POST /orders/addon { connection_id, addon_id, idempotency_key }
router.post('/orders/addon', authenticate, asyncHandler(async (req, res) => {
    const { connection_id, addon_id, idempotency_key } = req.body;
    accountService.validateConnectionAccess(req.user, connection_id);
    const result = await orderService.purchaseAddOn({
        connectionId: connection_id,
        addonId: addon_id,
        idempotencyKey: idempotency_key,
        user: req.user
    });
    return sendSuccess(res, result, result.message);
}));

// GET /orders/:id
router.get('/orders/:id', authenticate, asyncHandler(async (req, res) => {
    const order = await orderService.getOrder(req.params.id);
    return sendSuccess(res, order);
}));

// GET /provisioning/:id
router.get('/provisioning/:id', authenticate, asyncHandler(async (req, res) => {
    const prov = await orderService.getProvisioningRequest(req.params.id);
    return sendSuccess(res, prov);
}));

/* ==========================================================================
   MODULE 7: RECHARGES, BILLS & PAYMENTS (FR-13)
   ========================================================================== */

// POST /recharges { connection_id, amount, method }
router.post('/recharges', authenticate, asyncHandler(async (req, res) => {
    const { connection_id, amount, method, idempotency_key } = req.body;
    accountService.validateConnectionAccess(req.user, connection_id);
    const result = await paymentService.recharge({
        connectionId: connection_id,
        amount,
        method,
        idempotencyKey: idempotency_key,
        user: req.user
    });
    return sendSuccess(res, result, result.message);
}));

// GET /bills?months=12
router.get('/bills', authenticate, asyncHandler(async (req, res) => {
    const { months = 12 } = req.query;
    const bills = await paymentService.getBills(req.user.accountId, months);
    return sendSuccess(res, bills);
}));

// GET /bills/:id
router.get('/bills/:id', authenticate, asyncHandler(async (req, res) => {
    const bill = await paymentService.getBillById(req.params.id, req.user.accountId);
    return sendSuccess(res, bill);
}));

// GET /bills/:id/pdf
router.get('/bills/:id/pdf', authenticate, asyncHandler(async (req, res) => {
    const { filePath, fileName } = await paymentService.getBillPdf(req.params.id, req.user.accountId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    return res.sendFile(filePath);
}));

// POST /bills/:id/pay
router.post('/bills/:id/pay', authenticate, asyncHandler(async (req, res) => {
    const { method, idempotency_key } = req.body;
    const result = await paymentService.payBill({
        billId: req.params.id,
        method,
        idempotencyKey: idempotency_key,
        user: req.user
    });
    return sendSuccess(res, result, result.message);
}));

/* ==========================================================================
   MODULE 8: FAMILY USAGE CAPS (FR-08, AC-06)
   ========================================================================== */

// PUT /connections/:memberId/cap { data_cap_mb } (Owner only)
router.put('/connections/:memberId/cap', authenticate, asyncHandler(async (req, res) => {
    const { data_cap_mb } = req.body;
    const result = await capsService.setCap(req.user, req.params.memberId, data_cap_mb);
    return sendSuccess(res, result, result.message);
}));

// GET /caps
router.get('/caps', authenticate, asyncHandler(async (req, res) => {
    const caps = await capsService.getCaps(req.user);
    return sendSuccess(res, caps);
}));

/* ==========================================================================
   MODULE 9: ALERTS AND NOTIFICATIONS (FR-09, AC-02)
   ========================================================================== */

// GET /alerts
router.get('/alerts', authenticate, asyncHandler(async (req, res) => {
    const alerts = await alertService.getAlerts(req.user.connectionId);
    return sendSuccess(res, alerts);
}));

/* ==========================================================================
   MODULE 10: SERVICE REQUESTS (BR-03, BR-04)
   ========================================================================== */

// POST /service-requests/alt-contact-otp
router.post('/service-requests/alt-contact-otp', authenticate, asyncHandler(async (req, res) => {
    const connectionId = req.body.connection_id || req.user.connectionId;
    accountService.validateConnectionAccess(req.user, connectionId);
    const result = await requestService.requestAltContactOtp(connectionId);
    return sendSuccess(res, result, result.message);
}));

// POST /service-requests
router.post('/service-requests', authenticate, asyncHandler(async (req, res) => {
    const { connection_id, type, payload } = req.body;
    const connId = connection_id || req.user.connectionId;
    accountService.validateConnectionAccess(req.user, connId);
    const result = await requestService.createServiceRequest(req.user, {
        connectionId: connId,
        type,
        payload
    });
    return sendSuccess(res, result, result.message);
}));

// GET /service-requests
router.get('/service-requests', authenticate, asyncHandler(async (req, res) => {
    const connectionId = req.query.connection_id || req.user.connectionId;
    accountService.validateConnectionAccess(req.user, connectionId);
    const requests = await requestService.getRequests(connectionId);
    return sendSuccess(res, requests);
}));

// PUT /dnd-preferences
router.put('/dnd-preferences', authenticate, asyncHandler(async (req, res) => {
    const connectionId = req.body.connection_id || req.user.connectionId;
    accountService.validateConnectionAccess(req.user, connectionId);
    const result = await requestService.setDndPreferences(connectionId, {
        categories: req.body.categories
    });
    return sendSuccess(res, result, result.message);
}));

// GET /dnd-preferences
router.get('/dnd-preferences', authenticate, asyncHandler(async (req, res) => {
    const connectionId = req.query.connection_id || req.user.connectionId;
    accountService.validateConnectionAccess(req.user, connectionId);
    const result = await requestService.getDndPreferences(connectionId);
    return sendSuccess(res, result);
}));

/* ==========================================================================
   MODULE 11: COMPLAINTS & TICKETING (FR-10)
   ========================================================================== */

// POST /tickets
router.post('/tickets', authenticate, asyncHandler(async (req, res) => {
    const { category, description, connection_id, priority, attachments } = req.body;
    const ticket = await ticketService.createTicket(req.user, {
        category,
        description,
        connectionId: connection_id,
        priority,
        attachments
    });
    return sendSuccess(res, ticket, 'Ticket created', 201);
}));

// GET /tickets
router.get('/tickets', authenticate, asyncHandler(async (req, res) => {
    const isStaff = ['Agent', 'Supervisor', 'ProductManager', 'Admin'].includes(req.user.role);
    const customerId = isStaff ? req.query.customerId : req.user.customerId;
    const tickets = await ticketService.getTickets({
        customerId,
        status: req.query.status
    });
    return sendSuccess(res, tickets);
}));

// GET /tickets/:id
router.get('/tickets/:id', authenticate, asyncHandler(async (req, res) => {
    const ticket = await ticketService.getTicketById(req.params.id);
    return sendSuccess(res, ticket);
}));

// POST /tickets/:id/comments
router.post('/tickets/:id/comments', authenticate, asyncHandler(async (req, res) => {
    const comment = await ticketService.addComment(req.params.id, req.user, req.body.comment);
    return sendSuccess(res, comment, 'Comment added', 201);
}));

// PUT /tickets/:id/status
router.put('/tickets/:id/status', authenticate, requireRoles('Agent', 'Supervisor', 'Admin'), asyncHandler(async (req, res) => {
    const ticket = await ticketService.updateStatus(req.params.id, req.body.status, req.user);
    return sendSuccess(res, ticket, 'Status updated');
}));

/* ==========================================================================
   MODULE 12: AGENT CONSOLE (FR-11, FR-12, AC-08)
   ========================================================================== */

// GET /agent/search?q=
router.get('/agent/search', authenticate, requireRoles('Agent', 'Supervisor', 'Admin'), asyncHandler(async (req, res) => {
    const unmask = req.query.unmask === 'true';
    const results = await agentService.searchCustomer(req.query.q, { unmask, staffUser: req.user });
    return sendSuccess(res, results);
}));

// GET /agent/customer360/:id
router.get('/agent/customer360/:id', authenticate, requireRoles('Agent', 'Supervisor', 'Admin'), asyncHandler(async (req, res) => {
    const unmask = req.query.unmask === 'true';
    const profile = await agentService.getCustomer360(req.params.id, { unmask, staffUser: req.user });
    return sendSuccess(res, profile);
}));

// POST /agent/unmask
router.post('/agent/unmask', authenticate, requireRoles('Agent', 'Supervisor', 'Admin'), asyncHandler(async (req, res) => {
    const { customerId, field } = req.body;
    const result = await agentService.unmaskPii(req.user, { customerId, field });
    return sendSuccess(res, result);
}));

// POST /goodwill { connection_id, amount, reason } (AC-08)
router.post('/goodwill', authenticate, requireRoles('Agent', 'Supervisor', 'Admin'), asyncHandler(async (req, res) => {
    const { connection_id, amount, reason } = req.body;
    const result = await agentService.applyGoodwillCredit(req.user, {
        connectionId: connection_id,
        amount,
        reason
    });
    return sendSuccess(res, result, result.message);
}));

// GET /goodwill/queue (Supervisor queue)
router.get('/goodwill/queue', authenticate, requireRoles('Supervisor', 'Admin'), asyncHandler(async (req, res) => {
    const queue = await agentService.getGoodwillQueue();
    return sendSuccess(res, queue);
}));

// POST /goodwill/:id/decision (Supervisor only, cannot self-approve)
router.post('/goodwill/:id/decision', authenticate, requireRoles('Supervisor', 'Admin'), asyncHandler(async (req, res) => {
    const { decision, decisionReason } = req.body;
    const result = await agentService.decideGoodwillCredit(req.user, req.params.id, { decision, decisionReason });
    return sendSuccess(res, result, result.message);
}));

/* ==========================================================================
   MODULE 13 & 14: PRODUCT ADMIN CONSOLE & RBAC (AC-07)
   ========================================================================== */

// POST /admin/plans
router.post('/admin/plans', authenticate, requireRoles('ProductManager', 'Admin'), asyncHandler(async (req, res) => {
    const plan = await adminService.createPlan(req.user, req.body);
    return sendSuccess(res, plan, 'Plan created', 201);
}));

// PUT /admin/plans/:id (Versioning)
router.put('/admin/plans/:id', authenticate, requireRoles('ProductManager', 'Admin'), asyncHandler(async (req, res) => {
    const plan = await adminService.updatePlan(req.user, req.params.id, req.body);
    return sendSuccess(res, plan, 'Plan version updated');
}));

// POST /admin/addons
router.post('/admin/addons', authenticate, requireRoles('ProductManager', 'Admin'), asyncHandler(async (req, res) => {
    const addon = await adminService.createAddOn(req.user, req.body);
    return sendSuccess(res, addon, 'Add-on created', 201);
}));

// POST /admin/rules (Visual builder backend)
router.post('/admin/rules', authenticate, requireRoles('ProductManager', 'Admin'), asyncHandler(async (req, res) => {
    const rule = await adminService.addEligibilityRule(req.user, req.body);
    return sendSuccess(res, rule, 'Rule created', 201);
}));

// GET /admin/rules?targetType=&targetId=
router.get('/admin/rules', authenticate, requireRoles('ProductManager', 'Admin'), asyncHandler(async (req, res) => {
    const { targetType, targetId } = req.query;
    const rules = await adminService.getRulesForTarget(targetType, targetId);
    return sendSuccess(res, rules);
}));

// DELETE /admin/rules/:id
router.delete('/admin/rules/:id', authenticate, requireRoles('ProductManager', 'Admin'), asyncHandler(async (req, res) => {
    const result = await adminService.deleteEligibilityRule(req.user, req.params.id);
    return sendSuccess(res, result);
}));

// POST /admin/rules/test (Preview against sample customer)
router.post('/admin/rules/test', authenticate, requireRoles('ProductManager', 'Admin'), asyncHandler(async (req, res) => {
    const result = await adminService.testRulesAgainstCustomer(req.body);
    return sendSuccess(res, result);
}));

// GET /admin/config
router.get('/admin/config', authenticate, requireRoles('ProductManager', 'Admin'), asyncHandler(async (req, res) => {
    const config = await adminService.getSystemConfig();
    return sendSuccess(res, config);
}));

// PUT /admin/config
router.put('/admin/config', authenticate, requireRoles('ProductManager', 'Admin'), asyncHandler(async (req, res) => {
    const { key, value } = req.body;
    const result = await adminService.updateSystemConfig(req.user, key, value);
    return sendSuccess(res, result);
}));

// Staff management (Admin only)
router.post('/admin/staff', authenticate, requireRoles('Admin'), asyncHandler(async (req, res) => {
    const user = await adminService.createStaffUser(req.user, req.body);
    return sendSuccess(res, user, 'Staff user created', 201);
}));

router.get('/admin/staff', authenticate, requireRoles('Admin'), asyncHandler(async (req, res) => {
    const staff = await adminService.getStaffUsers();
    return sendSuccess(res, staff);
}));

// Audit logs
router.get('/audit/logs', authenticate, requireRoles('Admin', 'Supervisor'), asyncHandler(async (req, res) => {
    const logs = auditService.getLogs(req.query);
    return sendSuccess(res, logs);
}));

/* ==========================================================================
   MODULE 15: MOCK SERVICES & TEST CONTROL PANEL (FR-06, AC-04, DEGRADATION)
   ========================================================================== */

// GET /mock/state
router.get('/mock/state', asyncHandler(async (req, res) => {
    return sendSuccess(res, {
        provisioning: mockState.provisioning,
        paymentGateway: { mode: mockState.paymentGateway.mode },
        smsGateway: { mode: mockState.smsGateway.mode, inboxCount: mockState.smsGateway.inbox.length },
        usageMediation: mockState.usageMediation
    });
}));

// POST /mock/provisioning/mode
router.post('/mock/provisioning/mode', asyncHandler(async (req, res) => {
    const { mode, latencyMs } = req.body;
    setProvisioningMode(mode, latencyMs);
    return sendSuccess(res, mockState.provisioning, `Provisioning mode set to ${mode}`);
}));

// POST /mock/payment/mode
router.post('/mock/payment/mode', asyncHandler(async (req, res) => {
    const { mode } = req.body;
    setPaymentMode(mode);
    return sendSuccess(res, mockState.paymentGateway, `Payment mode set to ${mode}`);
}));

// POST /mock/sms/mode
router.post('/mock/sms/mode', asyncHandler(async (req, res) => {
    const { mode } = req.body;
    setSmsDeliveryMode(mode);
    return sendSuccess(res, mockState.smsGateway, `SMS delivery mode set to ${mode}`);
}));

// GET /mock/sms/inbox
router.get('/mock/sms/inbox', asyncHandler(async (req, res) => {
    const inbox = getSmsInbox(req.query.to);
    return sendSuccess(res, inbox);
}));

// DELETE /mock/sms/clear
router.delete('/mock/sms/clear', asyncHandler(async (req, res) => {
    clearSmsInbox();
    return sendSuccess(res, { cleared: true }, 'SMS inbox cleared');
}));

// POST /mock/mediation/delay
router.post('/mock/mediation/delay', asyncHandler(async (req, res) => {
    const { delayed } = req.body;
    setMediationDelayed(Boolean(delayed));
    return sendSuccess(res, mockState.usageMediation, `Mediation delay set to ${delayed}`);
}));

// POST /mock/mediation/emit (Trigger usage consumption directly for testing & demo)
router.post('/mock/mediation/emit', asyncHandler(async (req, res) => {
    const { connectionId, type, quantity } = req.body;
    const result = await usageConsumerWorker.processUsage({ connectionId, type, quantity });
    return sendSuccess(res, result, 'Usage event ingested and processed');
}));

export default router;
