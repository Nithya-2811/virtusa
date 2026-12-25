# UC-14 | Telecom customer self-care and plan management

Based on the six-page project brief in document.pdf. The stack, API routes, internal states, and build sequence below are implementation recommendations. The FR, BR, and AC references identify requirements from the brief.

## Architecture

Use one mobile-first React + TypeScript application with separate navigation for customers, agents, and product administration. Place system administration behind its own permissions. Use Node.js + TypeScript with NestJS for a REST API and a background worker, sharing business logic. Start with one codebase divided into modules. Use PostgreSQL for persistent records.

    React → Node.js API → PostgreSQL
                  ↓         ↓
             mock adapters  pending jobs → Node.js worker → mock adapters

The API checks the user's permission on each account, line, bill, attachment, and action. React displays the results. The worker processes usage events, scheduled changes, notifications, retries, and refunds. Start with a database-backed job table. Consider Redis for shared caching and rate limits as load increases. Keep files in private storage with metadata in PostgreSQL.

Build five replaceable adapters. Mock billing supplies balances, bills, payment posting, and prorated quotes. Mock provisioning activates or restricts services. Mock usage mediation supplies data, voice, and SMS events. Simulated payments return transaction results. Simulated SMS delivers OTPs and alerts. Include test controls for delays, failures, and duplicate events. Real network integration, a billing engine, device sales, and retail systems are outside scope.

## Customer journey

### 1. Sign in and select a connection (FR-01)

1. Enter a mobile number. Create an OTP challenge, send through simulated SMS, and expire it after five minutes.
2. Count wrong attempts on the server. After three failures, block the fourth attempt and enforce a 15-minute lock. Resending must not bypass the lock. Consume the OTP on success.
3. Start a session and return authorized connections. A family or business account can have several mobile numbers. Switching lines reloads all line-specific data. Never rely on the selected number in the browser as proof of access.

### 2. Dashboard, history, and family controls (FR-02, FR-07–09)

Show current plan, balance, validity, and data, voice, and SMS progress. Display each add-on separately. Let users filter six months of usage by period and type. Show the last update time.

For each new usage event, deduplicate by source event ID, update the appropriate allowance and monthly totals, then check thresholds. Record each alert once per bucket, allowance period, and threshold. For example, reaching 8 GB on a 10 GB plan sends one 80% alert. Repeated refreshes send nothing. Reaching 10 GB sends the 100% alert.

An account owner can set a monthly data cap for a family line. At the cap, request simulated data restriction and notify both people. Track restriction status independently of the plan allowance. Define the reset date and how to remove restrictions when the cap changes.

### 3. Recharge or pay a bill (FR-13)

| Prepaid | Postpaid |
| --- | --- |
| Select line and recharge amount, then confirm. | Open outstanding bills, review itemized usage, and select a bill to pay. |
| Create a pending payment and call the simulated gateway. | Create a pending payment linked to that bill and call the simulated gateway. |
| After success, post the recharge once to mock billing and refresh balance and validity. | After success, post payment once to mock billing and refresh outstanding dues. |
| Show the transaction reference and status. | Show the receipt and allow authorized PDF downloads for the last 12 months. |

On payment failure, leave balance and dues unchanged. If payment succeeds but billing confirmation is delayed, show pending reconciliation and retry posting with the original reference. Do not collect payment again.

### 4. Choose and activate a plan or add-on (FR-03–07, BR-01–02)

1. Browse published offers. Filter by prepaid/postpaid, validity, data, and price. Compare allowances and cost.
2. Check customer type, current plan, tenure, and offer rules. For add-ons, block customers with a bill more than 30 days overdue and show a payment link. Exactly 30 days does not trigger this rule.
3. Show price, charges, and effective date before confirmation. Recheck eligibility and price on the server at confirmation. Ask for renewed confirmation if the quote changed.

| Action | Effective date and result |
| --- | --- |
| Prepaid plan change | Request activation immediately after successful purchase. |
| Postpaid upgrade | Request activation immediately using the prorated charge from mock billing. |
| Postpaid downgrade | Show the next billing cycle start date and schedule activation for that date. Keep the current plan until then. |
| Add-on | Keep the base plan and create a separate allowance after successful activation. |

BR-01 is more specific than the general scope on page 1. Confirm the immediate postpaid upgrade exception with the product owner.

4. Persist the order and a durable job together. Send the due provisioning request with a unique operation key. Display Pending, Active, or Failed. A scheduled change can display Pending with its effective date.
5. On confirmed success, update the subscription and allowances once, then notify the customer. On a timeout, check status and retry safely using the same key. An unknown outcome must be reconciled before refunding.
6. On confirmed failure, keep the old plan, automatically refund any collected prepaid purchase once, and notify the customer. Track refund progress separately and retry unresolved refunds. Agree how to reverse postpaid charges with billing.

### 5. Service requests and complaints (FR-10, BR-03–04)

| Request | Action |
| --- | --- |
| SIM replacement | Require a fresh OTP sent to the alternate contact before processing. |
| Number portability | Provide instructions and track information requests. |
| International roaming | Allow postpaid tenure of at least three months or prepaid balance above the configured threshold. |
| Do-Not-Disturb | Save preferences and track the simulated service update. |
| Complaint | Capture category, description, and attachments. Calculate the response or resolution deadline from the category SLA. |

Return a tracking ID and show status history. Suggested ticket lifecycle is Open → In progress → Resolved → Closed. Surface overdue tickets for escalation. Keep notes, actor, time, and changes in the interaction history.

## Staff workflows

- **Agent (FR-11–12)** — Locate and verify a customer, view permitted details across connections, payments, usage, tickets, and past interactions. Submit requests on behalf of the customer with the same business checks. Record the acting agent and customer.
- **Supervisor** — Review goodwill credits above the configured threshold. Approve or reject with a reason. Post approved credit once and refresh the balance. Treat approval as a permission until the staffing model is confirmed.
- **Product manager** — Draft plans and add-ons, enter price, validity, allowances, eligibility and launch time, preview, and schedule. The catalog includes the offer when its launch time arrives. Use versioned offers so edits preserve past purchases. No deployment is needed.
- **Administrator** — Manage users, roles, permissions, and settings. Audit sensitive changes and mask personal information.

## Suggested API and PostgreSQL boundaries

Routes are illustrative. Line-specific routes below use /connections/{id} as their prefix where appropriate.

| Module | Example routes | Main records |
| --- | --- | --- |
| Identity | POST /auth/otp, POST /auth/verify, GET /me/connections | users, roles, otp_challenges, customers, accounts, account_members, connections |
| Usage | GET /dashboard, GET /usage, PUT /cap | subscriptions, usage_buckets, usage_records, usage_caps, alerts |
| Catalog | GET /offers, POST /quotes, POST /admin/offers | plans, add_ons, offer_versions, eligibility_rules |
| Orders | POST /orders, GET /orders/{id} | orders, provisioning_requests, jobs |
| Billing | POST /recharges, GET /bills, GET /bills/{id}/pdf, POST /payments | recharges, bills, payments, refunds |
| Support | POST /requests, POST /tickets, GET /tickets/{id} | service_requests, tickets, attachments, sla_policies, interactions |
| Staff | GET /agent/customers/{id}, POST /credits, POST /credits/{id}/decision | goodwill_credits, approvals, audit_logs |

Index usage by connection and event time, bills by connection and billing period, and pending jobs by status and due time. Use fixed-precision money values and unique external references for payment, provisioning, and refund operations.

## Build and verification sequence

1. **Foundation** — Set up migrations, simulated services, roles, OTP, and sample prepaid, postpaid, and family accounts. Verify lockout (AC-01) and access isolation.
2. **Dashboard** — Implement line switching, usage ingestion, history, alerts, caps, and cached fallback. Verify one alert at 8 of 10 GB (AC-02) and restriction plus two notifications at a 5 GB family cap (AC-06).
3. **Billing** — Add recharge, bill PDFs, payment history, and reconciliation. Test failed payments, repeated callbacks, and the 12-month download window.
4. **Catalog and activation** — Add product configuration, launch dates, comparison, quotes, provisioning, and refunds. Test next-cycle downgrade (AC-03), failed prepaid add-on refund (AC-04), 35-day overdue block (AC-05), and automatic launch (AC-07).
5. **Support and staff** — Build service requests, tickets, agent history, approvals, and administration. Test alternate OTP, roaming boundaries, SLA escalation, and above-threshold credit approval (AC-08).
6. **Release** — Deliver the three interfaces, mock adapters, automated tests, API documentation, setup instructions, and operational notes. Test mobile layouts, at least three languages, WCAG 2.1 AA, SIM-swap controls, data masking, and retention requirements.

Load-test against five million registered users and 100,000 concurrent sessions at billing peak. Model actual request rates and usage volume separately. Measure dashboard load under two seconds and usage freshness within 15 minutes. Simulate delayed feeds and show cached data with a timestamp. Validate failover and recovery against the 99.95% availability target. Track OTP delivery, provisioning failures, and self-service completion.

Measure business outcomes against a baseline of routine calls. Targets are 50% fewer routine calls, at least 85% self-service completion, and plan launch in under one day.

## Decisions still needed

Confirm the postpaid upgrade exception, upgrade classification, remaining prepaid allowance handling, roaming balance and credit approval thresholds, category SLA deadlines, supported languages, billing timezone, cap reset policy, staff authentication, and applicable data retention and SIM-swap rules. Keep test values clearly labeled as mock settings.
