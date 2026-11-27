# End-to-End Demo Script: UC-14 Telecom Portal

This demonstration script provides an exact step-by-step guide to verify all eight Acceptance Criteria (**AC-01 through AC-08**) and key business rules (**BR-01 through BR-04**), using either the interactive web UI or the automated test suite.

---

## Quick Execution

### Run Full Automated Test Suite (100% Pass Rate)
```bash
npm test
```
All 12 unit, integration, and acceptance tests will execute and output a final scorecard report.

### Launch Interactive Web Application
```bash
npm start
```
Open **`http://localhost:3000`** in any web browser.

---

## Acceptance Criteria Live Demonstration Guide

### AC-01: 3 Wrong OTPs then 4th Returns Locked for 15 Min (HTTP 423)
1. Open **Customer Portal** at `http://localhost:3000`.
2. Enter mobile number: `9876543210` and click **"Send OTP"**.
3. In the 6-digit OTP input box:
   - Enter `000000` and click Verify -> UI displays `2 attempts remaining`.
   - Enter `111111` and click Verify -> UI displays `1 attempt remaining`.
   - Enter `222222` and click Verify -> UI displays `0 attempts remaining. Account locked for 15 minutes.`
4. Enter `333333` and click Verify on the 4th attempt:
   - **Verification**: The API immediately returns **HTTP 423 Locked** with remaining lock time in minutes and seconds, displaying a prominent red lock banner.

---

### AC-02: 8 of 10 GB Used Triggers Exactly One 80% Alert
1. Switch to the **"🧪 Mock & Test Panel"** tab in the top header.
2. Under "Emit Live Usage Event", click the button to simulate usage consumption for `conn-1`.
3. Switch to the **Carrier SMS Test Inbox** view on the same screen:
   - When usage crosses 8,000 MB (80%), an SMS alert appears:  
     `Alert: You have used 80% of your DATA allowance (8000/10000).`
4. Ingest additional usage in the same cycle:
   - **Verification**: The unique database constraint `UNIQUE(bucket_id, threshold, cycle)` blocks duplicate alerts; exactly **one** 80% alert is logged in the cycle.

---

### AC-03: Postpaid Downgrade Confirmation Shows Next Cycle Start Date
1. Log into **Customer Portal** as `9876543210` (enter valid OTP from SMS inbox).
2. Go to **"Plan Catalog"** tab.
3. Find the lower-tier plan **"Standard 4G Value Saver"** ($35/mo vs current $60/mo) and click **"Choose Plan"**.
4. A confirmation prompt appears:
   - **Verification**: The dialog and response specifically state that the downgrade is scheduled and confirms the **next billing cycle start date** (e.g. `2026-12-15`).
5. Return to **"Dashboard"**:
   - The card displays a blue banner: `📅 Scheduled for Next Cycle: Standard 4G Value Saver becomes effective on [Date]`.

---

### AC-04: Provisioning Failure on Prepaid Add-on Triggers Automatic Refund
1. Switch to **"🧪 Mock & Test Panel"** tab.
2. Under "Provisioning Mock", click the red **`FAILURE (AC-04)`** button.
3. Switch back to **"Customer Portal"** and log in with Charlie Brown's prepaid line (`9800000004`).
4. Go to **"Plan Catalog"** -> scroll to Add-ons -> click **"Buy Add-on"** on Data Booster 5GB ($10).
5. The provisioning adapter attempts activation and simulates network failure:
   - **Verification 1**: Order status transitions to `REFUNDED`.
   - **Verification 2**: Charlie's prepaid balance is restored to the full amount.
   - **Verification 3**: An SMS alert is immediately delivered to `9800000004`:  
     `Notice: Your order could not be activated due to network error. A full refund of $10.00 has been credited back to your balance.`

---

### AC-05: 35-Day Overdue Bill Blocks Add-on & Shows Pay-Bill Prompt
1. In the **Customer Portal**, log in using Bob Smith's mobile number: `9876543212` (has a bill overdue by 35 days).
2. Go to **"Plan Catalog"** and try to purchase any add-on or change plans.
3. **Verification**:
   - The operation is blocked with error code `OVERDUE_BILL_BLOCK`.
   - The UI displays: `Action blocked: Account has a bill overdue by 35 days ($120.00). Please pay your overdue bill to proceed.`
   - A direct link/prompt to **"Pay Your Bill"** is shown.

---

### AC-06: 5 GB Cap Reached Restricts Data & Notifies Both Users
1. Log into **Customer Portal** as Account Owner John Doe (`9876543210`).
2. Go to **"Family Caps"** tab.
3. Locate family member Alice (`9876543211`), set cap to **5000 MB** (5 GB), and click **"Save Member Limit"**.
4. In **Mock & Test Panel**, trigger usage on `conn-2` up to 5,000 MB.
5. **Verification**:
   - Connection `data_restricted` flag is set to `1` (High-speed data restricted).
   - In the **SMS Test Inbox**, two simultaneous notifications are recorded:
     1. **Member SMS (`9876543211`)**: `Alert: You have reached 100% of your family monthly data cap (5000 MB). High-speed mobile data has been restricted.`
     2. **Owner SMS (`9876543210`)**: `Family Alert: Member line 9876543211 has reached their 100% data cap (5000 MB). High-speed data is now restricted.`

---

### AC-07: Future-Dated Plan Appears Only After Launch Date
1. Switch to **"⚙️ Product Admin"** tab in top nav bar.
2. Sign in as Product Manager (`pm@telecom.com` / `Prod123!`).
3. Under "Create New Plan", enter:
   - Code: `PLAN-FUTURE-DEMO`
   - Name: `Demo Quantum 6G`
   - Status: `SCHEDULED` (Launch date set to 5 days in the future).
   - Click **"Launch / Save Plan"**.
4. Switch to **Customer Portal** -> **"Plan Catalog"**:
   - **Verification**: `Demo Quantum 6G` is completely **hidden** from subscribers.
5. Once the launch date arrives, the background scheduler activates the plan and it automatically appears in the public catalog without any code change.

---

### AC-08: Goodwill Above Threshold is Pending Approval
1. Switch to **"🎧 Agent Console"** tab in top nav bar.
2. Sign in as Customer Care Agent (`agent@telecom.com` / `Agent123!`).
3. Search for customer `9876543210` to view Customer 360 profile.
4. Under "Issue Goodwill Credit":
   - Enter Amount: **`$30.00`** (below $50 threshold) -> Applies immediately with status `Approved`.
   - Enter Amount: **`$85.00`** (exceeds $50 threshold) -> Click **"Issue Credit"**.
5. **Verification 1**: Status returned is **`PendingApproval`**:  
   `Credit amount of $85.00 exceeds agent limit ($50.00). Request queued for Supervisor approval.`
6. Sign out and sign in as Supervisor (`supervisor@telecom.com` / `Super123!`).
7. **Verification 2**: The pending $85 request appears in the **Supervisor Goodwill Approval Queue**.
8. **Verification 3 (Anti-Self-Approval)**: If an agent attempts to approve their own request, the API rejects it with **HTTP 403 Forbidden**. The supervisor clicks **"Approve"** to finalize the credit.
