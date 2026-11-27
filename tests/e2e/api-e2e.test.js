import assert from 'node:assert';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import app from '../../src/app.js';
import { authStore } from '../../src/modules/auth/auth.service.js';
import { execute, queryOne } from '../../src/db/database.js';

// In-process Express request dispatcher (sandbox-safe, no TCP sockets required)
function dispatchRequest(method, url, { body = null, headers = {} } = {}) {
    return new Promise((resolve, reject) => {
        const reqStream = new PassThrough();
        reqStream.method = method.toUpperCase();
        reqStream.url = url;
        reqStream.headers = {
            'content-type': 'application/json',
            ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]))
        };
        reqStream.connection = { remoteAddress: '127.0.0.1' };
        reqStream.socket = { remoteAddress: '127.0.0.1' };

        const resChunks = [];
        const res = new EventEmitter();
        res.statusCode = 200;
        res.headers = {};
        res.setHeader = (k, v) => { res.headers[k.toLowerCase()] = v; };
        res.getHeader = (k) => res.headers[k.toLowerCase()];
        res.removeHeader = (k) => { delete res.headers[k.toLowerCase()]; };
        res.writeHead = (code, hdrs = {}) => {
            res.statusCode = code;
            Object.entries(hdrs).forEach(([k, v]) => res.setHeader(k, v));
        };
        res.write = (chunk) => {
            resChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
            return true;
        };
        res.end = (chunk) => {
            if (chunk) res.write(chunk);
            const rawBody = Buffer.concat(resChunks).toString('utf8');
            let parsed = rawBody;
            try { parsed = JSON.parse(rawBody); } catch { /* non-JSON */ }
            resolve({ status: res.statusCode, headers: res.headers, body: parsed, raw: rawBody });
        };

        if (body !== null) {
            const payload = typeof body === 'string' ? body : JSON.stringify(body);
            reqStream.headers['content-length'] = Buffer.byteLength(payload);
            reqStream.push(payload);
        }
        reqStream.push(null);

        app(reqStream, res, (err) => {
            if (err) reject(err);
        });
    });
}

export async function runApiE2ETests() {
    console.log('\n--- Running End-to-End (E2E) HTTP API Tests ---');
    authStore.clear();

    // 1. Health check
    const health = await dispatchRequest('GET', '/health');
    assert.strictEqual(health.status, 200);
    assert.strictEqual(health.body.status, 'UP');
    console.log('✓ GET /health -> 200 UP');

    // 2. Unauthenticated access to protected route -> 401
    const unauth = await dispatchRequest('GET', '/api/v1/accounts/me');
    assert.strictEqual(unauth.status, 401);
    console.log('✓ GET /api/v1/accounts/me (no token) -> 401 Unauthorized');

    // 3. Subscriber OTP login flow
    const otpReq = await dispatchRequest('POST', '/api/v1/auth/otp/request', {
        body: { msisdn: '9876543210' }
    });
    assert.strictEqual(otpReq.status, 200);
    const otp = otpReq.body.data.testOtpHint;

    const otpVerify = await dispatchRequest('POST', '/api/v1/auth/otp/verify', {
        body: { msisdn: '9876543210', otp }
    });
    assert.strictEqual(otpVerify.status, 200);
    const subToken = otpVerify.body.data.accessToken;
    assert(subToken, 'Subscriber JWT must be issued');
    console.log('✓ Subscriber OTP login -> JWT issued');

    // 4. Dashboard endpoint
    const dash = await dispatchRequest('GET', '/api/v1/connections/conn-1/dashboard', {
        headers: { Authorization: `Bearer ${subToken}` }
    });
    assert.strictEqual(dash.status, 200);
    assert(dash.body.data.lastUpdated, 'Dashboard must include lastUpdated timestamp');
    console.log('✓ GET /api/v1/connections/conn-1/dashboard -> 200 OK');

    // 5. Cross-account access check -> 403
    const crossAcc = await dispatchRequest('GET', '/api/v1/connections/conn-3/dashboard', {
        headers: { Authorization: `Bearer ${subToken}` }
    });
    assert.strictEqual(crossAcc.status, 403);
    console.log('✓ Cross-account access blocked -> 403 Forbidden');

    // 6. Plan Catalog & Add-ons (verifying fix for getAddOns)
    const plansRes = await dispatchRequest('GET', '/api/v1/plans');
    assert.strictEqual(plansRes.status, 200);
    assert(Array.isArray(plansRes.body.data) && plansRes.body.data.length >= 4);

    const addonsRes = await dispatchRequest('GET', '/api/v1/addons');
    assert.strictEqual(addonsRes.status, 200);
    assert(Array.isArray(addonsRes.body.data) && addonsRes.body.data.length >= 4);
    console.log('✓ GET /api/v1/plans & /api/v1/addons -> 200 OK');

    // 7. Ticket creation & retrieval
    const ticketRes = await dispatchRequest('POST', '/api/v1/tickets', {
        headers: { Authorization: `Bearer ${subToken}` },
        body: { category: 'network', description: 'E2E test ticket for signal drop', connection_id: 'conn-1' }
    });
    assert.strictEqual(ticketRes.status, 201);
    assert(ticketRes.body.data.ticket_number.startsWith('TKT-'));
    console.log(`✓ POST /api/v1/tickets -> 201 Created (${ticketRes.body.data.ticket_number})`);

    // 8. Staff Agent Login & RBAC verification
    const agentLogin = await dispatchRequest('POST', '/api/v1/auth/staff/login', {
        body: { email: 'agent@telecom.com', password: 'Agent123!' }
    });
    assert.strictEqual(agentLogin.status, 200);
    const agentToken = agentLogin.body.data.accessToken;

    // Subscriber blocked from Agent search -> 403
    const subOnAgent = await dispatchRequest('GET', '/api/v1/agent/search?q=9876543210', {
        headers: { Authorization: `Bearer ${subToken}` }
    });
    assert.strictEqual(subOnAgent.status, 403);

    // Agent allowed on Agent search -> 200 with PII masked
    const agentSearch = await dispatchRequest('GET', '/api/v1/agent/search?q=9876543210', {
        headers: { Authorization: `Bearer ${agentToken}` }
    });
    assert.strictEqual(agentSearch.status, 200);
    assert.strictEqual(agentSearch.body.data[0].isMasked, true);
    assert(agentSearch.body.data[0].msisdn.includes('XXXXX'), 'MSISDN must be masked by default');
    console.log('✓ Agent Customer 360 search & PII masking verified');

    // 9. Mock Test-Control Panel endpoints
    const mockStateRes = await dispatchRequest('GET', '/api/v1/mock/state');
    assert.strictEqual(mockStateRes.status, 200);
    assert(mockStateRes.body.data.provisioning);
    console.log('✓ GET /api/v1/mock/state -> 200 OK');

    console.log('★ End-to-End (E2E) HTTP API Tests Passed!');
    return true;
}

if (process.argv[1].endsWith('api-e2e.test.js')) {
    runApiE2ETests();
}
