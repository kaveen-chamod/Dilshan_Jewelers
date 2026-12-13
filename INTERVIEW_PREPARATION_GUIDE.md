# Dilshan Jewelers – Internship Interview Preparation Guide

**Source checked:** existing `backend/` and `frontend/` code, tests, package manifests, and `frontend/README.md`. `node_modules/`, `frontend/dist/`, generated files, and secret `.env` values were not inspected. This guide describes the source as inspected on 13 December 2026; it is not a claim that the system has been deployed to production.

> **Simple Sinhala:** Me guide eka project eke aththatama thiyena code anuwa hadala thiyenne. Code eke nathi feature ekak thiyenawa kiyala mama assume karala naha. Secrets meke danna naha.

## What this guide verifies

- The project has separate Vite/React and Express/Mongoose applications in `frontend/` and `backend/`.
- The implemented business areas include authentication, customer and collector management, loans, working-day installment schedules, payments, reports, PDF documents, and a notification outbox.
- A prior placeholder in the Admin dashboard has now been connected to existing customer, payment, and report APIs. The live development page showed actual customer/approved-loan counts; collection and recent-payment areas showed their proper zero/empty state because no payments were present.
- The latest recorded verification for this source state: backend tests **128 passed / 0 failed**; frontend tests **20 passed / 0 failed**; frontend ESLint and production build passed.

## Part 1 – Project overview

Dilshan Jewelers is a loan and daily collection management system. It stores customer records, loan applications and approved terms, working-day installment schedules, payment receipts and allocations, collector assignments, and reports.

### Real-world problem

A shop that gives customers loans needs to know who borrowed, how much is repayable, which collection dates are valid, how much each customer has paid, and what is still overdue. Spreadsheets or handwritten ledgers can make it hard to keep a consistent schedule, prevent duplicate payments, or see a collector's permitted customers.

### Users and value

| User | What the source allows |
|---|---|
| Admin | Manage customers, loans, collectors, assignments, settings, reports, payment entry, and notification retries. |
| Collector | See their assigned active customers and collection dashboard; record payments and read only allowed customer/payment data. |

The project helps preserve loan terms, produce schedule-based collection records, allocate payments consistently, and give staff a role-specific workspace. It does **not** make business decisions or replace human approval.

### Limitations to explain honestly

- A loan remains `APPROVED` after it is fully paid; there is no separate `CLOSED` status.
- Customer assignment stores only the *current* collector on the customer. There is no assignment-history collection.
- An Admin marks a customer email as verified in the customer form; the source does not implement a customer-facing email-verification challenge.
- SMTP and production hosting require external configuration. Neither live delivery nor deployment is proven by unit/integration tests.
- MongoDB transactions require a replica set or `mongos`. Standalone MongoDB cannot safely approve a loan with a schedule or record a payment.
- The Admin dashboard has no collection history if no payments exist; its empty state is not a fabricated amount.
- There is no CSV export, loan-term editing, payment-edit/delete endpoint, receipt emailing guarantee, or collector assignment audit log.

> **Simple Sinhala:** Me system eka loans saha collections accurate widiyata track karanawa. Admin loans approve karanawa; collectors ta assign karapu active customers lata witharai access. Habai customer assignment history wage dewal current version eke naha.

## Part 2 – Complete architecture

### MERN request flow

```text
Browser (React page)
   │  user action / state change
   ▼
Axios service (frontend/src/services/*.js)
   │  HTTP + JSON + HTTP-only cookie
   ▼
Express app (backend/app.js)
   │  CORS → JSON/cookie parsing → route
   ▼
Route middleware
   │  authentication → role → request validation
   ▼
Controller (request/response orchestration)
   │
   ├── Service (business rules / transactions / calculations)
   │       │
   │       ▼
   │    Mongoose model/schema
   │       │
   │       ▼
   │    MongoDB collections
   │
   └── JSON or PDF response
          ▼
React updates UI, loading/error/empty states
```

**Example:** Admin submits a payment in `LoanManagementPage.jsx` → `paymentService.js` sends `POST /api/payments` with cookies → `paymentRoutes.js` checks role and validates fields → `paymentController.js` extracts validated data → `paymentService.js` performs the transaction and allocation → `Payment` and `Installment` models write to MongoDB → JSON returns payment reference and allocations → React refreshes the schedule and payment history.

### Project structure and important responsibilities

| Path | Responsibility |
|---|---|
| `backend/server.js` | Loads dotenv, starts Express, attempts MongoDB connection, listens on `PORT` or 5000. |
| `backend/app.js` | Configures CORS, JSON and cookie middleware, mounts `/api/*` routers, then 404/error handlers. |
| `backend/config/` | DB connector, cookie/JWT settings, interest bounds, shop calendar constants. |
| `backend/routes/` | URL/method definitions, role requirements, validation chains. |
| `backend/controllers/` | HTTP handlers, safe serialization, status codes, response envelopes. |
| `backend/services/` | Loan/payment calculations, schedule/calendar logic, email/PDF/report logic, password/reset-token handling. |
| `backend/models/` | Mongoose schemas, validators, references, indexes and immutable financial fields. |
| `backend/middleware/` | Auth, role checks, rate limits, trusted-origin checks, request validation, error responses. |
| `backend/scripts/` | First-admin seed and existing-admin password update scripts. |
| `backend/test/` | Node test-runner tests, mostly Supertest HTTP tests with Sinon stubs. |
| `frontend/src/App.jsx` | BrowserRouter route tree, role guards, lazy-loaded pages and Suspense fallbacks. |
| `frontend/src/auth/` | Auth context, `/auth/me` state and route guards. |
| `frontend/src/components/` | Reused password, backend-status and application-layout components. |
| `frontend/src/pages/` | Login, dashboards, customer/loan/collector/settings/reports pages. |
| `frontend/src/services/` | Central Axios client and API/domain helper functions. |
| `frontend/src/App.css` and page CSS | Shared visual system, responsive layout, page-specific styles. |
| `frontend/test/` | Node tests for pure calculations/state helpers and API service requests. |
| `frontend/public/` | Static files such as the Dilshan Jewelers logo. |

The frontend package is an ES module; the backend package uses CommonJS. There is no root-level npm workspace or one root `package.json`; run commands from each application directory.

### Routes, controllers and services in simple terms

- **Route:** “Which HTTP method and URL reaches which handler, and what checks run first?”
- **Controller:** “Read validated request data, call the business function, return the response.”
- **Service:** “Apply business rules that should not be mixed into page rendering or route declarations.”
- **Model:** “Define and validate the shape of stored MongoDB documents.”
- **Middleware:** “Run shared checks before a route, such as login, role, or input validation.”

Success responses commonly look like `{ "status": "ok", ... }`. Validation errors use `{ "status": "error", "message": "...", "errors": [...] }`; unexpected server failures return a generic message, while the backend logs an error message.

> **Simple Sinhala:** React request eka Axios haraha Express ekata yanawa. Route eka auth/validation balala controller ekata yawana; controller eka service/model use karala MongoDB wada karanawa; JSON/PDF response eka UI ekata enawa.

## Part 3 – Frontend

### React, components and communication

Pages such as `CustomerManagementPage.jsx` and `LoanManagementPage.jsx` are React function components. They render smaller components/dialogs/tables and pass values or callbacks as **props**. For example, form handlers update page state and child fields call passed `onChange` functions. Shared user/session data is in Context rather than passed through every page.

Hooks actually used include:

- `useState`: input values, selected customer/loan, loading/error/success states, page number and fetched results.
- `useEffect`: load data when a page opens or filters change; cleanup prevents stale responses from replacing current state.
- `useCallback` / `useMemo`: stable handlers and derived values where useful, for example filtering/report state.
- `useContext`: `useAuth()` reads the `AuthContext` created in `src/auth/authState.js`.
- Router hooks/components: `Link`, `NavLink`, `Outlet`, `Navigate`, `useParams`, `useNavigate`, `useLocation`, and `useSearchParams`.
- `lazy` / `Suspense`: route pages are loaded on demand, with a loading fallback.

### Routing and authentication state

`src/App.jsx` uses `BrowserRouter`. Public routes include login and password recovery. Protected routes use `RequireAuth`; `RequireRole` checks the user's role and redirects to that role's dashboard. `RoleDashboardRedirect` chooses `/admin/dashboard` or `/collector/dashboard`.

`AuthProvider` in `src/auth/AuthContext.jsx` calls `/auth/me` at startup, and exposes `login`, `logout`, and `retrySessionCheck`. The cookie stays server-managed: the frontend does not store a password or JWT in local storage.

### Important pages and their purpose

| Page | Purpose / main API usage |
|---|---|
| `pages/LoginPage.jsx` | Email/password, show/hide password via `PasswordField`, calls `AuthContext.login`, redirects by role. |
| `pages/ForgotPasswordPage.jsx` | Calls `POST /auth/forgot-password`; shows generic server result/error. |
| `pages/ResetPasswordPage.jsx` | Reads reset token from URL fragment, removes it from browser history, submits `POST /auth/reset-password`. |
| `pages/AdminDashboardPage.jsx` | Loads customer count, recent payments, loan summary and weekly/monthly report data; shows loading/error/empty states and refresh. |
| `pages/CustomerManagementPage.jsx` | Search/filter/paginate, create and edit customers, normalize/validate fields in UI, view assignment/email verification controls. |
| `pages/LoanManagementPage.jsx` | List/search loans; create, approve/reject; show details/schedule/payment history; preview allocation; record payment; download agreement/receipt. |
| `pages/CollectorManagementPage.jsx` | Admin creates/edits/activates collectors and assigns/reassigns customers. |
| `pages/CollectorDashboardPage.jsx` | Calls `GET /api/collector/dashboard`; presents assigned-customer totals, due-today and overdue tables. |
| `pages/CollectorCustomersPage.jsx` | Search/paginate only the signed-in collector's assigned customer list. |
| `pages/CollectorCustomerPage.jsx` | Limited customer collection details, installments/payment history, payment form, receipt download. |
| `pages/SettingsPage.jsx` | Shop timezone, working days, holidays, business identity and default interest settings. |
| `pages/ReportsPage.jsx` | Daily/monthly/loan/overdue/collector report tabs, filters, PDF export and notification retry controls. |
| `pages/SystemStatusPage.jsx` | Frontend view of backend health status. |
| `pages/NotFoundPage.jsx` | Unknown frontend route fallback. |

The Admin dashboard is **not** a collector dashboard: it uses Admin-only list/report endpoints. The Collector dashboard gets role-filtered data from `/api/collector/dashboard`.

### API services, forms, errors and CSS

`src/services/api.js` creates one Axios instance. It uses `VITE_API_BASE_URL` or the local `/api` default, sets `withCredentials: true`, JSON headers and an 8-second timeout. Domain services (for example `customerService.js`, `loanService.js`, `paymentService.js`, `collectorService.js`, `settingsService.js`, `reportService.js`, `documentService.js`) keep endpoint strings out of most page components.

Forms are controlled React inputs. Pages hold the field state, check important input before submission, show field/general errors, disable actions while saving, and refresh fetched data after writes. The backend repeats validation and is the security/business authority; frontend validation is for better UX, not a security boundary.

Shared styling is in `src/App.css`; collectors, settings, loan, customer and reports also have page CSS. Layouts use responsive grids, overflow scrolling for wide tables, and media queries. Recharts is used for the Admin weekly collection visualization.

> **Simple Sinhala:** Page eka form/state manage karanawa; service file eka API call karanawa. Loading/error/empty states user ta pennanawa. Frontend validation UX walata; backend validation thamai final.

## Part 4 – Backend

### Initialization and database connection

`backend/server.js` loads dotenv, imports `app`, starts listening, and calls `connectDB()` if `MONGODB_URI` exists. `config/db.js` calls `mongoose.connect`. `app.js` sets credentialed CORS, `express.json({ limit: "10kb" })`, cookie parsing, then mounts API routers.

**Important limitation:** the listener starts before MongoDB connection succeeds. A connection error is logged, but the process does not explicitly exit or retry. `/api/health` only returns that the API process is running; it does not prove MongoDB is reachable.

### Request lifecycle example: `POST /api/payments`

1. Express matches `/api/payments`.
2. `paymentRoutes.js` applies `requireAuth` and allows `admin` or `collector` for payment creation.
3. Express-validator checks `loanId`, positive safe integer `amountCents`, date-only `paymentDate`, method, optional text, and idempotency key.
4. `validateRequest` returns a consistent 400 error if checks fail.
5. `paymentController.recordPayment` gets only matched body fields and calls the payment service with the signed-in user and role.
6. `paymentService.recordPayment` opens a Mongoose session/transaction, checks loan/customer/assignment, allocates installments, writes payment and outbox event.
7. After commit, notification dispatch is attempted; a delivery failure does not roll back the committed payment.
8. Controller serializes payment reference, allocations and remaining balance in `{status:"ok", payment, notification}`.

### Error handling

`ApiError` carries an HTTP status/message. `notFoundHandler` produces 404. `errorHandler` emits a generic 500 response for unexpected errors and logs the error message. Controllers often wrap handlers to translate Mongoose validation/cast/duplicate-key issues into safe API errors. `validateRequest` reports field-specific validation errors.

> **Simple Sinhala:** Route eka request eka receive karanawa, middleware auth/role/validation check karanawa, controller eka service eka call karanawa. Database/business rules service/model eke; error middleware response eka standard karanawa.

## Part 5 – Database and relationships

MongoDB stores flexible BSON documents. Mongoose supplies schemas, casting, validation, references, timestamps and indexes. A reference is stored as an ObjectId and can be populated for reads.

### Model summary

| Model | Main fields / purpose |
|---|---|
| `User` | Name, unique lowercase email, phone/employee reference, hidden `passwordHash`, `admin`/`collector` role, active state, hidden session `tokenVersion`, hidden reset-token hash/expiry; timestamps. |
| `Customer` | Full name, normalized unique NIC, normalized phone, optional email and `emailVerified`, address, DOB, active state, current `assignedCollector`, hidden `assignmentVersion`; timestamps. |
| `Loan` | Customer ref; principal, rate, interest, repayment in integer cents/basis points; 3/6/12 month term; status; application/decision dates; created/updated/decided-by user refs. Financial terms are immutable. |
| `Installment` | Loan and customer refs; sequence number; date-only due date; scheduled/paid/outstanding cents; `PENDING`, `PARTIAL`, `PAID`, or `OVERDUE`; timestamps. |
| `Payment` | Unique payment reference; loan/customer/optional collector/creator refs; amount cents; date-only date; method; optional external reference/notes; immutable allocation subdocuments; remaining balance; unique idempotency key; timestamps. |
| `LoanSettings` | Singleton `_id: "loan"` and default rate basis points. |
| `ShopSettings` | Singleton `_id: "shop"`; weekdays, holiday subdocuments, timezone, business name/contact data and updated-by reference. |
| `NotificationOutbox` | Unique dedupe key; event type and customer/loan/payment refs; delivery state, attempts, safe failure reason, lease and sent timestamps. |

### Relationship diagram (current source)

```text
User (Admin / Collector)
  ├── creates/decides Loan ───────────────┐
  ├── creates Payment (createdBy)         │
  └── current assignment ← Customer ──────┤
                                           │
Customer 1 ─────── * Loan                 │
Customer 1 ─────── * Installment           │
Loan     1 ─────── * Installment           │
Customer 1 ─────── * Payment               │
Loan     1 ─────── * Payment               │
User     1 ─────── * Payment (collector)   │
Payment  1 ─────── * embedded allocations ─┘
                         └─ each references an Installment

NotificationOutbox → Customer + optional Loan/Payment
LoanSettings and ShopSettings are singleton configuration documents.
```

There is **no** separate collector-assignment-history model and no separate allocation collection. Allocations are immutable subdocuments inside each payment. Reassignment changes `Customer.assignedCollector`; historic payments keep their saved collector attribution.

### Indexes worth explaining

- `User.email` unique; `employeeReference` unique/sparse; reset-token hash sparse.
- `Customer.nic` unique; search/active/assignment compound indexes.
- `Installment` unique `(loan, installmentNumber)` and unique `(loan, dueDate)`; due date/status and customer/date indexes.
- `Payment.paymentReference` and `idempotencyKey` unique; loan/date, customer/date and date indexes.
- `NotificationOutbox.dedupeKey` unique; status/time and customer/time indexes.
- `Loan` has customer/date, status/date, and date/id indexes.

`unique: true` in a Mongoose schema asks MongoDB to enforce a unique index; it is not itself a friendly validation message. Controllers translate duplicate-key errors where appropriate.

## Part 6 – Authentication and security

### Login and protected request

1. Frontend posts email/password to `/api/auth/login`.
2. Route checks trusted origin, rate limit and fields; email is trimmed/lowercased.
3. Controller fetches password hash and session version explicitly, rejects inactive/missing user, and compares with bcrypt.
4. On success, server signs an HS256 JWT with subject and token version, 15-minute expiry, then sets an HTTP-only cookie.
5. Browser sends the cookie automatically because Axios uses `withCredentials`.
6. `requireAuth` verifies the signature/algorithm, then checks the DB user still exists, is active, and has the same `tokenVersion`.
7. `authorizeRoles("admin")` or `authorizeRoles("collector")` controls the route's allowed role.

`passwordService.js` uses bcryptjs with 12 rounds. Passwords must be at least 6 characters and at most 72 UTF-8 bytes. Missing/inactive login uses a dummy bcrypt comparison to reduce timing differences.

### Reset flow

`POST /forgot-password` returns a generic response whether or not an active account exists. If it exists, the server creates a random token, stores only its SHA-256 hash and a 15-minute expiry, then emails the raw token in the URL fragment. `ResetPasswordPage` reads the fragment and removes it from the visible browser history. `POST /reset-password` hashes it and atomically finds an active user with an unexpired matching hash; it updates the password, unsets token fields and increments `tokenVersion`. Token is one-time because it is removed.

### Security checks present

- No public register endpoint. First Admin is created by `npm run seed:admin`; it refuses when an Admin already exists.
- Password hashes, reset fields and token versions are `select: false`; `User.toJSON` removes sensitive fields.
- HTTP-only cookie, `Secure` in production (or `SameSite=None`), default `SameSite=Strict`, path `/`.
- CORS allows configured `CLIENT_URL` and credentials; write/auth endpoints use trusted-origin and Fetch Metadata checks.
- Login/forgot/reset rate limits: 10/5/10 requests per 15 minutes respectively.
- Collector endpoints use signed-in user ID and server-side current assignment/active-customer checks. Admin UI hiding is not the security boundary.
- Deactivating a collector sets `isActive=false` and increments `tokenVersion`, immediately invalidating existing sessions.
- Payment schemas have immutable financial fields; ordinary API has no edit/delete route.

**Limitations to say:** no MFA; no explicit CSRF token (origin/Fetch Metadata checks and SameSite cookie are used); rate limiter uses the default in-memory store, so multi-instance production should use a shared store; SMTP and cookie/CORS production behavior need deployment testing.

## Part 7 – Loan business logic

### Creation and approval

Admin creates a loan for an active customer. New status is `PENDING`. Allowed durations are exactly 3, 6, or 12 months. A per-loan override is optional; otherwise `loanSettings.js` reads the persisted singleton default (initially 700 bps, i.e. 7.00% monthly). Only Admin can approve/reject pending loans. The model stores immutable terms so later default-rate edits cannot rewrite prior agreements.

### Exact formula from `backend/services/loanCalculations.js`

`principalCents = wholeRupees × 100 + fractionalCents`

`interestCents = round-half-up(principalCents × rateBps × durationMonths / 10,000)`

`totalRepaymentCents = principalCents + interestCents`

Code performs the multiplication using JavaScript `BigInt` and adds `5000n` before integer division by `10000n` for half-up rounding. Rate 700 basis points means 7.00%; one basis point is 0.01 percentage point. The rate range is 1–25,000 bps (0.01%–250.00%).

**Example:** Rs 10,000 principal = 1,000,000 cents. At 7% per month for 3 months:

```text
interest = (1,000,000 × 700 × 3 + 5,000) / 10,000
         = 210,000 cents = Rs 2,100
repayment = 1,000,000 + 210,000 = 1,210,000 cents = Rs 12,100
```

This is flat interest on original principal, not compound interest. Explain this only as the implemented formula; it is not financial/legal advice.

## Part 8 – Installment and calendar system

`ShopSettings` stores configured weekday names and holidays as `YYYY-MM-DD`; default timezone is `Asia/Colombo`; initial working days are empty, not assumed. `shopCalendar.js` performs civil-date arithmetic and timezone conversion without treating date-only values as UTC instants.

When Admin approves:

1. Approval date is converted to the configured shop timezone.
2. Schedule anchor is `decidedAt`; the first due date is the **next** configured working day, not the approval day.
3. Continue through the duration-month anniversary, inclusive; only configured weekdays count and holidays are skipped.
4. If no weekday is configured, no date falls in range, or positive cents cannot be assigned to every date, approval is rejected.
5. Split `totalRepaymentCents` evenly in integer cents. The final installment receives the quotient plus remainder.
6. The approval state, installment inserts, and notification-outbox row are committed in one MongoDB transaction.
7. Unique loan/number and loan/date indexes plus an existing-schedule check prevent duplicate schedule rows. Previously approved loans are not silently recalculated/backfilled.

**Rounding example:** 1,000 cents over 3 collection days → 333, 333, 334 cents. Sum remains exactly 1,000.

Overdue is based on due date before shop-local today and positive outstanding. It can be presented as `OVERDUE` at read time; no daily cron job is required. Missed installments keep their original due dates and unpaid balances. There is no fake arrears installment or automatic due-date movement.

## Part 9 – Payment system

Admin and Collector use `POST /api/payments`; `loanId` determines the customer, so the client does not choose an unrelated customer. The service checks that the loan is `APPROVED`, loads its customer, enforces Collector assignment/active status where applicable, and validates positive safe integer cents.

Allocation reads installments with positive balance in `(dueDate, installmentNumber)` order. For each one it allocates at most the outstanding amount, conditionally updates old balance/status in the session, and records the allocation snapshot in the payment. `PENDING` becomes `PARTIAL` or `PAID`; overdue status is derived for reads.

**Partial example:**

```text
Installment 1 outstanding Rs 500; pay Rs 300
  → installment 1 gets Rs 300; outstanding Rs 200; PARTIAL
Next payment Rs 400
  → Rs 200 completes installment 1
  → remaining Rs 200 is applied to installment 2
```

Overpayment is rejected when payment is greater than total outstanding. If any amount remains unallocated, the transaction fails; it is never silently discarded.

### Financial safety

- `amountCents` and allocation amounts are safe integer cents; schema requires positive values.
- Payment reference is generated as `DJ-PAY-<UUID>` and is unique.
- Client must send an 8–128-character safe `idempotencyKey`; unique DB index prevents duplicate submission.
- A repeated identical request by the same creator returns the existing payment; different data with the same key returns conflict.
- MongoDB transaction wraps installment mutations, immutable Payment insert and outbox enqueue. Unsupported transactions return a clear service error, with no non-transactional fallback.
- Conditional installment updates detect stale balances; a Collector assignment lock/version increment helps serialize assignment changes against payment capture.
- No normal update/delete payment endpoint exists.

## Part 10 – Collector management and ownership

Admin creates collectors through `/api/collectors` with name, unique email, phone, employee reference and password. Password is bcrypt-hashed and response omits authentication fields. Profile edit route only accepts profile identity fields; role cannot be set by request.

Customer assignment is a single `Customer.assignedCollector` reference. Admin can assign/reassign multiple active customers and remove assignments via a transaction. Inactive collectors cannot receive new assignments. Reassignment does not alter loans, schedules, or historical payments.

Collector access is checked **on the backend**:

- `/api/collector/*` starts with auth + Collector-role middleware.
- Customer list/detail queries filter by the current user ID and `isActive:true`.
- Customer/loan payment-history endpoints re-check assignment and filter to payments attributed to that collector.
- Payment creation rechecks active customer and assignment within the transaction.
- Receipt/agreement document access has additional current-assignment and ownership checks.
- Admin-only settings, loan approval, and collector management remain inaccessible to collectors.

**Limitation:** current assignment is a single field, so the application cannot show a full previous-assignment timeline. Payment attribution (`Payment.collector`) does preserve who recorded a collector payment.

## Part 11 – PDFs, email and notifications

`pdfService.js` uses PDFKit:

- Loan agreement: saved loan financial snapshot, customer details, saved installment dates/amounts, business header and signature lines.
- Payment receipt: saved payment reference/date/method/amount, customer and loan info, saved allocation breakdown, remaining balance and collector.
- Reports: report controller maps actual report data to PDF headings, summaries and rows.

Protected endpoints:

- `GET /api/loans/:loanId/agreement.pdf`
- `GET /api/payments/:paymentId/receipt.pdf`
- `GET /api/reports/{daily|monthly|loans|overdue|collectors}.pdf`

PDF responses use `application/pdf`, attachment disposition and `private, no-store`. No CSV export exists. Overdue PDF export is capped to 1,000 rows.

`emailService.js` uses Nodemailer and environment-only SMTP configuration. Reset emails and post-approval/payment confirmations are implemented in code, but actual delivery requires correct SMTP settings and a test mailbox.

### Outbox sequence

```text
DB transaction: save loan/payment + outbox event → commit
                                      │
                                      ▼
                         attempt email delivery
                         ├─ success → SENT
                         └─ failure → FAILED + safe reason
                                      │
                              Admin retries in Reports
```

Outbox dedupe keys are unique and tied to loan/payment. A 5-minute processing lease helps prevent simultaneous retries. A stable Message-ID reduces duplicates. Exactly-once email delivery is impossible to guarantee if a mail provider accepts a message just before the process crashes before recording `SENT`.

Customer email delivery requires the stored `emailVerified` flag to be true. In this application an Admin sets that flag; the system does not prove ownership with a separate verification link.

## Part 12 – Dashboards and reports

### Admin dashboard

`AdminDashboardPage.jsx` now loads:

- customer total via `GET /api/customers?page=1&limit=1&status=all`;
- recent payments via `GET /api/payments?page=1&limit=5`;
- approved-loan/collection/outstanding summary via `GET /api/reports/loans`;
- shop-local current-month/weekly collection data via `GET /api/reports/monthly`.

It uses saved API results only, shows loading/error/retry/empty states, and has a refresh button. “Approved loans” is the label because fully repaid loans remain in `APPROVED` status; it is not a count of only loans with a positive balance.

### Collector dashboard

`GET /api/collector/dashboard` returns only active customers currently assigned to the signed-in collector. Summary: assigned count, today's scheduled, today's collected (collector-attributed receipts), today's remaining, overdue count and overdue cents. It returns due-today and overdue installments. Client has a refresh event after successful Collector payment.

### Admin reports

| Report | What it calculates |
|---|---|
| Daily | Actual payment receipts for shop-local date; payment-method and collector totals; outstanding scheduled and overdue installment balances. |
| Monthly | Actual receipts in a selected shop-calendar month; day/method/collector breakdowns; scheduled/overdue balances; also the last-seven-shop-days breakdown used by dashboard. |
| Loans | Counts by loan status, principal issued, expected repayment, collected amount and remaining balance. Loan date filters use shop-local creation-date boundaries; payment totals can be filtered by payment date. |
| Overdue | Installments due before the selected/as-of date with positive outstanding, grouped per customer+loan; paginated. |
| Collector performance | Current assigned active customer counts; saved collector-attributed receipts total/today/month; current assigned outstanding. |

All report routes and PDF exports are Admin-only. They use payment records for collections and installment balances for scheduled/overdue amounts. The current report service calculates remaining loan balance as saved approved repayment less all-time payments; this agrees with installment totals when the saved schedule/payment records are consistent.

**Documentation mismatch to be aware of:** `frontend/README.md` describes loan-report remaining balance as current installment balances, but the current `backend/services/reportService.js` computes total repayment minus all-time paid amounts. Present the implementation behavior as source of truth.

## Part 13 – Testing

Both packages use Node's built-in `node:test` runner (`npm test`). Backend tests use Supertest to exercise Express routes and Sinon to stub models/services; calculation/calendar/report/PDF helper tests exercise pure logic or mocked dependencies. Frontend tests are Node tests for pure calculation/state helpers and API service request construction.

### Important backend test coverage

| File | Focus |
|---|---|
| `backend/test/auth.test.js` | Login cookie, safe `/me`, origin checks, logout/session revocation, generic reset response, token consumption, role/rate-limit errors. |
| `backend/test/loanCalculations.test.js` | Exact integer-cent formula, rounding and accepted ranges. |
| `backend/test/installmentSchedule.test.js` | 3/6/12-month terms, working days/holidays, timezone, leap/year boundaries, duplicate prevention, exact totals. |
| `backend/test/loans.test.js` | Create/approve/reject, default/custom rates, immutable snapshots, validation and rollback. |
| `backend/test/payments.test.js` | Oldest-first allocation, partial/multi-installment, idempotency, overpayment, transaction and concurrency safeguards, histories/authorization. |
| `backend/test/collectors.test.js` | Collector creation/assignment, search/dashboard isolation, payment-history ownership and deactivation. |
| `backend/test/installments.test.js` | Today/overdue/schedule endpoints, status/date and auth. |
| `backend/test/reports.test.js` | `reportService.test.js` covers daily/monthly/loan/overdue aggregation shapes and totals. |
| `backend/test/pdfService.test.js`, `notifications.test.js`, `emailService.test.js` | PDF content builders, outbox dedupe/failure, SMTP/reset email behavior with mocks. |
| `backend/test/shopCalendar.test.js`, `shopSettings.test.js` | Civil dates, timezone, holidays, weekday configuration and Admin settings. |

### Important frontend test coverage

`frontend/test/loanCalculations.test.js`, `paymentCalculations.test.js`, `shopCalendar.test.js`, `customerListState.test.js`, `reportService.test.js`, and `adminDashboardUtils.test.js` cover arithmetic, preview, date handling, pagination state, API calls and dashboard weekly dates.

### Commands (PowerShell)

```powershell
Set-Location .\backend
npm test

Set-Location ..\frontend
npm test
npm run lint
npm run build
```

Latest verified counts for the inspected source: backend **128 tests passed, 0 failed**; frontend **20 passed, 0 failed**; ESLint/build passed.

**Not covered by these automated suites:** real Atlas replica-set transactions, real SMTP delivery, live browser end-to-end flows/component rendering, production HTTPS/CORS cookie behavior, restore drills, and deployment.

## Part 14 – Deployment and environment

### Development commands

```powershell
Set-Location .\backend
npm run dev

Set-Location ..\frontend
npm run dev
```

Backend `dev` uses nodemon; Vite serves frontend (normally on port 5173); backend defaults to port 5000. They run in separate terminals.

### Environment variable names (never publish their values)

- Backend: `PORT`, `MONGODB_URI`, `JWT_SECRET`, `NODE_ENV`, `CLIENT_URL`, `FRONTEND_URL`, cookie same-site setting, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`, and one-time `ADMIN_*` seed/update values.
- Frontend: `VITE_API_BASE_URL`.

`JWT_SECRET` is required to be at least 32 bytes. Keep all backend secrets in a local ignored `.env` or production secret manager. Never place MongoDB/JWT/SMTP secrets in a `VITE_*` variable: those are bundled into browser code.

### Production preparation—not completed deployment

- Use a transaction-capable MongoDB Atlas replica set/mongos and least-privilege DB user.
- Use HTTPS for frontend and API; configure exact credentialed CORS origin.
- Set production cookie settings deliberately (`SameSite=None` requires `Secure` for cross-site hosting).
- Build frontend with production `VITE_API_BASE_URL`; publish `frontend/dist` with SPA fallback to `index.html`.
- Start backend with `npm start`; configure host health-check, logging, secret management and backups.
- Test SMTP using a controlled mailbox; test backup restore in staging.

There is no Docker/Compose or hosting-provider config in the project root. README contains deployment guidance, but no production hosting was carried out.

> **Simple Sinhala:** Development eke Vite saha Express terminal dekaka run wenawa. Production walata HTTPS, Atlas transactions, secrets manager, correct CORS/cookie config, SMTP testing saha backups one. Me repo eka deploy karala naha.

## Part 15 – 100 interview questions and short answers

Each answer has a simple English response and a Romanized Sinhala cue. Make the answer your own; do not memorize blindly.

### 1. Project overview

1. **What does the project do?**  
   **EN:** It manages jewelers' customer loans, working-day installments, payments, collectors and reports.  
   **SI:** Jewelers laage loans, collection dates, payments saha collectors manage karana system ekak.
2. **What problem does it solve?**  
   **EN:** It keeps repayment and collection records organized instead of relying only on manual ledgers.  
   **SI:** Manual ledger walin wena confusion adu karala records ekama thanaka thiyenawa.
3. **Who uses it?**  
   **EN:** Admins manage the business; collectors work only with their assigned customers.  
   **SI:** Admin business eka manage karanawa; collector ta assign karapu customers witharai.
4. **What is one important benefit?**  
   **EN:** A payment is allocated consistently to the oldest outstanding installment.  
   **SI:** Payment eka palaweni parana outstanding installment ekata yanne.
5. **What is one limitation?**  
   **EN:** Production deployment and real SMTP delivery still need configuration and testing.  
   **SI:** Production deploy saha real email delivery thama setup/test karanna one.

### 2. MERN stack

6. **What does MERN stand for?**  
   **EN:** MongoDB, Express, React and Node.js.  
   **SI:** Database MongoDB, backend Express/Node, frontend React.
7. **How do frontend and backend communicate?**  
   **EN:** React calls JSON APIs through Axios; Express responds with JSON or PDFs.  
   **SI:** React Axios walin API call karanawa; Express JSON/PDF response denawa.
8. **Where does the request flow begin?**  
   **EN:** A page event calls a service in `frontend/src/services`.  
   **SI:** Button/form event eka service file ekak haraha request patan gannawa.
9. **Why are the two applications separate?**  
   **EN:** UI code and server/data/security code have different responsibilities and can be run/deployed separately.  
   **SI:** UI saha database/security responsibilities wenama nisa folders/apps dekakata bedala.
10. **Where are business rules kept?**  
    **EN:** Important rules are in backend services and model constraints, not only in React.  
    **SI:** Important rules backend service/model eke; frontend validation eka witharak trust karanne naha.

### 3. React

11. **What is a React component in this app?**  
    **EN:** A reusable UI function, for example `AdminDashboardPage` or `PasswordField`.  
    **SI:** UI eka hadana function ekak; `PasswordField` wage reuse karanna puluwan.
12. **What does `useState` do here?**  
    **EN:** It stores changing UI data such as form fields, loading state and fetched rows.  
    **SI:** Form values, loading, data wage change wena values thiyagannawa.
13. **What does `useEffect` do here?**  
    **EN:** It loads API data when a page opens or its dependencies change.  
    **SI:** Page eka open/filter change unama API data load karanawa.
14. **Why is Context used?**  
    **EN:** `AuthContext` shares the current user and login/logout methods across routes.  
    **SI:** Auth data page ekin page ekata props pass nokara share karanawa.
15. **How are routes protected?**  
    **EN:** `RequireAuth` and `RequireRole` guard routes; backend authorization still enforces access.  
    **SI:** Frontend route hide/redirect karanawa, habai backend ekath role eka check karanawa.

### 4. JavaScript

16. **Why use `async`/`await`?**  
    **EN:** It makes API and database promise flows easier to read while preserving asynchronous behavior.  
    **SI:** Async request code kiyawanna lesi wenawa; wait wenna blocking karanne naha.
17. **Where is `Promise.all` useful?**  
    **EN:** The Admin dashboard loads independent customer, payment and report requests together.  
    **SI:** Independent API calls ekama welawe request karala loading time adu karanawa.
18. **Why use `BigInt` for money?**  
    **EN:** Integer multiplication/division avoids floating-point rounding errors in cents.  
    **SI:** Rupees decimal floating errors nathiwa cents exact calculate karanawa.
19. **What is a controlled input?**  
    **EN:** React state is the input's value and `onChange` updates that state.  
    **SI:** Input eke value eka React state eken enawa; type karaddi state update wenawa.
20. **Why cancel an old request?**  
    **EN:** An `AbortController` prevents a stale page request from wasting work or overwriting newer results.  
    **SI:** Aluth filter ekak awama parana request eka cancel karala stale result nawathanawa.

### 5. Node.js

21. **What is Node.js used for here?**  
    **EN:** It runs the Express API and backend scripts outside the browser.  
    **SI:** Browser eken pitatha server/API saha scripts run karana runtime eka.
22. **What starts the API?**  
    **EN:** `backend/server.js` loads environment configuration, starts `app`, and connects Mongoose.  
    **SI:** `server.js` dotenv load karala Express start karanawa, DB connect karanawa.
23. **Why use environment variables?**  
    **EN:** Deployment-specific settings and credentials stay outside source code.  
    **SI:** Secrets/source code athule nathuwa environment eke thiyaganna.
24. **What does nodemon do?**  
    **EN:** The backend `dev` script restarts the server when source changes.  
    **SI:** Development eke code change unama server eka auto restart wenawa.
25. **What is a Node limitation to mention?**  
    **EN:** This server logs MongoDB connection failure but still has already started listening.  
    **SI:** DB connect failure unath listener start wela thiyenna puluwan; readiness improvement one.

### 6. Express.js

26. **What is middleware?**  
    **EN:** A function that runs during the request pipeline, such as auth or validation.  
    **SI:** Route handler ekata kalin request eka check/process karana function ekak.
27. **What does a route do?**  
    **EN:** It maps a method/path to validation, middleware and a controller.  
    **SI:** `POST /api/payments` wage URL ekak correct controller ekata map karanawa.
28. **How is request validation done?**  
    **EN:** `express-validator` checks fields and `validateRequest` returns structured errors.  
    **SI:** Fields validate karala invalid nam 400 saha field error list ekak denawa.
29. **How are unknown routes handled?**  
    **EN:** `notFoundHandler` returns a 404 through the shared error handler.  
    **SI:** Nathi endpoint ekak 404 response ekak gannawa.
30. **How is CORS configured?**  
    **EN:** `app.js` allows the configured client origin and credentials.  
    **SI:** Configured frontend origin ekata cookie ekka API call allow karanawa.

### 7. MongoDB

31. **Why MongoDB here?**  
    **EN:** It stores customers, loans, schedules and payments as documents with references and embedded allocation details.  
    **SI:** Business records documents widiyata store karala references/embed data use karanawa.
32. **What is an ObjectId reference?**  
    **EN:** A field stores another document's ID, such as `Loan.customer`.  
    **SI:** Customer document ID eka loan record eke save karala relation hadanawa.
33. **Why does the project need replica-set transactions?**  
    **EN:** Approval and payment must either commit all related writes or none.  
    **SI:** Installment update saha payment save dekama success wenna one, nathnam dekama rollback.
34. **What does a unique index protect?**  
    **EN:** It prevents duplicate values such as NIC, payment reference or idempotency key at the database layer.  
    **SI:** Application check eka miss unath DB duplicate value block karanawa.
35. **What is the difference between MongoDB and Mongoose?**  
    **EN:** MongoDB is the database; Mongoose is the Node library that defines schemas and performs model operations.  
    **SI:** MongoDB data store eka; Mongoose Node code eken schema/query manage karanawa.

### 8. Mongoose

36. **What is a Mongoose model?**  
    **EN:** A model such as `Payment` represents a collection and provides validated query/write methods.  
    **SI:** `Payment` model eka payment collection ekata code interface eka.
37. **What does `populate` do?**  
    **EN:** It reads referenced documents for display, for example a payment's customer and loan.  
    **SI:** ID ekak witharak nemei, reference wela thiyena customer/loan details load karanawa.
38. **What does `select: false` mean?**  
    **EN:** Sensitive fields such as password hashes are omitted from normal queries unless explicitly requested.  
    **SI:** Normal query walin password hash wage field automatically enne naha.
39. **Why are some loan fields immutable?**  
    **EN:** Approved principal/rate/repayment snapshots must not be silently rewritten.  
    **SI:** Approval passe original terms maru wenna bari widiyata protect karanawa.
40. **Do schema validators replace route validation?**  
    **EN:** No; route validation gives clear API feedback, while schema/index constraints protect stored data.  
    **SI:** Dekama one: route userta error kiyanna, schema DB data protect karanna.

### 9. REST APIs

41. **Give one read endpoint.**  
    **EN:** `GET /api/collector/dashboard` reads the signed-in collector's summary.  
    **SI:** Login wela inne collector ge dashboard data GET karanawa.
42. **Give one create endpoint.**  
    **EN:** `POST /api/payments` records a payment; it is not a generic CRUD update.  
    **SI:** Payment create karana endpoint eka POST; financial record edit endpoint ekak naha.
43. **How does pagination work?**  
    **EN:** List endpoints accept page/limit and return rows plus total-count/page metadata.  
    **SI:** Large list eka pages walata bedala total pages/count return karanawa.
44. **What is a consistent error response?**  
    **EN:** It contains `status: "error"` and a safe message; validation can include field errors.  
    **SI:** Error response shape eka consistent; invalid fields list ekakuth thiyenna puluwan.
45. **Does `/api/health` prove DB health?**  
    **EN:** No. It proves the Express health route answered, not that MongoDB is connected.  
    **SI:** Naha; API alive kiyala witharai, database reachability check karanne naha.

### 10. Authentication

46. **How are passwords stored?**  
    **EN:** Bcryptjs hashes them with 12 rounds; the raw password is not stored.  
    **SI:** Password eka bcrypt hash karala save karanawa, plain text nemei.
47. **What is the JWT used for?**  
    **EN:** It carries a signed user subject and session version for a short-lived session.  
    **SI:** Signed token eka user/session identify karanawa, 15-minute expiry thiyenawa.
48. **Why an HTTP-only cookie?**  
    **EN:** Browser JavaScript cannot directly read it; the browser sends it with credentialed requests.  
    **SI:** JavaScript walin cookie eka read karanna bari; browser API request ekata yawana.
49. **How is reset token secured?**  
    **EN:** The random raw token is emailed; only its SHA-256 hash and expiry are stored, and it is consumed once.  
    **SI:** Raw token email karanawa; DB eke hash eka witharai, use karapu passe remove karanawa.
50. **Can anyone register?**  
    **EN:** No. There is no public registration route; an Admin is seeded privately and collectors are Admin-created.  
    **SI:** Public signup naha; first admin seed karanawa, collectors Admin create karanawa.

### 11. Authorization

51. **Authentication vs authorization?**  
    **EN:** Authentication proves who the user is; authorization checks what that user may do.  
    **SI:** Authn kenekda kiyala; authz e userta mokakda karanna puluwan kiyala.
52. **How are Admin and Collector separated?**  
    **EN:** `authorizeRoles` protects endpoints; React also routes each role to separate pages.  
    **SI:** Backend role middleware saha frontend route guards roles wen karanawa.
53. **How does a collector get customer access?**  
    **EN:** Server queries require `assignedCollector` to match the current user and customer to be active.  
    **SI:** Current user ID assignment ekata match wenna one, customer active wenna one.
54. **What happens when a collector is deactivated?**  
    **EN:** `isActive` blocks login/requests and `tokenVersion` increment revokes current sessions.  
    **SI:** Account inactive karala token version wenas karanawa; old session invalid.
55. **Is hiding an Admin button enough security?**  
    **EN:** No; every sensitive backend route also checks the role and ownership.  
    **SI:** Naha; UI hide karala madi, backend eka check karanna one.

### 12. Database relationships

56. **How does a loan relate to a customer?**  
    **EN:** A loan stores a required immutable `customer` ObjectId reference.  
    **SI:** Loan eka customer ID reference ekak immutable widiyata thiyagannawa.
57. **How does an installment relate to a loan?**  
    **EN:** Each installment stores both loan and customer IDs for lookups.  
    **SI:** Installment eke loan ID saha customer ID dekama thiyenawa.
58. **Where are allocations stored?**  
    **EN:** As immutable embedded subdocuments in `Payment`, each referencing its installment.  
    **SI:** Separate table ekaka nemei, payment document eke allocation list ekak.
59. **How is a collector assignment stored?**  
    **EN:** Current assignment is `Customer.assignedCollector`; no assignment-history collection exists.  
    **SI:** Danata assigned collector ID customer eke; palamu/kalin history naha.
60. **What does `NotificationOutbox` reference?**  
    **EN:** It references the customer and the related loan or payment event.  
    **SI:** Email event eka customer ekata saha adala loan/payment ekata link karanawa.

### 13. Loan calculations

61. **What is flat monthly interest here?**  
    **EN:** Interest uses the original principal for each month, not a declining balance.  
    **SI:** Hama masema original principal eka base karala interest calculate karanawa.
62. **What is a basis point?**  
    **EN:** 100 basis points equal 1%; 700 bps equals 7.00%.  
    **SI:** 100 bps = 1%; 700 bps = 7%.
63. **Give the Rs 10,000, 3-month example.**  
    **EN:** At 7% monthly, interest is Rs 2,100 and repayment is Rs 12,100.  
    **SI:** 7% × mas 3 nisa interest Rs 2,100; total Rs 12,100.
64. **Why save the rate on each loan?**  
    **EN:** It is an immutable financial snapshot, so changing the default affects future loans only.  
    **SI:** Loan eke rate snapshot eka save; default change unata parana loan eka maru wenne naha.
65. **What durations are accepted?**  
    **EN:** 3, 6 and 12 months, validated in both frontend and backend.  
    **SI:** Months 3, 6, 12 witharai accept karanne.

### 14. Payment allocation

66. **Which installment receives payment first?**  
    **EN:** Earliest due date, then lowest installment number.  
    **SI:** Parana due date eka palaweni; date equal nam installment number adu eka.
67. **What happens to a partial payment?**  
    **EN:** It reduces that installment's outstanding balance and marks it `PARTIAL`.  
    **SI:** E installment ekema balance adu wela status eka PARTIAL wenawa.
68. **Can one payment cover multiple installments?**  
    **EN:** Yes; after paying the oldest outstanding amount, remainder continues in order.  
    **SI:** Ow; palaweni eka iwara karala ithiri amount eka next ekata yanawa.
69. **How is a duplicate submit prevented?**  
    **EN:** The unique idempotency key returns the saved payment for an identical retry.  
    **SI:** Same key/same data nam duplicate payment ekak nathuwa saved result enawa.
70. **What prevents overpayment?**  
    **EN:** The service compares payment cents with all outstanding installments inside a transaction.  
    **SI:** Transaction athule total outstanding balala eeta wada payment reject karanawa.

### 15. Transactions

71. **What is a transaction?**  
    **EN:** A group of DB writes commits together or rolls back together.  
    **SI:** DB writes tikama ekama unit ekak; success dekama, failure dekama rollback.
72. **Which flows need it?**  
    **EN:** Loan approval plus schedule/outbox and payment plus allocations/outbox.  
    **SI:** Loan approve+schedule; payment+allocations+outbox transaction walin.
73. **What if MongoDB lacks transaction support?**  
    **EN:** The operation fails safely with a clear 503; there is no non-transactional fallback.  
    **SI:** Transaction support nathnam 503 error; unsafe fallback ekak naha.
74. **How are stale installment balances detected?**  
    **EN:** Updates include old balance/status values; if they no longer match, the transaction aborts.  
    **SI:** Update ekata kalin balance match nathnam abort karala double allocation nawathanawa.
75. **Why not delete a payment?**  
    **EN:** It is an immutable financial record linked to allocations and audit-relevant references.  
    **SI:** Payment eka financial history ekak; delete/edit kaloth balance/audit waradi wenna puluwan.

### 16. Security

76. **Where should secrets live?**  
    **EN:** Backend environment/secret manager only, never source code or `VITE_*` variables.  
    **SI:** Backend secret manager eke; frontend bundle ekata secrets danna epa.
77. **What protects cookie-authenticated writes?**  
    **EN:** Exact CORS origin, trusted-origin/Fetch Metadata checks and SameSite cookie settings.  
    **SI:** Origin checks saha SameSite cookie CSRF risk adu karanawa.
78. **How are password/reset fields hidden?**  
    **EN:** `select:false` and safe user serialization prevent normal API responses exposing them.  
    **SI:** Normal query/JSON response walin sensitive auth fields yanne naha.
79. **Why generic login/reset errors?**  
    **EN:** They avoid revealing whether a particular email account exists.  
    **SI:** Email account ekak thiyenawada kiyala attacker ta reveal nokaranna.
80. **What is one security improvement for scale?**  
    **EN:** Replace the in-memory rate-limit store with a shared store for multiple API instances.  
    **SI:** Server instances godak nam shared rate-limit storage ekak use karanna.

### 17. Testing

81. **What test runner is used?**  
    **EN:** Node's built-in `node:test` in both packages.  
    **SI:** Package dekema Node test runner eka.
82. **What does Supertest test?**  
    **EN:** It sends HTTP requests to the Express app in tests without a live browser.  
    **SI:** Express app ekata test HTTP request yawala response verify karanawa.
83. **What does Sinon do?**  
    **EN:** It stubs model/service methods so tests use isolated fixtures, not real customer data.  
    **SI:** Real DB/customer data use nokara model calls mock/stub karanawa.
84. **Are React interactions tested?**  
    **EN:** Current frontend tests cover pure helpers and API calls, not full rendered component flows.  
    **SI:** React page click-through component tests danata naha; pure logic tests thiyenawa.
85. **What must be tested manually?**  
    **EN:** Real replica-set transactions, actual SMTP, browser role workflows and production cookie/CORS behavior.  
    **SI:** Live Atlas, SMTP, roles saha production HTTPS cookies manual test karanna.

### 18. Deployment

86. **Development vs production?**  
    **EN:** Development uses Vite and nodemon; production serves built static assets and runs Node with production secrets.  
    **SI:** Dev hot reload; production build saha secure hosted backend.
87. **What is `VITE_API_BASE_URL`?**  
    **EN:** The frontend build-time API base URL; it must contain no secret.  
    **SI:** Frontend API URL eka; secret values meken yawan epa.
88. **Why must Atlas support transactions?**  
    **EN:** Financial write flows depend on atomic sessions.  
    **SI:** Payments/installment updates atomic karanna replica-set transactions one.
89. **What does `npm run build` create?**  
    **EN:** Vite production assets in `frontend/dist`, which should be hosted with SPA fallback.  
    **SI:** Static frontend files hadanawa; route fallback `index.html` one.
90. **Is deployment already complete?**  
    **EN:** No hosting config or production deployment is present; README is preparation guidance.  
    **SI:** Naha; hosting/deploy karala naha, instructions witharai thiyenne.

### 19. Challenges and solutions

91. **How did you avoid money precision bugs?**  
    **EN:** Parse decimal text to integer cents and calculate with `BigInt`.  
    **SI:** Decimal text cents walata convert karala BigInt use karanawa.
92. **How do you prevent duplicate payment on retry?**  
    **EN:** Unique idempotency key plus comparison of the original request.  
    **SI:** Unique key saha request details compare karanawa.
93. **How do date-only due dates avoid timezone shifts?**  
    **EN:** Store `YYYY-MM-DD` strings and use shop timezone to derive today's date.  
    **SI:** Date string widiyata store karala Colombo/shop timezone eken compare karanawa.
94. **How can SMTP fail without losing payment?**  
    **EN:** Commit an outbox event with the transaction, then send after commit and allow retry.  
    **SI:** Payment commit unata passe email yawanawa; fail unoth outbox retry karanawa.
95. **How do you stop cross-collector access?**  
    **EN:** Backend queries and payment writes verify current assignment and collector identity.  
    **SI:** Backend eka assignment/user ID check karanawa; frontend hide karana eka witharak nemei.

### 20. Future improvements

96. **What would you add for assignment history?**  
    **EN:** A dedicated append-only assignment audit collection with actor and effective dates.  
    **SI:** Reassign karana hama welawema history record ekak save karanna.
97. **What would you add for better monitoring?**  
    **EN:** DB readiness health check, structured logs, alerts and request correlation IDs.  
    **SI:** DB health, structured logs saha errors walata alerts add karanna.
98. **How can reports scale to large data?**  
    **EN:** Add tested aggregation indexes, server-side pagination/export streaming and report benchmarks.  
    **SI:** Index, pagination saha large export performance test karanna.
99. **What frontend testing improvement is useful?**  
    **EN:** Add a DOM/component test harness for login, payment forms and role navigation.  
    **SI:** React UI click/form flows test karana component test setup ekak add karanna.
100. **What delivery improvement comes next?**  
     **EN:** Deploy to staging, test Atlas transactions and SMTP, then verify backup restore before production.  
     **SI:** Mul staging deploy karala DB/email/backup restore verify karala passe production yanna.

## Part 16 – 10–15 minute live demonstration script

Use a staging/demo database with safe records. Do not expose a real customer's NIC/contact details on a shared screen. Do not demonstrate by using production credentials or performing a real payment.

| Time | Action | Simple words to say |
|---|---|---|
| 0:00–1:00 | Introduce project and roles. | “This is a MERN loan and daily-collection system. Admin manages loans and assignments; collectors see only their assigned active customers.” |
| 1:00–2:30 | Open Admin dashboard. Show customer/approved-loan cards, outstanding, seven-day chart, recent payments. | “These values come from the API and saved records. If there are no payments, the chart and payment list show an honest empty state.” |
| 2:30–4:00 | Customer directory: search, pagination, create/edit a test customer. | “NIC and phone are normalized; the backend validates them and enforces a unique NIC.” Avoid showing real identity details. |
| 4:00–6:00 | Loan management: select demo customer, show 3/6/12 month terms and interest preview, create pending loan. | “The rate is stored in basis points; principal, interest and repayment are saved as integer cents.” |
| 6:00–7:30 | Approve pending loan and open details/schedule. | “Approval creates working-day installments inside a transaction. Holidays are skipped and the last cents are adjusted so totals match.” |
| 7:30–9:00 | Record a small test payment, preview oldest-first allocation, inspect updated balance/history. | “The backend allocates the oldest outstanding installment first. The same idempotency key protects a retry from duplicating the payment.” |
| 9:00–10:00 | Download agreement and receipt PDFs. | “The documents use the saved financial snapshot and saved allocations, not newly recalculated terms.” |
| 10:00–11:30 | Collector management: show/create demo collector, assign a demo customer. | “Assignment is stored on the customer; only active collectors receive new assignments.” |
| 11:30–13:00 | Sign into a demo Collector, show dashboard/customer/payment access. | “The backend filters by my user ID and current assignment. Changing the URL cannot grant access to another collector's customers.” |
| 13:00–14:00 | Admin reports, select monthly/overdue/performance and export one PDF. | “Reports aggregate saved payments and installment balances and are Admin-only.” |
| 14:00–15:00 | Explain architecture/security/testing and close. | “The browser calls Axios services; Express validates and authorizes; services apply rules; Mongoose persists to MongoDB. Automated tests use mocks, so I separately plan staging verification.” |

If staging SMTP is not configured, show the outbox failure/retry state and explain it; do not claim a customer email was delivered.

## Part 17 – Actual technical challenges and how the project handles them

| # | Challenge | Current implementation / file | Interview explanation |
|---:|---|---|---|
| 1 | Floating-point money rounding | `backend/services/loanCalculations.js`, `paymentService.js`; integer cents and `BigInt`. | “I store cents, not decimal rupees.” |
| 2 | Flat-interest rounding | Same calculation service; `+5000n` before division. | “Half-cent amounts round half-up deterministically.” |
| 3 | Default rate changing old loans | `Loan` immutable financial fields and snapshot values. | “New settings affect new loans; saved agreements remain stable.” |
| 4 | Unsafe user-entered principal | Route validation plus `parsePrincipalCents`. | “I parse decimal text, reject precision/range errors before writing.” |
| 5 | No configured workdays | `buildInstallments` in `installmentSchedule.js`. | “The system rejects approval; it never guesses Monday–Friday.” |
| 6 | Holidays/month boundaries/leap years | `shopCalendar.js`, date-only strings and calendar tests. | “Dates use civil-date operations and configured shop timezone.” |
| 7 | Schedule rounding remainder | Schedule quotient/remainder to final installment. | “Installments sum exactly to saved repayment.” |
| 8 | Duplicate schedule on retry | Approval conditional update, existing-schedule check, unique indexes and transaction. | “Approval and schedule creation are atomic and duplicates conflict.” |
| 9 | Missed installments | Outstanding balances remain on original schedule dates; overdue computed from date/balance. | “No fake arrears installment or automatic due-date shift.” |
| 10 | Partial/multi-installment payment | `allocatePayment` oldest-date-first. | “One payment can complete old installments and partially fund the next.” |
| 11 | Overpayment | Compare amount with total outstanding in payment transaction. | “Any amount that cannot be allocated causes full rejection.” |
| 12 | Duplicate client submit | Unique payment idempotency key and request-equivalence check. | “A safe retry returns the saved payment, not a second payment.” |
| 13 | Concurrent allocation | Transaction plus conditional update matching previous balance/status. | “A stale balance does not silently overwrite a concurrent payment.” |
| 14 | Standalone MongoDB limitations | Explicit transaction support error in approval/payment paths. | “Financial safety wins over a non-transactional fallback.” |
| 15 | Collector reassigned during collection | Customer `assignmentVersion` lock increment in transaction. | “The assignment is checked while recording, not only before opening the form.” |
| 16 | Cross-collector data leaks | Collector controllers/services and document/payment ownership filters. | “Every backend query re-checks current assignment and actor identity.” |
| 17 | Deactivated user's old JWT | `tokenVersion` check in `requireAuth`; increment on deactivation/logout/reset. | “Existing cookie becomes invalid without waiting for its expiry.” |
| 18 | Password reset replay/account enumeration | Random one-time token hash/expiry and generic forgot response. | “Raw token is not stored; the reset update consumes it atomically.” |
| 19 | SMTP outage during payment | Transactional outbox plus post-commit dispatch and Admin retry. | “An email failure never rolls back a saved payment.” |
| 20 | Duplicate notification sends | Unique dedupe key, processing lease and stable Message-ID. | “This reduces duplicates, though SMTP cannot guarantee exactly-once.” |
| 21 | Customer identity duplicates | Normalization plus unique NIC index. | “Formatting differences are normalized before duplicate checks.” |
| 22 | Date shifts from UTC conversion | `YYYY-MM-DD` and shop timezone service. | “A date-only due date is not treated as an instant.” |
| 23 | Large lists and filters | Pagination, validated filters and escaped regex search. | “The UI requests bounded pages rather than loading all records.” |
| 24 | Dashboard/report errors or missing records | API loading/error/empty states and explicit dashboard retry. | “No records means an honest zero/empty state; request failures are visible.” |
| 25 | Secrets or auth fields leaking through JSON | `select:false`, `toJSON` transform and explicit serializers. | “Responses expose only public user fields.” |

## Part 18 – Final revision notes

### One-page project summary

**Dilshan Jewelers** is a MERN business system for customer loans and daily collection. The React/Vite frontend provides separate Admin and Collector workspaces. Express exposes validated JSON/PDF APIs. MongoDB/Mongoose stores customers, users, saved loan snapshots, date-only installments, immutable payment records, configuration and notification-outbox events.

The central financial rules are: calculate money in integer cents; calculate flat monthly interest from original principal using basis points; generate collection dates from configured shop working days and holidays; adjust the final installment to exact repayment; allocate payments to the oldest outstanding installment; and use MongoDB transactions for approval/payment writes. Admins control users, customers, loans, settings and reports. Collectors are restricted server-side to current assigned active customers.

Security uses bcrypt, short-lived JWT in an HTTP-only cookie, a DB token-version check, role/ownership middleware, input validation, auth rate limits, origin checks, hashed one-time password-reset tokens, and non-editable payment records. PDFKit generates agreements, receipts and reports. Nodemailer delivery is queued through an outbox after commit; actual delivery needs SMTP configuration.

**Known gaps:** no production deployment/live SMTP proof; standalone MongoDB cannot run required transactions; no assignment history, MFA, customer-facing email verification, CSV reports, or React component-level test suite. `/api/health` does not test MongoDB readiness. Do not claim these are implemented.

### 1-minute introduction

> “I built Dilshan Jewelers, a MERN loan and daily collection management system. Admins manage customers, loan approvals, working-day calendars, collectors and reports; collectors work only with their assigned active customers. I used integer cents and basis points for accurate loan calculations, and MongoDB transactions plus idempotency for payment allocation. The frontend is React with role-protected routes, and the backend is Express/Mongoose. I have automated tests for business rules and authorization, while real Atlas transaction, SMTP and deployment testing remain separate steps.”

### 3-minute explanation

1. **Problem and roles:** Manual ledgers make due dates, payments and collector assignments hard to track. Admin and Collector workspaces separate duties.
2. **Architecture:** React page → Axios service → Express route/middleware → controller/service → Mongoose model → MongoDB.
3. **Loan:** Admin creates a pending loan. Formula uses original principal, monthly basis-point rate and duration; financial values are saved as immutable cents.
4. **Schedule:** Approval uses the shop timezone/calendar; holidays are excluded; installment cents add exactly to repayment. Approval and schedule use a transaction.
5. **Payment:** The server verifies loan/assignment, allocates oldest-first, prevents overpayment and saves payment/allocation/outbox atomically. Idempotency handles retries.
6. **Security:** Bcrypt, HTTP-only JWT cookie, token-version revocation, role and ownership checks, validators and rate limiting.
7. **Honest limitation:** Tests use mocked dependencies; Atlas replica-set, SMTP and production hosting must still be verified in staging.

### Key formulas and facts to memorize

```text
1 rupee = 100 cents
100 basis points = 1%
rateBps 700 = 7.00%

interestCents =
  floor((principalCents × rateBps × durationMonths + 5,000) / 10,000)

repaymentCents = principalCents + interestCents

installment regular = floor(repaymentCents / collectionDayCount)
final installment = regular + repaymentCents % collectionDayCount
```

Never say that the system compounds interest. Never say installments are monthly-only: the current schedule creates an installment on every configured working day in the term.

### Key endpoints

| Feature | Endpoints |
|---|---|
| Health | `GET /api/health` |
| Auth | `POST /api/auth/login`, `POST /logout`, `GET /me`, `POST /forgot-password`, `POST /reset-password` |
| Customers (Admin) | `GET/POST /api/customers`, `GET/PUT /api/customers/:id` |
| Collector accounts (Admin) | `GET/POST /api/collectors`, `GET/PUT /:id`, `PATCH /:id/status`, `PUT /:id/customers` |
| Collector workspace | `GET /api/collector/dashboard`, `GET /api/collector/customers`, `GET /api/collector/customers/:customerId` |
| Loans (Admin) | `GET/POST /api/loans`, `GET /api/loans/:id`, `POST /:id/approve`, `POST /:id/reject`, `GET /:id/installments` |
| Calendar/installments | `GET /api/installments/today`, `/overdue`, `/customer/:customerId`; settings under `/api/settings/shop*` |
| Payments | `POST/GET /api/payments`, `GET /api/payments/:id`, `/loan/:loanId`, `/customer/:customerId` |
| Reports (Admin) | `GET /api/reports/{daily|monthly|loans|overdue|collectors}` and matching `.pdf` endpoints |
| Documents | `GET /api/loans/:loanId/agreement.pdf`, `GET /api/payments/:paymentId/receipt.pdf` |
| Notifications | `GET /api/notifications`, `POST /api/notifications/:id/retry` |

### Key database models

`User`, `Customer`, `Loan`, `Installment`, `Payment`, `LoanSettings`, `ShopSettings`, `NotificationOutbox`.

### 30 most likely interview questions

Use the corresponding numbered answer in Part 15 for the full short answer:

1. What does the project solve? (Q1–2)
2. Who are its users? (Q3)
3. Explain the MERN request flow. (Q7)
4. Why separate frontend and backend? (Q9)
5. What does `useState` do? (Q12)
6. How does `useEffect` load data? (Q13)
7. How do you protect React routes? (Q15)
8. Why use integer cents? (Q18, Q91)
9. What happens when `POST /api/payments` is called? (Part 2 / Part 4)
10. What is Express middleware? (Q26)
11. What is Mongoose `populate`? (Q37)
12. How are collections related in MongoDB? (Part 5)
13. How does login work? (Part 6)
14. Why use an HTTP-only cookie? (Q48)
15. How does logout/deactivation revoke sessions? (Q54)
16. How do password reset tokens work? (Q49)
17. How is the loan interest calculated? (Q61–63)
18. What are basis points? (Q62)
19. How are working days and holidays applied? (Part 8)
20. How does the final installment rounding work? (Part 8)
21. How does oldest-first allocation work? (Q66)
22. How does idempotency help? (Q69)
23. Why are MongoDB transactions needed? (Q71–74)
24. How do you stop Collector data leaks? (Q53–55)
25. What is the outbox pattern? (Part 11 / Q94)
26. What reports are available? (Part 12)
27. What do the tests verify? (Part 13)
28. What is not tested live? (Q85)
29. What is required for deployment? (Part 14)
30. What would you improve next? (Q96–100)

### Common interview mistakes to avoid

- Do not claim the application is deployed or SMTP is live.
- Do not claim a standalone MongoDB supports the required transactions.
- Do not say there is public signup, payment edit/delete, CSV export, or a customer email verification flow.
- Do not call `APPROVED` loans “active unpaid loans” without checking balance; the model has no closed status.
- Do not describe installments as one per month; they are scheduled on each configured working day in the term.
- Do not say overdue balances are fake arrears records or that dates move automatically.
- Do not suggest the frontend alone protects Collector data.
- Do not show actual secrets, tokens, customer NIC/phone/address, or live payment credentials.
- Do not overstate test coverage: mocked tests are not the same as a live Atlas/SMTP/browser acceptance test.
- If you do not know an answer, explain what the code does and name the file you would inspect.

## Before the interview: personal verification checklist

1. Start frontend/backend with a **staging/demo** database and verify `/api/health`; separately verify the DB connection because health is not DB readiness.
2. Confirm shop working days and timezone before approving a demo loan.
3. Use a test customer/collector and a transaction-capable Atlas/staging replica set.
4. Walk through a small payment and verify the allocation, remaining balance and immutable payment reference.
5. Verify an unauthorized Collector cannot access another Collector's customer/payment via direct API, not only via hidden UI.
6. Verify password reset and outbox with a test mailbox only; do not use a real customer address.
7. Download agreement, receipt and one report PDF; check business identity settings.
8. Run `npm test` in each folder, plus frontend lint/build.
9. Do not mutate production customer/loan/payment records for demonstration.

---

**Final file scope:** this requested guide is the only file created for the interview-preparation task. No application source files were changed for this guide.
