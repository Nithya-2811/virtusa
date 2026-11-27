# Product Manager & Administrator Guide: Admin Console

This guide covers plan authoring, versioning, visual eligibility rule configuration, launch date scheduling, and system settings.

---

## 1. Authentication

- Access the **Product Admin Console** using corporate credentials:
  - Product Manager: `pm@telecom.com` / `Prod123!`
  - Administrator: `admin@telecom.com` / `Admin123!`

---

## 2. Dynamic Plan Creation & Versioning (AC-07)

The UC-14 platform requires **zero code changes** to launch new tariffs or modify pricing:
1. Under **"Create New Plan / Schedule Launch"**, configure:
   - **Plan Code**: Unique SKU (e.g. `PLAN-5G-ULTRA`).
   - **Display Name**: Subscriber-facing title.
   - **Account Type**: Prepaid or Postpaid.
   - **Price ($)**: Monthly charge.
   - **Bundled Quotas**: High-speed data allowance (MB), voice minutes, and SMS count.
   - **Lifecycle Status**:
     - `DRAFT`: Internal review.
     - `SCHEDULED`: Scheduled for future release. Hidden from public catalogs until the configured `launch_date` arrives (AC-07).
     - `ACTIVE`: Immediately browsable and purchasable by eligible subscribers.

### Plan Versioning
- Updating an existing plan increments its `version` integer.
- Existing subscribers remain on their current version until they explicitly switch or renew, guaranteeing contractual price stability.

---

## 3. Visual Eligibility Rule Engine

Product Managers can define rule matrices that dictate which customers are eligible for specific tariffs:
- **Supported Rule Types**:
  - `customer_type`: Restrict plans to `individual` or `business` accounts.
  - `tenure_months`: Require a minimum active customer tenure (e.g. `>= 6` months).
  - `account_type`: Limit to `prepaid` or `postpaid` subscribers.
  - `overdue_days`: Block plans if overdue days exceed threshold (e.g. `BR-02`).
  - `balance_threshold`: Require a minimum prepaid balance.
- **Rule Previewer**: Click **"Preview Against Sample Customer"** to evaluate the rule set in real time against test profiles before publishing.

---

## 4. System Configuration & Thresholds

Administrators can update operational parameters dynamically:
- `GOODWILL_APPROVAL_THRESHOLD`: Maximum credit an agent can approve independently without supervisor sign-off (Default: `$50.00`).
- `ROAMING_MIN_PREPAID_BALANCE`: Minimum prepaid balance required for international roaming (Default: `$50.00`).
- `SIM_SWAP_COOLING_HOURS`: Fraud security window blocking high-risk transactions after SIM replacement (Default: `24` hours).
