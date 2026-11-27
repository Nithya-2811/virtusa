import crypto from 'node:crypto';
import { initDatabase, execute, queryOne, transaction } from './database.js';

export function seedDatabase() {
    initDatabase();

    // Check if already seeded
    const existing = queryOne('SELECT count(*) as cnt FROM customers');
    if (existing && existing.cnt > 0) {
        console.log('Database already contains seed data.');
        return;
    }

    console.log('Seeding UC-14 database with initial sample data...');

    transaction((db) => {
        // 1. Staff Users (Agent, Supervisor, ProductManager, Admin)
        const hashPassword = (pw) => crypto.createHash('sha256').update(pw).digest('hex');

        db.prepare(`
            INSERT INTO staff_users (id, name, email, password_hash, role, status) VALUES
            ('staff-agent-1', 'Sarah Jenkins (Agent)', 'agent@telecom.com', ?, 'Agent', 'ACTIVE'),
            ('staff-sup-1', 'Michael Vance (Supervisor)', 'supervisor@telecom.com', ?, 'Supervisor', 'ACTIVE'),
            ('staff-pm-1', 'Elena Rostova (Product Manager)', 'pm@telecom.com', ?, 'ProductManager', 'ACTIVE'),
            ('staff-admin-1', 'David Administrator', 'admin@telecom.com', ?, 'Admin', 'ACTIVE')
        `).run(
            hashPassword('Agent123!'),
            hashPassword('Super123!'),
            hashPassword('Prod123!'),
            hashPassword('Admin123!')
        );

        // 2. Customers
        db.prepare(`
            INSERT INTO customers (id, name, email, type, status) VALUES
            ('cust-1', 'Johnathan Doe', 'john.doe@example.com', 'individual', 'ACTIVE'),
            ('cust-2', 'Bob Smith (Overdue)', 'bob.smith@example.com', 'individual', 'ACTIVE'),
            ('cust-3', 'Charlie Brown (Prepaid Test)', 'charlie.b@example.com', 'individual', 'ACTIVE'),
            ('cust-4', 'Acme Corp Enterprises', 'admin@acmecorp.com', 'business', 'ACTIVE')
        `).run();

        // 3. Accounts
        db.prepare(`
            INSERT INTO accounts (id, customer_id, owner_customer_id, account_type, status, balance) VALUES
            ('acc-1', 'cust-1', 'cust-1', 'postpaid', 'ACTIVE', 0.0),
            ('acc-prepaid-1', 'cust-1', 'cust-1', 'prepaid', 'ACTIVE', 75.0),
            ('acc-2', 'cust-2', 'cust-2', 'postpaid', 'ACTIVE', 0.0),
            ('acc-3', 'cust-3', 'cust-3', 'prepaid', 'ACTIVE', 30.0)
        `).run();

        // 4. Connections
        // Johnathan Doe lines: Primary Owner line (9876543210), Family Member line Alice (9876543211)
        // Bob Smith line: 9876543212 (has 35-day overdue bill, for AC-05)
        // Charlie Brown line: 9800000004 (magic fail MSISDN for AC-04)
        db.prepare(`
            INSERT INTO connections (id, account_id, msisdn, role, sim_status, activated_on, alt_contact, data_restricted) VALUES
            ('conn-1', 'acc-1', '9876543210', 'owner', 'ACTIVE', '2025-01-15', '9899991111', 0),
            ('conn-2', 'acc-1', '9876543211', 'member', 'ACTIVE', '2025-02-01', '9876543210', 0),
            ('conn-3', 'acc-2', '9876543212', 'owner', 'ACTIVE', '2024-06-10', '9899992222', 0),
            ('conn-4', 'acc-3', '9800000004', 'owner', 'ACTIVE', '2025-03-01', '9899993333', 0)
        `).run();

        // 5. Plans
        const pastDate = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString();
        const futureDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString(); // Future launch for AC-07

        db.prepare(`
            INSERT INTO plans (id, code, name, type, price, validity_days, data_mb, voice_min, sms, launch_date, status, version) VALUES
            ('plan-max-5g', 'PLAN-5G-MAX', 'Unlimited 5G Max Plan', 'postpaid', 60.0, 30, 50000, 2000, 2000, ?, 'ACTIVE', 1),
            ('plan-val-4g', 'PLAN-4G-VAL', 'Standard 4G Value Saver', 'postpaid', 35.0, 30, 20000, 1000, 1000, ?, 'ACTIVE', 1),
            ('plan-prep-10', 'PLAN-PRE-10G', 'Prepaid Explorer 10GB', 'prepaid', 25.0, 28, 10000, 500, 500, ?, 'ACTIVE', 1),
            ('plan-prep-20', 'PLAN-PRE-20G', 'Prepaid Super 20GB', 'prepaid', 40.0, 28, 20000, 1000, 1000, ?, 'ACTIVE', 1),
            ('plan-future-6g', 'PLAN-6G-FUT', 'Future 6G Quantum Blast', 'postpaid', 99.0, 30, 100000, 5000, 5000, ?, 'ACTIVE', 1)
        `).run(pastDate, pastDate, pastDate, pastDate, futureDate);

        // 6. Add-Ons
        db.prepare(`
            INSERT INTO add_ons (id, code, name, price, validity_days, data_mb, voice_min, sms, status) VALUES
            ('addon-data-5', 'ADDON-5GB', 'Data Booster 5GB', 10.0, 14, 5000, 0, 0, 'ACTIVE'),
            ('addon-data-10', 'ADDON-10GB', 'Data Mega Booster 10GB', 18.0, 28, 10000, 0, 0, 'ACTIVE'),
            ('addon-voice-300', 'ADDON-300V', 'Voice Booster 300 Mins', 8.0, 28, 0, 300, 0, 'ACTIVE'),
            ('addon-roam-7d', 'ADDON-ROAM-7', 'Global Roaming Pass 7 Days', 25.0, 7, 3000, 150, 50, 'ACTIVE')
        `).run();

        // 7. Subscriptions
        const cycleStart = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
        const cycleEnd = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

        db.prepare(`
            INSERT INTO subscriptions (id, connection_id, plan_id, start_date, end_date, status) VALUES
            ('sub-1', 'conn-1', 'plan-max-5g', ?, ?, 'ACTIVE'),
            ('sub-2', 'conn-2', 'plan-val-4g', ?, ?, 'ACTIVE'),
            ('sub-3', 'conn-3', 'plan-val-4g', ?, ?, 'ACTIVE'),
            ('sub-4', 'conn-4', 'plan-prep-10', ?, ?, 'ACTIVE')
        `).run(cycleStart, cycleEnd, cycleStart, cycleEnd, cycleStart, cycleEnd, cycleStart, cycleEnd);

        // 8. Usage Buckets
        // Conn 1 (John): 50,000 MB plan, 12,000 MB used (24%)
        // Conn 2 (Alice): 20,000 MB plan, 3,500 MB used
        // Conn 4 (Charlie): 10,000 MB plan
        db.prepare(`
            INSERT INTO usage_buckets (id, subscription_id, type, source, allowance, used, valid_till) VALUES
            ('ub-1-data', 'sub-1', 'data', 'plan', 50000, 12000, ?),
            ('ub-1-voice', 'sub-1', 'voice', 'plan', 2000, 320, ?),
            ('ub-1-sms', 'sub-1', 'sms', 'plan', 2000, 45, ?),
            ('ub-2-data', 'sub-2', 'data', 'plan', 20000, 3500, ?),
            ('ub-2-voice', 'sub-2', 'voice', 'plan', 1000, 180, ?),
            ('ub-4-data', 'sub-4', 'data', 'plan', 10000, 1500, ?)
        `).run(cycleEnd, cycleEnd, cycleEnd, cycleEnd, cycleEnd, cycleEnd);

        // 9. Bills
        // Bob Smith has a bill 35 days overdue! (AC-05)
        const due35DaysAgo = new Date(Date.now() - 35 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
        const due10DaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
        const nextDueDate = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

        db.prepare(`
            INSERT INTO bills (id, account_id, cycle_start, cycle_end, amount, due_date, overdue_days, status) VALUES
            ('bill-john-past-1', 'acc-1', '2025-01-01', '2025-01-31', 60.0, '2025-02-15', 0, 'PAID'),
            ('bill-john-current', 'acc-1', '2025-02-01', '2025-02-28', 60.0, ?, 0, 'ISSUED'),
            ('bill-bob-overdue', 'acc-2', '2024-12-01', '2024-12-31', 120.0, ?, 35, 'OVERDUE')
        `).run(nextDueDate, due35DaysAgo);

        // 10. Usage Records for Itemised Billing
        db.prepare(`
            INSERT INTO usage_records (id, connection_id, type, quantity, started_at, source_ref) VALUES
            ('rec-1', 'conn-1', 'data', 450.5, datetime('now', '-2 days'), 'CELL-NYC-04'),
            ('rec-2', 'conn-1', 'voice', 12.0, datetime('now', '-1 day'), 'VOIP-GW-01'),
            ('rec-3', 'conn-1', 'data', 1200.0, datetime('now', '-6 hours'), 'CELL-NYC-09'),
            ('rec-4', 'conn-2', 'data', 500.0, datetime('now', '-1 day'), 'CELL-BOS-02')
        `).run();

        // 11. Tickets
        db.prepare(`
            INSERT INTO tickets (id, ticket_number, customer_id, connection_id, category, description, priority, status, sla_hours, sla_due_at) VALUES
            ('tkt-1', 'TKT-108420', 'cust-1', 'conn-1', 'billing', 'Inquiry regarding roaming discount applied on last bill statement', 'MEDIUM', 'Open', 24, datetime('now', '+18 hours')),
            ('tkt-2', 'TKT-108421', 'cust-2', 'conn-3', 'network', 'Intermittent call drop reported near downtown core', 'HIGH', 'In Progress', 12, datetime('now', '+4 hours'))
        `).run();

        // 12. System Configuration
        db.prepare(`
            INSERT INTO system_config (key, value, description) VALUES
            ('GOODWILL_APPROVAL_THRESHOLD', '50.0', 'Maximum goodwill credit an agent can approve independently without supervisor sign-off'),
            ('ROAMING_MIN_PREPAID_BALANCE', '50.0', 'Minimum required prepaid account balance for roaming activation'),
            ('SIM_SWAP_COOLING_HOURS', '24', 'Fraud protection window blocking high risk transactions following SIM replacement')
        `).run();
    });

    console.log('Seed data successfully loaded!');
}

// Run directly if invoked from CLI
if (process.argv[1].endsWith('seed.js')) {
    seedDatabase();
}
