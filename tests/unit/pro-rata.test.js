import assert from 'node:assert';
import { orderService } from '../../src/modules/order/order.service.js';

export function runProRataUnitTests() {
    console.log('\n--- Running Unit Tests: Pro-Rata Calculator ---');

    // 30-day cycle, 15 days remaining
    // Upgrade from $30 plan to $60 plan (difference = $30)
    // Expected pro-rata = $30 * 15 / 30 = $15.00
    const now = Date.now();
    const cycleStart = new Date(now - 15 * 24 * 60 * 60 * 1000).toISOString();
    const cycleEnd = new Date(now + 15 * 24 * 60 * 60 * 1000).toISOString();

    const charge = orderService.calculateProRata({
        newPrice: 60.0,
        oldPrice: 30.0,
        cycleStart,
        cycleEnd
    });

    assert(Math.abs(charge - 15.0) <= 0.5, `Expected approximately $15.00 pro-rata charge but got $${charge}`);
    console.log(`✓ Pro-rata calculation: New $60, Old $30, half-cycle -> $${charge.toFixed(2)}`);

    // Downgrade should have 0 pro-rata charge
    const downgradeCharge = orderService.calculateProRata({
        newPrice: 30.0,
        oldPrice: 60.0,
        cycleStart,
        cycleEnd
    });
    assert.strictEqual(downgradeCharge, 0, 'Downgrade must have 0 immediate pro-rata charge');
    console.log('✓ Downgrade returns $0 pro-rata charge');

    console.log('★ Pro-Rata Unit Tests Passed!');
    return true;
}

if (process.argv[1].endsWith('pro-rata.test.js')) {
    runProRataUnitTests();
}
