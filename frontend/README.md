# Dilshan Jewelers

React + Vite frontend for the Dilshan Jewelers management system. Authentication uses a server-managed HTTP-only cookie; credentials and session tokens are not stored in browser storage.

## Configure the environment

Keep the existing `backend/.env` values, including `MONGODB_URI`, and add the settings shown in [`backend/.env.example`](../backend/.env.example). Generate a private JWT secret locally:

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Set the generated value as `JWT_SECRET`. Configure SMTP with `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, and `EMAIL_FROM`. `SMTP_SECURE=true` enables implicit TLS; use `false` with a STARTTLS-capable server. The backend accepts legacy `SMTP_PASSWORD` if it is already present. Do not commit `.env` files or put SMTP credentials in frontend variables. Use HTTPS for the frontend and API in production.

Set `VITE_API_BASE_URL` in `frontend/.env` if the API is not at `http://localhost:5000/api`; see [`frontend/.env.example`](.env.example).

## Create the first administrator

Set `ADMIN_NAME`, `ADMIN_EMAIL`, and a unique `ADMIN_PASSWORD` of at least 6 characters (maximum 72 UTF-8 bytes) in the backend environment, then run once:

```powershell
Set-Location .\backend
npm run seed:admin
```

The seed command refuses to run when an administrator already exists. Remove the `ADMIN_*` values from the environment after seeding. Public registration is intentionally unavailable.

## Update the existing administrator password

Set `ADMIN_EMAIL` to the existing administrator's email and `ADMIN_PASSWORD` to the new password in the git-ignored `backend/.env` file or through your secret manager. Avoid passing the password as a command-line argument. Then run:

```powershell
Set-Location .\backend
npm run update:admin-password
```

This command only updates the matching existing admin account, never creates one, and revokes its active sessions. It validates the password against the same rules as the application, and does not print credential values or hashes. Remove `ADMIN_PASSWORD` from the environment after the update.

## Run the applications

Start each application in a separate terminal from the project root:

```powershell
Set-Location .\backend
npm run dev
```

```powershell
Set-Location .\frontend
npm run dev
```

The authentication API is mounted at `/api/auth`: `POST /login`, `POST /logout`, `GET /me`, `POST /forgot-password`, and `POST /reset-password`.

Customer management is available to authenticated Admin users at `/api/customers`: `GET /` supports `search`, `status`, `page`, and `limit`; `GET /:id` returns a profile; `POST /` creates a customer; and `PUT /:id` updates one. NICs are normalized and unique. Customer records are not permanently deleted.

Loan management is available to authenticated Admin users at `/api/loans`: list and detail reads, loan creation, and pending-loan approval or rejection are supported. Principal, interest, and repayment totals are stored in integer cents, with interest rounded half-up to the nearest cent. The initial monthly flat default rate is 7.00% and is configured at `/api/settings/loan`; Admins may set a rate from 0.01% through 250.00% or override it for an individual loan. Each loan stores its immutable applied rate and financial snapshot. Approving a loan generates its installment schedule transactionally from that snapshot.

Shop calendar settings are managed by authenticated Admins at `/api/settings/shop`. `GET /` returns the configured working weekdays, timezone, and holidays; `PUT /working-days` updates weekdays and timezone; `POST /holidays` adds a holiday; `PUT /holidays/:holidayId` edits one; and `DELETE /holidays/:holidayId` removes one. Calendar dates use `YYYY-MM-DD` strings so they are not shifted by timezone conversion. New settings start with no selected working weekdays (the shop schedule is not assumed) and use the existing `Asia/Colombo` timezone convention. The backend calendar service excludes configured holidays; working-day counts include both endpoints, and next-working-day lookup is exclusive by default. It reports an explicit error if no working weekdays have been configured.

Installment schedules are read by Admins at `GET /api/loans/:loanId/installments`, `GET /api/installments/today`, `GET /api/installments/overdue`, and `GET /api/installments/customer/:customerId`. Approval uses the approval date in the shop timezone as its anchor, schedules collection days from the next configured working day through the duration-month anniversary (inclusive), and skips configured holidays. The total repayment is divided in integer cents; any remainder is added to the final installment. Approval is rejected until at least one working day is configured and requires MongoDB transaction support (a replica set or mongos). Existing approved loans are not backfilled or recalculated.

Payment management is available at `/api/payments`. Admins can record and list payments; collectors can record payments and read only their own payment records for customers currently assigned to them. `POST /` records a payment in integer cents and allocates it oldest-installment-first; provide an `idempotencyKey` to safely retry a submission. `GET /` lists payments for Admins with pagination (`page`, `limit`) and optional `fromDate`, `toDate`, `paymentMethod`, `loanId`, and `customerId` filters. `GET /:id`, `GET /loan/:loanId`, and `GET /customer/:customerId` provide role-scoped details and histories. Payment records cannot be edited or deleted through the API. Recording payments requires MongoDB transaction support (a replica set or mongos); requests fail safely when transactions are unavailable. Payment responses include the payment reference, customer and loan references, allocation breakdown, and remaining loan balance for future receipt generation.

Admins manage collector accounts at `/api/collectors`: `POST /` creates an account, `GET /` lists accounts with `search`, `status`, `page`, and `limit`, `GET /:id` returns an account and paginated assignments, `PUT /:id` updates profile details, `PATCH /:id/status` activates or deactivates an account, and `PUT /:id/customers` accepts `customerIds` to assign/reassign and optional `removeCustomerIds` to unassign customers. Assignment changes use MongoDB transactions (a replica set or mongos). Collector profile passwords use the existing authentication system and password reset flow; password hashes and session fields are never returned. Customer records have one current `assignedCollector` reference. Reassignment does not alter loans, installments, or payment history. Inactive collectors cannot receive assignments; deactivation revokes their active sessions while retaining assignments for later Admin review.

Collector-only endpoints are mounted under `/api/collector`: `GET /dashboard` returns shop-local today/overdue totals for active assigned customers; `GET /customers` searches and paginates only active assigned customers; and `GET /customers/:customerId` returns a limited customer collection profile, approved loan schedules, and payment history recorded by that collector. Collectors may record payments through the shared `POST /api/payments` endpoint only for active assigned customers and approved loans. Payment allocation, idempotency, and transaction safeguards are shared with Admin payment entry. Admin customer lists may be filtered by `collectorId`.

## Agreements, receipts, reports, and notifications

Approved loans and saved payments have protected PDF downloads at `GET /api/loans/:loanId/agreement.pdf` and `GET /api/payments/:paymentId/receipt.pdf`. Loan agreements use the immutable loan financial snapshot and saved installment dates. Receipt numbers use each payment's unique payment reference; receipt allocations come from the saved payment record. Collectors can download only for currently assigned customers and only their own collector-recorded receipts.

Admins can read reports at `/api/reports/daily`, `/monthly`, `/loans`, `/overdue`, and `/collectors`; corresponding `.pdf` endpoints export the same report calculations. Daily and monthly reports distinguish receipts from unpaid scheduled and overdue installment balances. Loan report date filters apply to loan creation and selected-period payment totals; remaining balances are current installment balances. Overdue rows are paginated. Collector reports use saved collector-attributed payments and current active assignments.

Approval and payment transactions create a unique notification-outbox event in the same MongoDB transaction. Delivery occurs after commit; SMTP failures cannot roll back a decision or payment. Admins can inspect `GET /api/notifications` and retry pending or failed items with `POST /api/notifications/:id/retry`. Message IDs and outbox keys are deterministic, and sent outbox events are not resent by ordinary request retries. SMTP cannot provide an absolute exactly-once guarantee if a process crashes after a provider accepts a message but before the sent status is saved; the outbox and stable Message-ID minimize that window. Emails are sent only to a customer email stored on their customer record and explicitly marked verified by an Admin. Existing addresses remain unverified until confirmed. The Admin business information fields in Settings appear on generated PDFs. SMTP secrets are never returned by settings APIs.

## Production and deployment preparation

No hosting provider or production database is changed by these instructions. Before launch:

1. Provision a MongoDB Atlas production cluster and a least-privilege application database user. Use the Atlas SRV connection string in the backend secret manager as `MONGODB_URI`; the cluster must support transactions (Atlas replica sets do).
2. Set `NODE_ENV=production`, a fresh `JWT_SECRET` of at least 32 bytes, `CLIENT_URL`, `FRONTEND_URL`, and `AUTH_COOKIE_SAME_SITE` in the backend secret manager. The auth cookie is HTTP-only and automatically `Secure` in production. For cross-site frontend/API hosting, use HTTPS on both, `AUTH_COOKIE_SAME_SITE=none`, and credentialed CORS with the exact frontend origin.
3. Configure the six SMTP variables above in the backend secret manager only. If SMTP is unavailable, the application still commits loans/payments and shows an outbox failure for Admin retry.
4. Build the frontend with its production API URL:

   ```powershell
   Set-Location .\frontend
   $env:VITE_API_BASE_URL = "https://api.example.com/api"
   npm ci
   npm run build
   ```

   Publish only `frontend/dist` to the chosen static host and configure SPA route fallback to `index.html`.
5. Install and start the backend in the chosen Node.js host:

   ```powershell
   Set-Location .\backend
   npm ci
   npm start
   ```

   Configure the host's health check to call `/api/health`. Keep secrets out of build-time frontend variables and source control.
6. Enable Atlas automated backups/snapshots and periodically test a restore into a separate staging cluster. If using `mongodump`/`mongorestore`, pass the URI from a secret manager rather than saving credentials in scripts or shell history. Restrict backup access and retention to the organization's policy.

The existing backend and frontend `.gitignore` rules exclude local environment files, dependencies, and build output while retaining `.env.example`. `backend/.env.example` contains placeholders only; copy it to a git-ignored `.env` locally and never replace or paste production credentials into chat.

## Checks

```powershell
# Backend API tests
Set-Location .\backend
npm test

# Frontend checks
Set-Location ..\frontend
npm test
npm run lint
npm run build
```
