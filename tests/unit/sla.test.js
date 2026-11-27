import assert from 'node:assert';
import { ticketService } from '../../src/modules/ticket/ticket.service.js';

export function runSlaUnitTests() {
    console.log('\n--- Running Unit Tests: Ticket SLA Calculation ---');

    // Case 1: Ticket created 10 hours ago with 12 hour SLA (elapsed = 83% -> nearing breach)
    const now = Date.now();
    const tenHoursAgo = new Date(now - 10 * 60 * 60 * 1000).toISOString();
    const twoHoursFuture = new Date(now + 2 * 60 * 60 * 1000).toISOString();

    const ticket1 = {
        id: 't1',
        ticket_number: 'TKT-TEST-1',
        category: 'network',
        sla_hours: 12,
        created_at: tenHoursAgo,
        sla_due_at: twoHoursFuture,
        status: 'Open'
    };

    const enriched1 = ticketService.enrichTicketWithSla(ticket1);
    assert.strictEqual(enriched1.sla.isBreached, false, 'Ticket should not be marked breached yet');
    assert.strictEqual(enriched1.sla.isNearingBreach, true, 'Ticket at 83% elapsed SLA should be flagged as nearing breach');
    console.log(`✓ SLA Ticket 1: 83% elapsed -> isNearingBreach = ${enriched1.sla.isNearingBreach}`);

    // Case 2: Ticket created 15 hours ago with 12 hour SLA -> Breached!
    const fifteenHoursAgo = new Date(now - 15 * 60 * 60 * 1000).toISOString();
    const threeHoursAgo = new Date(now - 3 * 60 * 60 * 1000).toISOString();

    const ticket2 = {
        id: 't2',
        ticket_number: 'TKT-TEST-2',
        category: 'network',
        sla_hours: 12,
        created_at: fifteenHoursAgo,
        sla_due_at: threeHoursAgo,
        status: 'Open'
    };

    const enriched2 = ticketService.enrichTicketWithSla(ticket2);
    assert.strictEqual(enriched2.sla.isBreached, true, 'Ticket past due date must be marked as breached');
    console.log(`✓ SLA Ticket 2: Past due date -> isBreached = ${enriched2.sla.isBreached}`);

    console.log('★ Ticket SLA Unit Tests Passed!');
    return true;
}

if (process.argv[1].endsWith('sla.test.js')) {
    runSlaUnitTests();
}
