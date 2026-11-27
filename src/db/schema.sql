-- Database Schema for UC-14 Telecom Customer Self-Care & Plan Management Portal
-- Supports SQLite and PostgreSQL syntax conventions

CREATE TABLE IF NOT EXISTS customers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('individual', 'business')),
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    customer_id TEXT NOT NULL,
    owner_customer_id TEXT NOT NULL,
    account_type TEXT NOT NULL CHECK(account_type IN ('prepaid', 'postpaid')),
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    balance REAL NOT NULL DEFAULT 0.0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(customer_id) REFERENCES customers(id)
);

CREATE TABLE IF NOT EXISTS connections (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    msisdn TEXT UNIQUE NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('owner', 'member')),
    sim_status TEXT NOT NULL DEFAULT 'ACTIVE',
    activated_on TEXT NOT NULL,
    alt_contact TEXT,
    data_restricted INTEGER NOT NULL DEFAULT 0,
    last_sim_swap_at TEXT,
    last_alt_contact_change_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(account_id) REFERENCES accounts(id)
);

CREATE TABLE IF NOT EXISTS plans (
    id TEXT PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('prepaid', 'postpaid')),
    price REAL NOT NULL,
    validity_days INTEGER NOT NULL,
    data_mb INTEGER NOT NULL,
    voice_min INTEGER NOT NULL,
    sms INTEGER NOT NULL,
    launch_date TEXT NOT NULL,
    expiry_date TEXT,
    status TEXT NOT NULL CHECK(status IN ('DRAFT', 'SCHEDULED', 'ACTIVE', 'EXPIRED')),
    version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS add_ons (
    id TEXT PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    price REAL NOT NULL,
    validity_days INTEGER NOT NULL,
    data_mb INTEGER NOT NULL DEFAULT 0,
    voice_min INTEGER NOT NULL DEFAULT 0,
    sms INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS eligibility_rules (
    id TEXT PRIMARY KEY,
    target_type TEXT NOT NULL CHECK(target_type IN ('plan', 'addon')),
    target_id TEXT NOT NULL,
    rule_type TEXT NOT NULL, -- 'customer_type', 'current_plan', 'tenure_months', 'account_type', 'overdue_days', 'balance_threshold'
    operator TEXT NOT NULL,  -- 'EQUALS', 'NOT_EQUALS', 'GREATER_THAN', 'LESS_THAN', 'IN', 'NOT_IN'
    value TEXT NOT NULL,     -- JSON string or scalar
    priority INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS subscriptions (
    id TEXT PRIMARY KEY,
    connection_id TEXT NOT NULL,
    plan_id TEXT NOT NULL,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    pending_plan_id TEXT,
    effective_from TEXT,
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(connection_id) REFERENCES connections(id),
    FOREIGN KEY(plan_id) REFERENCES plans(id)
);

CREATE TABLE IF NOT EXISTS usage_buckets (
    id TEXT PRIMARY KEY,
    subscription_id TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('data', 'voice', 'sms')),
    source TEXT NOT NULL CHECK(source IN ('plan', 'addon')),
    allowance REAL NOT NULL,
    used REAL NOT NULL DEFAULT 0.0,
    valid_till TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(subscription_id) REFERENCES subscriptions(id)
);

CREATE TABLE IF NOT EXISTS usage_records (
    id TEXT PRIMARY KEY,
    connection_id TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('data', 'voice', 'sms')),
    quantity REAL NOT NULL,
    started_at TEXT NOT NULL,
    source_ref TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(connection_id) REFERENCES connections(id)
);

CREATE TABLE IF NOT EXISTS recharges (
    id TEXT PRIMARY KEY,
    connection_id TEXT NOT NULL,
    amount REAL NOT NULL,
    payment_id TEXT,
    status TEXT NOT NULL DEFAULT 'COMPLETED',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(connection_id) REFERENCES connections(id)
);

CREATE TABLE IF NOT EXISTS bills (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    cycle_start TEXT NOT NULL,
    cycle_end TEXT NOT NULL,
    amount REAL NOT NULL,
    due_date TEXT NOT NULL,
    overdue_days INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL CHECK(status IN ('ISSUED', 'PAID', 'OVERDUE')),
    pdf_url TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(account_id) REFERENCES accounts(id)
);

CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    purpose TEXT NOT NULL, -- 'recharge', 'bill_payment', 'plan_change', 'addon'
    amount REAL NOT NULL,
    gateway_ref TEXT,
    status TEXT NOT NULL CHECK(status IN ('INITIATED', 'SUCCESS', 'FAILED', 'REFUNDED')),
    idempotency_key TEXT UNIQUE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(account_id) REFERENCES accounts(id)
);

CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    connection_id TEXT NOT NULL,
    order_type TEXT NOT NULL CHECK(order_type IN ('plan_change', 'addon')),
    target_id TEXT NOT NULL,
    amount REAL NOT NULL,
    idempotency_key TEXT UNIQUE,
    status TEXT NOT NULL CHECK(status IN ('CREATED', 'PAYMENT_DONE', 'PENDING', 'ACTIVE', 'FAILED', 'REFUNDED')),
    refund_status TEXT,
    refund_amount REAL,
    failure_reason TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(connection_id) REFERENCES connections(id)
);

CREATE TABLE IF NOT EXISTS provisioning_requests (
    id TEXT PRIMARY KEY,
    connection_id TEXT NOT NULL,
    order_id TEXT,
    action TEXT NOT NULL, -- 'ACTIVATE_PLAN', 'ACTIVATE_ADDON', 'RESTRICT_DATA', 'UNRESTRICT_DATA', 'SWAP_SIM'
    payload TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('Pending', 'Active', 'Failed')),
    attempts INTEGER NOT NULL DEFAULT 0,
    idempotency_key TEXT UNIQUE,
    error_message TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(connection_id) REFERENCES connections(id)
);

CREATE TABLE IF NOT EXISTS service_requests (
    id TEXT PRIMARY KEY,
    connection_id TEXT NOT NULL,
    type TEXT NOT NULL, -- 'sim_replacement', 'roaming_activation', 'dnd_preference', 'mnp_info'
    status TEXT NOT NULL CHECK(status IN ('SUBMITTED', 'PROCESSING', 'COMPLETED', 'REJECTED')),
    payload TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(connection_id) REFERENCES connections(id)
);

CREATE TABLE IF NOT EXISTS tickets (
    id TEXT PRIMARY KEY,
    ticket_number TEXT UNIQUE NOT NULL,
    customer_id TEXT NOT NULL,
    connection_id TEXT,
    category TEXT NOT NULL, -- 'network', 'billing', 'plan', 'sim', 'other'
    description TEXT NOT NULL,
    attachments TEXT, -- JSON array of file paths / urls
    priority TEXT NOT NULL CHECK(priority IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
    status TEXT NOT NULL CHECK(status IN ('Open', 'In Progress', 'Waiting on Customer', 'Resolved', 'Closed')),
    sla_hours INTEGER NOT NULL DEFAULT 24,
    sla_due_at TEXT NOT NULL,
    assigned_to TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(customer_id) REFERENCES customers(id)
);

CREATE TABLE IF NOT EXISTS ticket_comments (
    id TEXT PRIMARY KEY,
    ticket_id TEXT NOT NULL,
    author_id TEXT NOT NULL,
    author_role TEXT NOT NULL,
    comment TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(ticket_id) REFERENCES tickets(id)
);

CREATE TABLE IF NOT EXISTS usage_caps (
    id TEXT PRIMARY KEY,
    owner_connection_id TEXT NOT NULL,
    member_connection_id TEXT NOT NULL,
    data_cap_mb INTEGER NOT NULL,
    period TEXT NOT NULL DEFAULT 'MONTHLY',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(owner_connection_id) REFERENCES connections(id),
    FOREIGN KEY(member_connection_id) REFERENCES connections(id)
);

CREATE TABLE IF NOT EXISTS alerts (
    id TEXT PRIMARY KEY,
    connection_id TEXT NOT NULL,
    bucket_id TEXT NOT NULL,
    threshold INTEGER NOT NULL CHECK(threshold IN (80, 100)),
    channel TEXT NOT NULL DEFAULT 'SMS',
    cycle TEXT NOT NULL,
    sent_at TEXT NOT NULL DEFAULT (datetime('now')),
    CONSTRAINT uq_bucket_threshold_cycle UNIQUE (bucket_id, threshold, cycle),
    FOREIGN KEY(connection_id) REFERENCES connections(id)
);

CREATE TABLE IF NOT EXISTS goodwill_credits (
    id TEXT PRIMARY KEY,
    connection_id TEXT NOT NULL,
    amount REAL NOT NULL,
    reason TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('PendingApproval', 'Approved', 'Rejected')),
    agent_id TEXT NOT NULL,
    approver_id TEXT,
    decision_reason TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(connection_id) REFERENCES connections(id)
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    actor_id TEXT NOT NULL,
    role TEXT NOT NULL,
    action TEXT NOT NULL,
    entity TEXT NOT NULL,
    before_val TEXT,
    after_val TEXT,
    ip TEXT,
    on_behalf_of TEXT,
    timestamp TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS staff_users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('Agent', 'Supervisor', 'ProductManager', 'Admin')),
    mfa_secret TEXT,
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS dnd_preferences (
    connection_id TEXT PRIMARY KEY,
    categories TEXT NOT NULL, -- JSON array e.g. ["promotional", "banking"]
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(connection_id) REFERENCES connections(id)
);

CREATE TABLE IF NOT EXISTS system_config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    description TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Indexes for scale and fast search
CREATE INDEX IF NOT EXISTS idx_connections_msisdn ON connections(msisdn);
CREATE INDEX IF NOT EXISTS idx_connections_account ON connections(account_id);
CREATE INDEX IF NOT EXISTS idx_usage_records_conn_start ON usage_records(connection_id, started_at);
CREATE INDEX IF NOT EXISTS idx_tickets_number ON tickets(ticket_number);
CREATE INDEX IF NOT EXISTS idx_subscriptions_conn ON subscriptions(connection_id);
