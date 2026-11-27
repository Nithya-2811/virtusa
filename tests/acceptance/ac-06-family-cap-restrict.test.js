import assert from 'node:assert';
import { execute, queryOne } from '../../src/db/database.js';
import { capsService } from '../../src/modules/account/caps.service.js';
import { usageConsumerWorker } from '../../src/workers/usage-consumer.worker.js';
import { clearSmsInbox, getSmsInbox } from '../../src/mocks/mock-state.js';

export async function runAc06Test() {
    console.log('\n--- Running AC-06: 5 GB Family Cap Reached Restricts Data & Notifies Both Users Test ---');
    clearSmsInbox();

    // Setup: John (conn-1 / 9876543210) is Account Owner
    // Alice (conn-2 / 9876543211) is Family Member
    const ownerUser = {
        customerId: 'cust-1',
        connectionId: 'conn-1',
        accountId: 'acc-1',
        role: 'AccountOwner'
    };
    const memberConnectionId = 'conn-2';

    // 1. Owner sets 5 GB (5000 MB) usage cap on member
    const capResult = await capsService.setCap(ownerUser, memberConnectionId, 5000);
    assert.strictEqual(capResult.dataCapMb, 5000, 'Cap must be set to 5000 MB');
    console.log('✓ Step 1: Owner set 5 GB monthly data cap for member');

    // Reset member usage & restriction flag for test
    execute('DELETE FROM usage_records WHERE connection_id = ?', [memberConnectionId]);
    execute('UPDATE connections SET data_restricted = 0 WHERE id = ?', [memberConnectionId]);

    // 2. Consume 4,000 MB (80% of cap) -> Not restricted yet
    await usageConsumerWorker.processUsage({
        connectionId: memberConnectionId,
        type: 'data',
        quantity: 4000
    });
    let conn = queryOne('SELECT data_restricted FROM connections WHERE id = ?', [memberConnectionId]);
    assert.strictEqual(conn.data_restricted, 0, 'Data should not be restricted at 4 GB');
    console.log('✓ Step 2: Member consumed 4 GB (80%) -> Data is unrestricted');

    // 3. Consume additional 1,000 MB (Total 5,000 MB = 100% of 5 GB cap)
    await usageConsumerWorker.processUsage({
        connectionId: memberConnectionId,
        type: 'data',
        quantity: 1000
    });

    // Verification 1: Connection data_restricted flag set to 1
    conn = queryOne('SELECT data_restricted FROM connections WHERE id = ?', [memberConnectionId]);
    assert.strictEqual(conn.data_restricted, 1, 'Connection data_restricted must be set to 1');
    console.log('✓ Step 3: 5 GB cap reached -> Mobile data restricted by provisioning');

    // Verification 2: Notifications sent to BOTH users (Member AND Owner!)
    const memberSms = getSmsInbox('9876543211');
    const ownerSms = getSmsInbox('9876543210');

    assert(memberSms.length > 0, 'Notification must be sent to member');
    assert(memberSms.some(s => s.message.includes('100%') && s.message.includes('cap')), 'Member notification must cite 100% cap reach');

    assert(ownerSms.length > 0, 'Notification must be sent to account owner');
    assert(ownerSms.some(s => s.message.includes('Family Alert') && s.message.includes('9876543211')), 'Owner notification must identify member line');
    console.log('✓ Step 4: Notifications delivered to BOTH Member (9876543211) and Owner (9876543210)');

    console.log('★ AC-06 PASSED: 5 GB cap reached restricts data and notifies both users');
    return true;
}

if (process.argv[1].endsWith('ac-06-family-cap-restrict.test.js')) {
    runAc06Test();
}
