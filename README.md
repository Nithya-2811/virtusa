# Veya | Module 1 — Authentication and User Management

Veya is a local telecom self-care demo. Module 1 covers mobile sign-in, customer profiles, multiple connections, role-based access and SIM replacement verification. It implements **FR-01** and **BR-03** from the [project brief](document.pdf).

## Demo credentials

Open [Veya](http://127.0.0.1:5173) when the servers are running. For a new installation, follow [First-time setup](#first-time-setup) first.

| Role | Demo name | Primary mobile number |
| --- | --- | --- |
| Customer | Aarav Rao | `9000000001` |
| Customer Care Agent | Meera Shah | `9000000002` |
| Product Manager | Sam Roy | `9000000003` |
| Administrator | Asha Das | `9000000004` |

**All four accounts use a fresh six-digit OTP.** There is no fixed password. SMS delivery is simulated locally.

1. Enter a primary mobile number from the table without the +91 prefix.
2. Select **Send OTP**.
3. Read the code in the backend terminal. Only the last four digits of the destination are shown.
4. Enter the code and select **Verify OTP**.
5. Select **Sign out** before trying another role.

The mobile field accepts pasted numbers with a `+91` prefix. You can type the OTP one digit at a time or paste all six digits at once. Use **Edit number** to correct the number without re-entering your registration details. The timer shows when you can request a new code.

If no code appears, check that you used **Sign in** for a registered primary number or **Create account** for an unused number. Both flows return the same prompt for eligible and ineligible numbers to protect account privacy. Restarting the API invalidates outstanding codes.

## Module 1 features

| Feature | How it works |
| --- | --- |
| Mobile login (FR-01) | Each code expires after 5 minutes and can be used once. A replacement code invalidates the previous one for that operation. |
| Attempt limits | Wait 30 seconds to resend. Three incorrect attempts lock verification for 15 minutes and block the fourth attempt. |
| Registration | Select **Create account**, enter a name, an optional email and an unused 10-digit Indian mobile number, then verify the OTP. Registration creates a customer account. |
| Profile | All four roles can edit their own name and email. |
| Multiple connections | Customers can link additional numbers after OTP verification. The primary number remains the sign-in number. |
| Role-based access | The API checks permissions. Staff can verify their assigned role. Linking numbers and verifying SIM replacements are customer-only actions. |
| SIM replacement (BR-03) | A fresh code goes to a previously verified alternate contact. The backend records successful identity verification. |
| Sessions | Sessions last 8 hours. Signing out invalidates the session on the server. |

## Customer demo walkthrough

Use fictional numbers for testing. Create a new customer to repeat the entire flow without changing the shared demo account.

1. Sign in as a customer. Edit the profile and select **Save changes**.
2. Select **Link a number**, enter an unused mobile number and verify the code sent to that number. Check that both connections appear.
3. Select **Verify alternate contact**. Enter a separate number outside the account and verify its code. The alternate contact is fixed after enrollment.
4. Select **Verify SIM replacement** and choose the primary or linked connection.
5. Request a fresh code. In the simulated SMS log, find the message addressed to the **alternate contact**. Enter that code and check for the verification confirmation.

This flow records identity verification only. It does not replace a physical SIM. Staff dashboards, role assignment and the other workflows in the [project plan](PROJECT_WORKFLOW.md) belong to later modules.

## First-time setup

Use Node.js 24, npm and MySQL 8. Run the commands below in PowerShell from the project root. The React/Vite frontend runs on port 5173 and forwards API calls to the Node.js/Express backend on port 4000.

### 1. Configure MySQL

Start MySQL on `127.0.0.1:3306`. The backend creates the `telecome_auth` database and its [tables](backend/schema.sql) on first use. The configured MySQL user needs permission to create them.

The API requires TLS. Copy the public CA certificate from your trusted local MySQL data directory to `backend/mysql-ca.pem` once per installation, and again if MySQL rotates its CA. Keep the file local. Only use the dedicated CA for this MySQL instance because its generated server certificate does not identify the loopback address. Never copy the private key. On Windows, run this from the project root with permission to read the MySQL data directory, adjusting the source path if needed.

```powershell
Copy-Item -LiteralPath "C:\ProgramData\MySQL\MySQL Server 8.0\Data\ca.pem" -Destination .\backend\mysql-ca.pem
```

Keep the existing `backend/.env` if already configured. For a new installation, copy the [environment template](backend/.env.example) and set `DB_USER`, `DB_PASSWORD` and `DB_PORT` in the copy.

```powershell
if (!(Test-Path .\backend\.env)) {
    Copy-Item .\backend\.env.example .\backend\.env
}
```

### 2. Install and start the backend

In the first terminal, install dependencies, create the demo accounts and start the API.

```powershell
Set-Location backend
npm.cmd ci
npm.cmd run seed
npm.cmd run dev
```

### 3. Install and start the frontend

In a second terminal, start the web application.

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd run dev
```

Open [the sign-in page](http://127.0.0.1:5173). On later runs, start MySQL, run `npm.cmd run dev` (automatic restart) or `npm.cmd start` in `backend` and `npm.cmd run dev` in `frontend`. No reinstall or reseeding is required.

## Verification

| Check | Working folder | Command |
| --- | --- | --- |
| API integration tests | `backend` | `npm.cmd test` |
| Sign-in and registration tests in Chrome | `frontend` | `npm.cmd test` |
| Frontend production build | `frontend` | `npm.cmd run build` |

Run the [integration suite](backend/test.mjs) with MySQL running. It starts its own API on a temporary port and seeds a separate `telecome_auth_test` database. The test user needs schema creation and data access there. It uses a disposable customer and the three staff accounts to check registration, profile updates, OTP replay, expiry, lockout, linked numbers, SIM verification and role restrictions.

The [browser tests](frontend/forms.test.mjs) require Chrome and a running Vite server. They use simulated API responses and do not modify MySQL.

## Local demo precautions

Keep `backend/.env`, terminal output and any legacy `backend/sms.log` private. The demo no longer writes SMS files. Production mode is disabled while delivery is simulated. Before external deployment, replace simulated delivery, remove demo identities, use a dedicated database user, enable HTTPS and secure cookies, and implement operator-specific SIM fraud and contact recovery controls.
