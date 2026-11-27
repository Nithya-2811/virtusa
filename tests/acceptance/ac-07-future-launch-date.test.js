import assert from 'node:assert';
import { execute, queryOne } from '../../src/db/database.js';
import { catalogService } from '../../src/modules/catalog/catalog.service.js';
import { adminService } from '../../src/modules/admin/admin.service.js';
import { schedulerWorker } from '../../src/workers/scheduler.worker.js';

export async function runAc07Test() {
    console.log('\n--- Running AC-07: Future-Dated Plan Appears Only After Launch Date Test ---');

    const staffUser = { staffId: 'staff-pm-1', role: 'ProductManager' };
    const futureLaunchDate = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(); // 5 days in future

    // 1. Product Manager creates a future-dated plan
    const testCode = `PLAN-TEST-${Date.now()}`;
    const newPlan = await adminService.createPlan(staffUser, {
        code: testCode,
        name: 'Super Quantum Plan (Future)',
        type: 'postpaid',
        price: 89.0,
        validityDays: 30,
        dataMb: 80000,
        launchDate: futureLaunchDate,
        status: 'SCHEDULED'
    });
    assert(newPlan.id, 'Plan should be created');
    console.log(`✓ Step 1: Created scheduled plan '${newPlan.name}' with future launch date: ${futureLaunchDate}`);

    // 2. Query public catalog before launch date -> MUST NOT appear!
    const catalogBefore = await catalogService.getPlans();
    const foundBefore = catalogBefore.some(p => p.code === testCode);
    assert.strictEqual(foundBefore, false, 'Future-dated plan must NOT appear in public catalog before its launch date');
    console.log('✓ Step 2: Verified future-dated plan is HIDDEN from public catalog before launch date');

    // 3. Simulate arrival of launch date
    execute('UPDATE plans SET launch_date = datetime(\'now\', \'-1 minute\') WHERE id = ?', [newPlan.id]);

    // Scheduler worker activates scheduled plans
    await schedulerWorker.activateScheduledPlans();

    // 4. Query public catalog after launch date -> MUST appear!
    const catalogAfter = await catalogService.getPlans();
    const foundAfter = catalogAfter.some(p => p.code === testCode);
    assert.strictEqual(foundAfter, true, 'Plan must appear in public catalog once launch date is reached');
    console.log('✓ Step 3: Verified plan automatically appears in public catalog after launch date arrives');

    console.log('★ AC-07 PASSED: Future-dated plan appears only after launch date');
    return true;
}

if (process.argv[1].endsWith('ac-07-future-launch-date.test.js')) {
    runAc07Test();
}
