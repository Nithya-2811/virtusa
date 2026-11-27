import assert from 'node:assert';
import { execute, queryOne } from '../../src/db/database.js';
import { agentService } from '../../src/modules/agent/agent.service.js';

export async function runAc08Test() {
    console.log('\n--- Running AC-08: Goodwill Credit Approval Threshold Workflow Test ---');

    const agent = { staffId: 'staff-agent-1', role: 'Agent' };
    const supervisor = { staffId: 'staff-sup-1', role: 'Supervisor' };
    const connectionId = 'conn-4'; // Charlie's prepaid connection

    // Test 1: Credit amount <= threshold ($30 <= $50) -> Approved immediately
    const immediateRes = await agentService.applyGoodwillCredit(agent, {
        connectionId,
        amount: 30.0,
        reason: 'Courtesy credit for minor network latency'
    });
    assert.strictEqual(immediateRes.status, 'Approved', 'Amount below threshold should be Approved immediately');
    console.log('✓ Step 1: Credit of $30.00 (<= $50 threshold) applied immediately without queue');

    // Test 2: Credit amount > threshold ($85 > $50) -> Must be PendingApproval (AC-08!)
    const pendingRes = await agentService.applyGoodwillCredit(agent, {
        connectionId,
        amount: 85.0,
        reason: 'Compensation for service disruption'
    });
    assert.strictEqual(pendingRes.status, 'PendingApproval', 'Amount exceeding threshold must enter PendingApproval status');
    assert(pendingRes.message.includes('Supervisor approval'), 'Message must indicate queued for supervisor approval');
    console.log(`✓ Step 2: Credit of $85.00 (> $50 threshold) set to status: ${pendingRes.status}`);

    // Verification 2: Appears in supervisor queue
    const queue = await agentService.getGoodwillQueue();
    const inQueue = queue.some(q => q.id === pendingRes.id);
    assert.strictEqual(inQueue, true, 'Request must be present in supervisor approval queue');
    console.log('✓ Step 3: Verified credit request is visible in Supervisor queue');

    // Test 3: Agent CANNOT approve their own request (Anti-self-approval rule)
    try {
        await agentService.decideGoodwillCredit(agent, pendingRes.id, {
            decision: 'Approved',
            decisionReason: 'Self approval attempt'
        });
        assert.fail('Agent must NOT be allowed to approve their own credit request');
    } catch (err) {
        assert.strictEqual(err.status, 403, 'Must return HTTP 403 Forbidden on self-approval');
        console.log('✓ Step 4: Agent self-approval attempt blocked with HTTP 403 Forbidden');
    }

    // Test 4: Supervisor approves the request
    const decisionRes = await agentService.decideGoodwillCredit(supervisor, pendingRes.id, {
        decision: 'Approved',
        decisionReason: 'Disruption confirmed by NOC telemetry'
    });
    assert.strictEqual(decisionRes.status, 'Approved', 'Supervisor must be able to approve pending request');
    console.log('✓ Step 5: Supervisor approved goodwill request');

    console.log('★ AC-08 PASSED: Goodwill credit above threshold is Pending Approval with strict anti-self-approval enforcement');
    return true;
}

if (process.argv[1].endsWith('ac-08-goodwill-approval.test.js')) {
    runAc08Test();
}
