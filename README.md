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

### macOS quick start

Install [Homebrew](https://brew.sh/) and follow its shell setup instructions. In Terminal, run these commands for a fresh clone.

```bash
brew install postgresql@18 node@24 openssl@3
git clone --branch nithya https://github.com/Nithya-2728/virtusa.git
cd virtusa
bash setup-mac.sh
bash dev-mac.sh
```

Open [Veya](http://127.0.0.1:5173). Sign in with `9000000001` and read the OTP in Terminal. Press Ctrl+C to stop the app. On later runs, use `bash dev-mac.sh` from the project folder. It starts the local database if needed and runs the API and frontend together.

The setup script creates a private PostgreSQL cluster in `~/.telecome-pg18` on port `55432`, generates local TLS and password files, creates both databases, installs dependencies, seeds demo accounts and runs the API tests. No SQL import is needed. Keep the generated files local. If you previously used the Mac ZIP setup, keep that clone's `backend/.env` and `backend/postgres-ca.pem` together with its existing cluster. A new clone on the same Mac needs copies of those two files before running setup.

To browse the tables in pgAdmin 4, register **Telecome** with host `127.0.0.1`, port `55432`, maintenance database `telecome_auth`, user `telecome` and the password from `backend/.env`. Choose SSL mode `verify-full` and select `backend/postgres-ca.pem` as the root certificate. Expand **Databases → telecome_auth → Schemas → public → Tables**.

To stop the database after closing the app, run the following command.

```bash
"$(brew --prefix postgresql@18)/bin/pg_ctl" -D "$HOME/.telecome-pg18/data" stop
```

### Windows setup

Use Node.js 24, npm and PostgreSQL 18. Run the commands below in PowerShell from the project root. The React/Vite frontend runs on port 5173 and forwards API calls to the Node.js/Express backend on port 4000.

### 1. Configure PostgreSQL

If this PC already has the Telecome PostgreSQL setup, keep the existing backend/.env and backend/postgres-ca.pem files and continue to step 2. The local server lives in %LOCALAPPDATA%\TelecomePG and starts at sign-in. Use the Telecome shortcuts in the Windows Start menu to start it manually or open pgAdmin.

For a fresh installation, start PostgreSQL on 127.0.0.1 port 5432 with TLS and a server certificate valid for that IP. Copy the trusted public CA certificate (or the self-signed server certificate) to backend/postgres-ca.pem. Keep the private key on the server. In psql as a database administrator, run the following commands once.

```sql
CREATE ROLE telecome LOGIN;
\password telecome
CREATE DATABASE telecome_auth OWNER telecome;
CREATE DATABASE telecome_auth_test OWNER telecome;
```

Copy [the environment template](backend/.env.example) to backend/.env and set DB_PASSWORD to the password you chose. The backend creates its [tables](backend/schema.sql) on startup. Seeding adds missing demo accounts without replacing existing profiles.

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

Open [the sign-in page](http://127.0.0.1:5173). On later runs, start PostgreSQL, run `npm.cmd run dev` (automatic restart) or `npm.cmd start` in `backend` and `npm.cmd run dev` in `frontend`. No reinstall or reseeding is required.

## Verification

| Check | Working folder | Command |
| --- | --- | --- |
| API integration tests | `backend` | `npm.cmd test` |
| Sign-in and registration tests in Chrome | `frontend` | `npm.cmd test` |
| Frontend production build | `frontend` | `npm.cmd run build` |

Run the [integration suite](backend/test.mjs) with PostgreSQL running. It starts its own API on a temporary port and seeds a separate `telecome_auth_test` database. The test user needs schema creation and data access there. It uses a disposable customer and the three staff accounts to check registration, profile updates, OTP replay, expiry, lockout, linked numbers, SIM verification and role restrictions.

The [browser tests](frontend/forms.test.mjs) require Chrome and a running Vite server. They use simulated API responses and do not modify PostgreSQL.

## Local demo precautions

Keep `backend/.env`, terminal output and any legacy `backend/sms.log` private. The demo no longer writes SMS files. Production mode is disabled while delivery is simulated. Before external deployment, replace simulated delivery, remove demo identities, use a dedicated database user, enable HTTPS and secure cookies, and implement operator-specific SIM fraud and contact recovery controls.
