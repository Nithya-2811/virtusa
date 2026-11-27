# Data Model & Schema Specification: UC-14 Telecom Portal

## 1. Relational Entity-Relationship Diagram

```mermaid
erDiagram
    CUSTOMERS ||--o{ ACCOUNTS : owns
    ACCOUNTS ||--|{ CONNECTIONS : contains
    CONNECTIONS ||--o{ SUBSCRIPTIONS : has
    SUBSCRIPTIONS ||--|{ USAGE_BUCKETS : tracks
    CONNECTIONS ||--o{ USAGE_RECORDS : generates
    ACCOUNTS ||--o{ BILLS : billed_under
    ACCOUNTS ||--o{ PAYMENTS : settles
    CONNECTIONS ||--o{ ORDERS : places
    ORDERS ||--o{ PROVISIONING_REQUESTS : triggers
    CONNECTIONS ||--o{ USAGE_CAPS : limited_by
    USAGE_BUCKETS ||--o{ ALERTS : triggers
    CONNECTIONS ||--o{ GOODWILL_CREDITS : credited_with
    CUSTOMERS ||--o{ TICKETS : opens
    TICKETS ||--o{ TICKET_COMMENTS : contains
```

---

## 2. Entity Dictionary & Key Fields

### `customers`
Stores individual and corporate telecom subscribers.
- `id` (TEXT, PK): Unique customer identifier (`cust-1`).
- `name` (TEXT): Full legal name.
- `email` (TEXT): Customer email address (PII masked in agent views).
- `type` (TEXT): `individual` or `business`.
- `status` (TEXT): `ACTIVE`, `SUSPENDED`.

### `accounts`
Financial and billing accounts.
- `id` (TEXT, PK): Account identifier (`acc-1`).
- `customer_id` (TEXT, FK -> customers.id): Customer owning this billing entity.
- `account_type` (TEXT): `prepaid` or `postpaid`.
- `balance` (REAL): Current ledger balance (for prepaid balances).
- `status` (TEXT): `ACTIVE`, `OVERDUE`.

### `connections`
Cellular subscriber SIM lines.
- `id` (TEXT, PK): Connection identifier (`conn-1`).
- `account_id` (TEXT, FK -> accounts.id): Parent billing account.
- `msisdn` (TEXT, UNIQUE): 10-digit mobile number.
- `role` (TEXT): `owner` (account administrator) or `member` (family member line).
- `sim_status` (TEXT): `ACTIVE`, `SUSPENDED`, `REPLACED`.
- `activated_on` (TEXT): Activation date (used to calculate customer tenure months).
- `alt_contact` (TEXT): Registered alternate contact number for SIM-swap verification (BR-03).
- `data_restricted` (INTEGER): `1` if restricted due to family usage cap (AC-06), else `0`.
- `last_sim_swap_at` (TEXT): Timestamp of most recent SIM replacement for 24h fraud locking.

### `plans`
Base mobile plans.
- `id` (TEXT, PK): Plan identifier (`plan-max-5g`).
- `code` (TEXT, UNIQUE): Plan code (`PLAN-5G-MAX`).
- `name` (TEXT): Public display name.
- `type` (TEXT): `prepaid` or `postpaid`.
- `price` (REAL): Base monthly fee.
- `validity_days` (INTEGER): Billing cycle duration in days.
- `data_mb`, `voice_min`, `sms` (INTEGER): Bundled allowances.
- `launch_date` (TEXT): Scheduled launch date (AC-07: hidden from catalog until this date).
- `status` (TEXT): `DRAFT`, `SCHEDULED`, `ACTIVE`, `EXPIRED`.
- `version` (INTEGER): Incremented on edit so existing subscribers stay on their version.

### `add_ons`
Booster packages.
- `id` (TEXT, PK): Add-on identifier (`addon-data-5`).
- `price` (REAL): Purchase price.
- `validity_days` (INTEGER): Booster validity period.
- `data_mb`, `voice_min`, `sms`: Incremental allowances.

### `eligibility_rules`
Data-driven business rules for plan changes.
- `id` (TEXT, PK): Rule identifier.
- `target_type` (TEXT): `plan` or `addon`.
- `target_id` (TEXT): Target plan or add-on ID.
- `rule_type` (TEXT): `customer_type`, `current_plan`, `tenure_months`, `account_type`, `overdue_days`, `balance_threshold`.
- `operator` (TEXT): `EQUALS`, `NOT_EQUALS`, `GREATER_THAN_EQUAL`, `LESS_THAN_EQUAL`, `IN`, `NOT_IN`.
- `value` (TEXT): Rule threshold criteria value.

### `subscriptions`
Active and scheduled plan assignments.
- `id` (TEXT, PK): Subscription identifier.
- `connection_id` (TEXT, FK): Target subscriber connection.
- `plan_id` (TEXT, FK): Active plan.
- `pending_plan_id` (TEXT): Stored downgraded plan (BR-01, AC-03).
- `effective_from` (TEXT): Date when pending downgrade takes effect (next cycle start date).
- `status` (TEXT): `ACTIVE`, `SUPERSEDED`, `CANCELLED`.

### `usage_buckets`
Subdivided consumption allowances (FR-07).
- `id` (TEXT, PK): Bucket identifier.
- `subscription_id` (TEXT, FK): Parent subscription.
- `type` (TEXT): `data`, `voice`, `sms`.
- `source` (TEXT): `plan` (base allowance) or `addon` (add-on booster).
- `allowance` (REAL): Total quota in units.
- `used` (REAL): Consumed quota in units.
- `valid_till` (TEXT): Expiry timestamp.

### `orders`
Transactional order management state machine.
- `id` (TEXT, PK): Order ID (`ord-12345`).
- `connection_id` (TEXT, FK): Purchasing connection.
- `order_type` (TEXT): `plan_change` or `addon`.
- `target_id` (TEXT): Plan or Add-on ID.
- `amount` (REAL): Charged amount.
- `idempotency_key` (TEXT, UNIQUE): Dedup key preventing double billing.
- `status` (TEXT): `CREATED` -> `PAYMENT_DONE` -> `PENDING` -> `ACTIVE` | `FAILED` -> `REFUNDED`.
- `refund_amount` (REAL): Processed refund (AC-04).

### `usage_caps`
Family member monthly limits (FR-08, AC-06).
- `id` (TEXT, PK): Cap record ID.
- `owner_connection_id` (TEXT, FK): Authorizing account owner.
- `member_connection_id` (TEXT, FK): Constrained member line.
- `data_cap_mb` (INTEGER): Monthly ceiling in MB.

### `alerts`
Guaranteed threshold notifications (FR-09, AC-02).
- `id` (TEXT, PK): Unique composite ID.
- `connection_id` (TEXT, FK): Subscriber connection.
- `bucket_id` (TEXT, FK): Monitored usage bucket.
- `threshold` (INTEGER): `80` or `100`.
- `cycle` (TEXT): Billing cycle identifier.
- **Unique Constraint**: `UNIQUE(bucket_id, threshold, cycle)` guarantees exactly-once dispatch per threshold per cycle.

### `goodwill_credits`
Courtesy credits and supervisor approval workflow (FR-11, AC-08).
- `id` (TEXT, PK): Credit request identifier.
- `connection_id` (TEXT, FK): Credited connection.
- `amount` (REAL): Dollar amount.
- `status` (TEXT): `Approved` (if <= $50) or `PendingApproval` (if > $50).
- `agent_id` (TEXT, FK): Requesting agent.
- `approver_id` (TEXT, FK): Approving supervisor (cannot equal agent_id).

### `audit_logs`
Immutable compliance trail (Module 14).
- `id` (TEXT, PK): Audit event ID.
- `actor_id` (TEXT): User or staff ID.
- `role` (TEXT): RBAC role at action time.
- `action` (TEXT): Verb (e.g. `UNMASK_CUSTOMER_PII`, `PLAN_DOWNGRADE`).
- `entity` (TEXT): Domain entity.
- `before_val` / `after_val` (TEXT): JSON diff snapshot.
- `on_behalf_of` (TEXT): Customer ID when agent acts on subscriber's behalf.
- `timestamp` (TEXT): ISO timestamp.

---

## 3. High-Scale Indexes
1. `idx_connections_msisdn`: High-speed lookup by phone number during OTP login & agent search.
2. `idx_usage_records_conn_start`: Fast range scan for 6-month historical usage aggregation.
3. `idx_tickets_number`: Instant resolution of support tickets by ticket number.
4. `idx_subscriptions_conn`: Fast join of active subscriptions to connections.
