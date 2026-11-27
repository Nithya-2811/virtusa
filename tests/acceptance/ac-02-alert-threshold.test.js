import assert from 'node:assert';
import { execute, queryOne, queryAll } from '../../src/db/database.js';
import { alertService } from '../../src/modules/alert/alert.service.js';
import { clearSmsInbox, getSmsInbox } from '../../src/mocks/mock-state.js';

export async function runAc02Test() {
    console.log('\n--- Running AC-02: 8 of 10 GB Triggers Exactly One 80% Alert Test ---');
    clearSmsInbox();

    // Setup fresh test bucket: 10,000 MB allowance (10 GB)
    const testSubId = 'sub-test-ac02';
    const testBucketId = 'ub-test-ac02';
    const testConnId = 'conn-1';

    execute('DELETE FROM alerts WHERE bucket_id = ?', [testBucketId]);
    execute('DELETE FROM usage_buckets WHERE id = ?', [testBucketId]);
    execute('DELETE FROM subscriptions WHERE id = ?', [testSubId]);

    execute(`
        INSERT INTO subscriptions (id, connection_id, plan_id, start_date, end_date, status)
        VALUES (?, ?, 'plan-prep-10', '2026-03-01', '2026-03-31', 'ACTIVE')
    `, [testSubId, testConnId]);

    // Initial usage: 5 GB (5000 MB) out of 10 GB (50%) -> No alert
    execute(`
        INSERT INTO usage_buckets (id, subscription_id, type, source, allowance, used, valid_till)
        VALUES (?, ?, 'data', 'plan', 10000, 5000, '2026-03-31')
    `, [testBucketId, testSubId]);

    const res1 = await alertService.checkBucketThreshold(testBucketId, 'CYCLE-2026-03');
    assert.strictEqual(res1.alertsSent.length, 0, 'No alert should trigger at 50% usage');
    console.log('✓ Step 1: 5 GB of 10 GB used (50%) -> 0 alerts triggered');

    // Update usage to 8 GB (8000 MB) out of 10 GB (80%) -> MUST trigger 80% alert!
    execute('UPDATE usage_buckets SET used = 8000 WHERE id = ?', [testBucketId]);
    const res2 = await alertService.checkBucketThreshold(testBucketId, 'CYCLE-2026-03');
    assert.deepStrictEqual(res2.alertsSent, [80], 'Must trigger 80% threshold alert');

    const inbox = getSmsInbox('9876543210');
    assert(inbox.some(sms => sms.message.includes('80%')), 'SMS inbox must contain 80% alert notification');
    console.log('✓ Step 2: 8 GB of 10 GB used (80%) -> Exactly one 80% alert sent via SMS');

    // Duplicate check: Update to 8,200 MB in same cycle -> MUST NOT trigger duplicate alert!
    execute('UPDATE usage_buckets SET used = 8200 WHERE id = ?', [testBucketId]);
    const res3 = await alertService.checkBucketThreshold(testBucketId, 'CYCLE-2026-03');
    assert.strictEqual(res3.alertsSent.length, 0, 'Must NOT trigger duplicate 80% alert in the same cycle');

    const totalAlertsInDb = queryAll('SELECT * FROM alerts WHERE bucket_id = ? AND threshold = 80', [testBucketId]);
    assert.strictEqual(totalAlertsInDb.length, 1, 'Database unique constraint must ensure exactly 1 alert record');
    console.log('✓ Step 3: Repeated usage updates in same cycle triggered 0 duplicate alerts');

    // New Cycle: Reset bucket in new cycle -> Alert can trigger again in new cycle
    execute('UPDATE usage_buckets SET used = 8000 WHERE id = ?', [testBucketId]);
    const res4 = await alertService.checkBucketThreshold(testBucketId, 'CYCLE-2026-04');
    assert.deepStrictEqual(res4.alertsSent, [80], 'Must trigger alert again when in a new cycle');
    console.log('✓ Step 4: In new cycle (CYCLE-2026-04), 80% alert fires again as expected');

    // Cleanup test records
    execute('DELETE FROM alerts WHERE bucket_id = ?', [testBucketId]);
    execute('DELETE FROM usage_buckets WHERE id = ?', [testBucketId]);
    execute('DELETE FROM subscriptions WHERE id = ?', [testSubId]);

    console.log('★ AC-02 PASSED: 8 of 10 GB used triggers exactly one 80% alert guaranteed by unique constraint');
    return true;
}

if (process.argv[1].endsWith('ac-02-alert-threshold.test.js')) {
    runAc02Test();
}
