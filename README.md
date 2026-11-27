# UC-14 Telecom Customer Self-Care & Plan Management Portal

A full-stack, enterprise-grade telecommunications customer self-care platform implementing all 15 modules, 4 core applications, and 8 acceptance criteria from the **UC-14 Implementation Guide**.

Built with a **Modular Monolith** architecture in Node.js, Express, SQLite (`node:sqlite`), PDFKit, and a modern accessible (WCAG 2.1 AA) mobile-first frontend with multi-language localization (English, Hindi, Tamil).

---

## 🌟 Executive Summary & Features

| Capability | Module & Standard | Highlights |
| :--- | :--- | :--- |
| **Subscriber Self-Care** | Module 1–4, 7 | Mobile OTP login with **15-minute lockout on 4th attempt (AC-01)**, live usage progress bars with **graceful degradation banner**, PDF tax invoice generation with itemized billing records. |
| **Plan Commerce & Boosters** | Module 5, 6 | Dynamic eligibility rule engine, immediate upgrade with **pro-rata charges (BR-01)**, scheduled **downgrades for next cycle date (AC-03)**, **35-day overdue bill blocker (AC-05)**, separate add-on bucket bars (FR-07), and **automatic refund on failure (AC-04)**. |
| **Family Usage Caps** | Module 8 | Account owners configure monthly member limits. Reaching **100% cap restricts high-speed data and sends dual SMS alerts (AC-06)**. |
| **Fraud & Service Requests** | Module 10 | **SIM swap protection (BR-03)** requiring alternate-contact OTP + 24-hr high-risk lock; **international roaming qualification (BR-04)**; DND preference synchronization. |
| **Agent Console 360** | Module 12 | Search by phone/name/ticket; **PII masking with audited unmasking**; **Goodwill credits > $50 routed to supervisor approval queue (AC-08)** with strict **anti-self-approval** protection. |
| **Product Admin Console** | Module 13 | Plan & add-on authoring with versioning; **future-dated launch scheduler (AC-07)**; visual eligibility rule builder with live customer test preview. |
| **Mock Integration & Test Panel** | Module 15 | Live test control panel to toggle provisioning modes (SUCCESS/FAILURE/TIMEOUT), simulate mediation delay, and inspect carrier SMS inbox. |

---

## 🧪 Acceptance Criteria Scorecard (100% Passed)

| Test ID | Description | Result |
| :---: | :--- | :---: |
| **Unit** | Eligibility Rule Evaluator (Customer Type, Tenure, Overdue) | ✅ **PASSED** |
| **Unit** | Pro-Rata Downgrade / Upgrade Financial Formula | ✅ **PASSED** |
| **Unit** | SLA Countdown & Breach Escalation Monitor | ✅ **PASSED** |
| **Integration** | Order Flow State Machine & Idempotency Key Deduplication | ✅ **PASSED** |
| **AC-01** | 3 wrong OTPs then 4th returns locked for 15 min (`HTTP 423`) | ✅ **PASSED** |
| **AC-02** | 8 of 10 GB used triggers exactly one 80% alert (unique constraint) | ✅ **PASSED** |
| **AC-03** | Postpaid downgrade confirmation shows next cycle start date | ✅ **PASSED** |
| **AC-04** | Provisioning failure on prepaid add-on gives refund plus notification | ✅ **PASSED** |
| **AC-05** | 35-day overdue bill blocks add-on and shows pay-bill prompt | ✅ **PASSED** |
| **AC-06** | 5 GB cap reached restricts data and notifies both users | ✅ **PASSED** |
| **AC-07** | Future-dated plan appears only after launch date | ✅ **PASSED** |
| **AC-08** | Goodwill credit above threshold is Pending Approval | ✅ **PASSED** |

---

## 🚀 Quickstart & Setup

### Prerequisites
- Node.js (v18+ or v24+)
- npm

### 1. Install Dependencies
```bash
npm install
```

### 2. Seed Database
```bash
npm run seed
```

### 3. Run Automated Tests
```bash
npm test
```

### 4. Start the Application
```bash
npm start
```
Open **`http://localhost:3000`** in your browser.

---

## 📱 Application Consoles & Presets

The platform includes a top-level switcher between all 4 applications:

1. **Customer Portal (`📱 Customer Portal`)**:
   - `9876543210`: John Doe (Primary Account Owner, Postpaid 5G Max Plan)
   - `9876543211`: Alice Doe (Family Member Line under John, 5 GB cap)
   - `9876543212`: Bob Smith (35-day overdue bill for testing AC-05)
   - `9800000004`: Charlie Brown (Prepaid line for testing AC-04)
2. **Agent Console (`🎧 Agent Console`)**:
   - Agent: `agent@telecom.com` / `Agent123!`
   - Supervisor: `supervisor@telecom.com` / `Super123!`
3. **Product Admin Console (`⚙️ Product Admin`)**:
   - Product Manager: `pm@telecom.com` / `Prod123!`
   - Administrator: `admin@telecom.com` / `Admin123!`
4. **Mock Test-Control Panel (`🧪 Mock & Test Panel`)**:
   - Failure mode toggles, live mediation delay switch, and inspectable SMS test inbox.

---

## 📚 Documentation Deliverables

- [OpenAPI 3.0 Specification](file:///Users/nithya/Desktop/Virtusa/docs/openapi.yaml)
- [Solution Architecture Document](file:///Users/nithya/Desktop/Virtusa/docs/ARCHITECTURE.md)
- [Data Model & Schema Document](file:///Users/nithya/Desktop/Virtusa/docs/DATA_MODEL.md)
- [Step-by-Step Demo Script](file:///Users/nithya/Desktop/Virtusa/docs/DEMO_SCRIPT.md)
- [Subscriber User Guide](file:///Users/nithya/Desktop/Virtusa/docs/USER_GUIDE_SUBSCRIBER.md)
- [Agent & Supervisor User Guide](file:///Users/nithya/Desktop/Virtusa/docs/USER_GUIDE_AGENT.md)
- [Product Manager & Admin Guide](file:///Users/nithya/Desktop/Virtusa/docs/USER_GUIDE_ADMIN.md)
