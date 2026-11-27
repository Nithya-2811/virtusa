# Agent & Supervisor User Guide: Customer 360 Console

This manual details operational procedures for **Customer Care Agents** and **Supervisors** using the UC-14 Agent Console.

---

## 1. Authentication & Security

- Agents and Supervisors authenticate via the dedicated staff portal (`/auth/staff/login`) using corporate credentials and multi-factor authentication.
- **Default Presets**:
  - Agent: `agent@telecom.com` / `Agent123!`
  - Supervisor: `supervisor@telecom.com` / `Super123!`

---

## 2. Customer 360 Search & Overview

1. Enter the subscriber's 10-digit **MSISDN**, **Full Name**, or **Support Ticket Number** in the search bar.
2. The search returns a consolidated customer profile:
   - Account status, billing type (prepaid/postpaid), and ledger balance.
   - Active base plans, scheduled downgrades, and remaining add-on buckets.
   - Historical billing statements and payment transaction receipts.
   - Open support tickets with SLA countdowns.
   - Complete interaction timeline generated from the immutable `AuditLog`.

### PII Masking & Audited Unmasking
- In compliance with telecom privacy mandates, phone numbers and email addresses are masked by default (`98XXXXX210`, `j***e@example.com`).
- To view raw PII for caller verification, click the **"👁️ Unmask (Audited)"** button.
- Every unmask event is recorded in the append-only `AuditLog` with staff ID, IP address, and timestamp.

---

## 3. Goodwill Courtesy Credits (FR-11, AC-08)

Agents can grant courtesy credits to resolve customer disputes or service disruptions:

1. In the customer profile, locate the **"Issue Goodwill Credit (AC-08)"** card.
2. Enter the **Credit Amount ($)** and a descriptive business **Reason**.
3. **Threshold Workflow**:
   - **Amounts <= $50**: The credit is approved immediately and credited to the customer's prepaid balance or postpaid invoice.
   - **Amounts > $50**: The status is automatically marked as **`PendingApproval`** and routed to the Supervisor Approval Queue.

---

## 4. Supervisor Queue & Anti-Self-Approval Controls

Supervisors have exclusive authorization to review pending credits exceeding the agent threshold:

1. Log in with the `Supervisor` role.
2. View the **"Supervisor Goodwill Approval Queue"** card at the top of the console.
3. Review the request details, reason, and requesting agent name.
4. Click **"Approve"** to authorize the credit, or **"Reject"** to dismiss it.

> [!IMPORTANT]
> **Anti-Self-Approval Enforcement**: A supervisor or agent cannot approve a goodwill credit request that they personally initiated. Violations are rejected with `HTTP 403 Forbidden`.
