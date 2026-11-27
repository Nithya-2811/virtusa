# Solution Architecture Document: UC-14 Telecom Self-Care & Plan Management

## 1. Architecture Overview

The UC-14 platform is architected as a **modular monolith** with an **Anti-Corruption Layer (ACL)** isolating carrier integration adapters. Each domain module maintains encapsulation over its data models and logic while communicating through clear internal interfaces. This allows independent refactoring, rapid deployment, and a straightforward migration path to microservices if desired at hyper-scale.

```mermaid
graph TD
    subgraph Clients ["Client Layer (Responsive Web / PWA)"]
        CP["Customer Portal (Mobile-First, i18n)"]
        AC["Agent Console (Customer 360, Unmask)"]
        PAC["Product Admin Console (Rule Builder)"]
        TCP["Test Control Panel & Live SMS Inbox"]
    end

    subgraph Gateway ["API Gateway & BFF Layer"]
        GW["Express Gateway / Rate Limiter / JWT Validator / Request Tracing"]
    end

    subgraph Modules ["Application Modules (Domain Core)"]
        AUTH["Auth & Session (OTP, 15m Lockout)"]
        ACC["Account & Connections (Owner/Member)"]
        DASH["Dashboard & Usage Cache"]
        CAT["Catalog & Eligibility Rule Engine"]
        ORD["Order & Provisioning State Machine"]
        PAY["Recharge & Billing (12mo Archive, PDFKit)"]
        ALT["Alerts Engine (Unique Threshold Guard)"]
        CAP["Family Usage Caps (100% Restrictor)"]
        REQ["Service Requests (SIM Swap BR-03, Roaming)"]
        TKT["Complaint & Ticketing (SLA Countdown)"]
        AGT["Agent Services (Goodwill AC-08, 360)"]
        ADM["Product Administration & Versioning"]
        AUD["Append-Only AuditLog"]
    end

    subgraph Adapters ["Integration Adapters (Anti-Corruption Layer)"]
        B_AD["Billing Adapter"]
        P_AD["Provisioning Adapter"]
        M_AD["Mediation Adapter"]
        PG_AD["Payment Gateway Adapter"]
        SMS_AD["SMS Gateway Adapter"]
    end

    subgraph Mocks ["Mock Services Layer & Test Control"]
        B_MK["Billing Mock"]
        P_MK["Provisioning Mock (Success/Fail/Timeout)"]
        M_MK["Mediation Mock (Delayed Feed Toggle)"]
        PG_MK["Payment Mock (HMAC Signatures)"]
        SMS_MK["SMS Mock & Live Test Inbox"]
    end

    CP --> GW
    AC --> GW
    PAC --> GW
    TCP --> GW

    GW --> AUTH & ACC & DASH & CAT & ORD & PAY & ALT & CAP & REQ & TKT & AGT & ADM & AUD

    ORD --> P_AD & B_AD & SMS_AD
    PAY --> PG_AD & B_AD
    ALT --> SMS_AD
    CAP --> P_AD & SMS_AD
    REQ --> P_AD & SMS_AD

    B_AD --> B_MK
    P_AD --> P_MK
    M_AD --> M_MK
    PG_AD --> PG_MK
    SMS_AD --> SMS_MK
```

---

## 2. Key Transactional & Operational Flows

### 2.1 Read Path (Dashboard Performance & Degradation)
1. Client issues `GET /connections/{id}/dashboard`.
2. Gateway verifies JWT and validates connection ownership (or staff role).
3. Dashboard checks in-memory / Redis cache.
4. On miss, aggregates plan, buckets, and billing status.
5. **Graceful Degradation Check**: The mediation adapter checks whether the telemetry feed timestamp is older than 15 minutes. If delayed, cached usage is served with a visible warning banner: `Usage as of [timestamp]` (NFR requirement). Response time stays under 50ms.

### 2.2 Write Path (Plan Change & Add-on Provisioning)
```mermaid
stateDiagram-v2
    [*] --> CREATED : Order Request + Idempotency Key
    CREATED --> PAYMENT_DONE : Balance Deducted / Card Charged
    PAYMENT_DONE --> PENDING : ProvisioningRequest Dispatched
    PENDING --> ACTIVE : Network Success
    PENDING --> FAILED : Network Error / Timeout after Retries
    FAILED --> REFUNDED : Automatic Refund + SMS Alert (AC-04)
    ACTIVE --> [*]
    REFUNDED --> [*]
```
1. **Idempotency Guard**: Order request carries `idempotency_key`. Duplicate requests return the original order immediately without duplicate charges or provisioning attempts.
2. **BR-02 Check**: Checks if account has bills overdue by > 30 days. If so, blocks order and displays `Pay Your Bill` prompt (AC-05).
3. **BR-01 Postpaid Downgrade**: If `new_price < old_price`, the new plan is stored as `pending_plan_id` with `effective_from` set to the next billing cycle start date (AC-03).
4. **Provisioning Execution**: Provisioning adapter calls network mock with 5s timeout and up to 3 retries with exponential backoff.
5. **Failure & Automatic Refund (FR-06, AC-04)**: If provisioning fails, the state transitions from `PENDING -> FAILED -> REFUNDED`. Prepaid balance is restored, order is marked `REFUNDED`, and an automatic SMS notification is dispatched.

### 2.3 Usage Path & Exactly-Once Threshold Alerts (AC-02)
1. Usage mediation emits usage CDR events.
2. Worker consumes event, increments bucket used quantity.
3. Computes `percent = used / allowance`.
4. If `percent >= 80` or `percent >= 100`, attempts insert into `alerts` table.
5. **Database Unique Constraint**: `UNIQUE(bucket_id, threshold, cycle)` ensures that duplicate telemetry updates cannot trigger duplicate alerts (AC-02).
6. When a new billing cycle starts, the cycle identifier shifts, allowing fresh alerts for the new billing period.

### 2.4 Family Data Cap Restrictor (AC-06)
1. Account owner assigns monthly data cap (e.g. 5,000 MB) to member line via `PUT /connections/{memberId}/cap`.
2. When member data usage reaches 100%:
   - Connection `data_restricted` is set to `true`.
   - Provisioning mock is commanded to restrict high-speed data.
   - **Dual Notifications**: Dispatches SMS alerts to **both** the member line and the primary account owner line (AC-06).

---

## 3. Security, RBAC & Fraud Mitigations

| Capability | Implementation |
| :--- | :--- |
| **Subscriber Auth (AC-01)** | 6-digit OTP hashed via SHA-256 with 5m TTL. After 3 wrong attempts, sets lock key. 4th attempt returns HTTP 423 Locked for 15 minutes. |
| **Staff Auth** | Separate authentication flow (`/auth/staff/login`) for Agents, Supervisors, Product Managers, and Admins. Subscribers cannot access staff routes. |
| **SIM Swap Fraud (BR-03)** | Requires fresh OTP sent exclusively to registered alternate contact (`alt_contact`). Enforces 24-hour security cooling period and notifies old SIM device. |
| **PII Protection** | Masked by default (`98XXXXX210`, `j***e@email.com`). Unmask action requires staff role and is recorded in append-only AuditLog. |
| **Goodwill Anti-Self-Approval** | Goodwill credits > $50 require supervisor approval (AC-08). Agents and supervisors are strictly barred from approving their own requests. |

---

## 4. Accessibility & Localization (WCAG 2.1 AA)

- **Contrast**: Text contrast ratio exceeds 7:1 against light backgrounds.
- **Keyboard Navigation**: Full focus-visible rings on all interactive elements.
- **Non-Color Indicators**: Color-coded progress bars are paired with textual percentage and quantity readouts.
- **Localization (i18n)**: Instant switching between English, हिन्दी (Hindi), and தமிழ் (Tamil).
