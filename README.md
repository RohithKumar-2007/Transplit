# Transplit — Group Travel Expense Splitter

**Transplit** is a full-stack group travel expense splitting web application designed to help friends organize trips, track shared expenses, compute exact participant balances, and record repayments cleanly.

When a group travels together, different friends pay for accommodation, food, transport, and tickets. Tracking expenses informally quickly becomes confusing and error-prone. Transplit gives each signed-in user a private space to manage their group trips, invite non-account travel friends as trip participants, split costs accurately to the paisa, and settle up with clear transfer suggestions.

> **Important Note on Repayments:** Recording a repayment updates Transplit's ledger only. It does **not** connect to banks or process real UPI/card money transfers.

---

## Core Features

### User Registration, Login & Account Management
- Account creation (`/register`) with full name, email address, password, and password confirmation.
- Login (`/login`) verified against `bcryptjs` hashes with failed-attempt rate limiting (`429 Too Many Requests`).
- Cross-origin HTTP-only JWT cookie authentication (`transplit_token`) persisting safely across browser reloads.
- Server-side session invalidation (`tokenVersion` increment on `POST /api/auth/logout`).
- Account page (`/account`) showing full name, email address, and logout control.
- Protected frontend routes (`/`, `/trips/:id`, `/account`) and public-only auth routes (`/login`, `/register`) with session hydration loading guard.

### Trip Management & User Ownership
- Clean **Your Trips** dashboard (`Manage your trips and split expenses with friends.`) displaying only trips belonging to the signed-in user.
- Simple **Create Trip** form requiring only **Trip Name** (`Destination` optional).
- Trip cards showing trip name, optional destination, participant count, total expenses, and **View Trip**.
- Proper empty state (**Create Your First Trip**) when an account has no trips.
- Strict backend ownership authorization ensuring users cannot view or modify another user's trips, expenses, or repayments.

### Participant Management
- Add friends directly inside a trip (`Add / Remove Friends`) — **participants do not need Transplit accounts**.
- Case-insensitive duplicate participant protection (`409 Conflict`).
- Safe participant removal blocked whenever a friend already appears in saved expenses or repayments.

### Expense Splitting & History
- Clean **Add Expense** form with four core fields: **Expense description**, **Amount (₹)**, **Paid by**, and **Shared by**:
  - **Split equally among everyone** on the trip.
  - **Split among selected participants** (excluding unselected friends).
- Real-time share preview before saving, computed in integer paise (`₹1.00 = 100 paise`) with deterministic remainder distribution (`+1` paisa from index `0` upward).
- Chronological **Expenses** tab showing description, amount, payer, date, and split summary, with search and a clean click-through share breakdown modal.

### Balance Calculations, Settlements & Repayments
- Clean **Balances** tab featuring a responsive **Participant | Paid | Share | Net Balance** table (`Gets back`, `Owes`, `Settled`) with plain-language status definitions.
- Deterministic settlement suggestions displayed as simple sentences (e.g., `Bhavya pays Aarav ₹200.00`):
  - Pairs exact opposite balances first (`+X` / `-X`).
  - Uses bitmask zero-sum subset dynamic programming for up to `14` remaining unmatched non-zero balances (guaranteed minimum transfers in that limit).
  - Falls back deterministically to two-pointer greedy matching above `14` remaining balances while still settling every balance strictly to zero.
- Full and partial **Record Repayment** workflow (`UPI`, `Cash`, `Bank Transfer`, `Other`), tracking `Pending`, `Partially Paid`, and `Paid` status plus chronological repayment history while protecting against concurrent overpayment without mutating original expenses.

*(Note: Backend expense validation/itemized GST math utilities and tests remain preserved internally, while the UI intentionally focuses on the clean core equal and selected-participant splitting workflow.)*

---

## Technology Stack

Verified directly from `frontend/package.json` and `backend/package.json`:

| Layer | Technologies |
|---|---|
| **Frontend** | React (`^19.3.1`), JavaScript (ES Modules), Vite (`^8.4.3`), React Router (`react-router-dom ^7.18.7`), Plain CSS |
| **Backend** | Node.js, Express.js (`^5.3.0`), `bcryptjs` (`^3.0.3`), `jsonwebtoken` (`^9.0.3`), `cookie-parser` (`^1.4.7`), `dotenv` (`^18.0.10`), Nodemon (`^3.1.14` dev) |
| **Database** | MongoDB Atlas, Mongoose (`^9.13.4`) |
| **Quality & Testing** | Node.js built-in test runner (`node --test`), Oxlint (`^1.97.0`), Vite production build |
| **Hosting Infrastructure** | Vercel (Frontend), Render (Backend), MongoDB Atlas (Database) |

---

## Application Architecture

```mermaid
flowchart TD
    U["User (Browser)"] --> FE["React + Vite Frontend (AuthContext + RouteGuards)"]
    FE --> API["Credentialed API Client (src/utils/api.js)"]
    API -->|"HTTPS JSON + HTTP-only Cookie"| MW["Express Middleware (CORS + CSRF Origin Check + cookie-parser)"]
    MW --> RL["Login Rate Limiter"]
    MW --> AUTH["Auth Middleware (JWT + tokenVersion Check)"]
    RL --> AUTHC["Auth Controller (/api/auth)"]
    AUTH --> CTRLS["Trip, Expense & Repayment Controllers (Ownership Verified)"]
    AUTHC --> MOD["Mongoose Models (User, Trip, Expense, Repayment)"]
    CTRLS --> MOD
    MOD --> DB[("MongoDB Atlas (transplit database)")]
```

---

## Project Structure

```text
Transplit/
├── backend/
│   ├── config/
│   │   └── db.js                      # MongoDB Atlas connection helper with error URI redaction
│   ├── controllers/
│   │   ├── authController.js          # Register, login, logout (tokenVersion bump), /me
│   │   ├── tripController.js          # User-owned trip CRUD, participants, expense aggregation
│   │   ├── expenseController.js       # Expense creation, server-side split verification, history
│   │   └── repaymentController.js     # Authoritative repayment validation, pair locks, history
│   ├── middleware/
│   │   ├── authMiddleware.js          # HTTP-only JWT cookie + tokenVersion + ownership helper
│   │   ├── csrfMiddleware.js          # Origin / Referer check on state-changing API requests
│   │   └── rateLimitMiddleware.js     # Failed login brute-force rate limiter & bucket pruning
│   ├── models/
│   │   ├── User.js
│   │   ├── Trip.js
│   │   ├── Expense.js
│   │   └── Repayment.js
│   ├── routes/
│   │   ├── authRoutes.js
│   │   ├── tripRoutes.js
│   │   ├── expenseRoutes.js
│   │   └── repaymentRoutes.js
│   ├── tests/
│   │   ├── testHelper.js              # Isolated transplit_test DB & authenticated HTTP harness
│   │   ├── auth.test.js
│   │   ├── trip.test.js
│   │   ├── expense.test.js
│   │   ├── repayment.test.js
│   │   └── settlementPlanner.test.js
│   ├── utils/
│   │   ├── authTokens.js
│   │   └── settlementPlanner.js
│   ├── .env.example
│   ├── package.json
│   └── server.js
│
├── frontend/
│   ├── public/
│   │   └── favicon.svg
│   ├── src/
│   │   ├── components/
│   │   │   ├── AddExpenseForm.jsx
│   │   │   ├── BalanceDashboard.jsx
│   │   │   ├── CreateTripForm.jsx
│   │   │   ├── ExpenseHistory.jsx
│   │   │   ├── ItemizedBillForm.jsx   # Preserved internal component (hidden from simplified UI)
│   │   │   ├── ParticipantsManager.jsx
│   │   │   ├── RepaymentForm.jsx
│   │   │   ├── RepaymentHistory.jsx
│   │   │   ├── RouteGuards.jsx
│   │   │   ├── Topbar.jsx
│   │   │   └── TripCard.jsx
│   │   ├── context/
│   │   │   ├── AuthContext.jsx
│   │   │   └── authContextInstance.js
│   │   ├── pages/
│   │   │   ├── Account.jsx
│   │   │   ├── Dashboard.jsx
│   │   │   ├── Login.jsx
│   │   │   ├── Register.jsx
│   │   │   └── TripDetails.jsx
│   │   ├── styles/                    # Forest green (#205642/#173F32) & warm cream (#F7F4EC) CSS
│   │   └── utils/                     # Pure integer-paise calculation utilities & API client
│   │       └── __tests__/             # Unit tests for currency, splits, GST, balances, guards
│   ├── .env.example
│   ├── package.json
│   ├── vercel.json                    # SPA fallback rewrite for /login, /register, /account, /trips/:id
│   └── vite.config.js
│
├── .gitignore
└── README.md
```

---

## Core Financial Logic

- **Integer-Paise Precision:** Every currency amount is stored and calculated as integer paise (`₹100.50 = 10050`) checked against `Number.isSafeInteger()`.
- **Equal & Selected-Participant Splitting:** `share = floor(amountPaise / N)`; any remainder paise `r = amountPaise % N` add `+1` paisa deterministically to the first `r` selected participants so shares always sum strictly to `amountPaise`.
- **Net Balances:** `netBalancePaise = totalPaidPaise - totalSharePaise`. Positive = **Gets back**, negative = **Owes**, zero = **Settled**; total net balances across any trip strictly equal zero.
- **Repayments Isolation:** Saved separately in `Repayment` records so repayments reduce remaining transfer obligations without altering original `Expense` amounts or net balances.

---

## Local Setup and Installation

### Prerequisites
- Node.js (`20.19.0+` or `22.12.0+`, matching Vite 8 and Oxlint requirements) and `npm`
- MongoDB Atlas cluster or MongoDB URI
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/RohithKumar-2007/Transplit.git
cd Transplit
```

### 2. Backend Setup

```bash
cd backend
npm install
```

Create `backend/.env` using `backend/.env.example` as a template:

```env
PORT=5000
MONGO_URI=your_mongodb_connection_string
CLIENT_URL=http://localhost:5173
JWT_SECRET=your_random_long_jwt_secret
```

Start the backend server:

```bash
npm run dev
```

Backend runs at `http://localhost:5000`. (`npm start` runs non-watch `node server.js`.)

### 3. Frontend Setup

Open a second terminal:

```bash
cd frontend
npm install
```

Create `frontend/.env` using `frontend/.env.example`:

```env
VITE_API_URL=http://localhost:5000
```

Start Vite:

```bash
npm run dev
```

Frontend runs at `http://localhost:5173`.

---

## Environment Variables

| Variable | Location | Purpose |
|---|---|---|
| `PORT` | Backend (`backend/.env` / Render) | Express HTTP port (`5000` locally, `10000` on Render) |
| `MONGO_URI` | Backend (`backend/.env` / Render) | MongoDB Atlas connection string pointing to `/transplit` (never exposed to browser) |
| `CLIENT_URL` | Backend (`backend/.env` / Render) | Allowed frontend origin(s) for CORS + CSRF origin validation |
| `JWT_SECRET` | Backend (`backend/.env` / Render) | Strong random secret (`>= 16` chars, required in production) for signing JWT session cookies |
| `VITE_API_URL` | Frontend (`frontend/.env` / Vercel) | Base URL of the Express backend API |

---

## API Overview

All protected routes require a valid HTTP-only `transplit_token` cookie (`401` if unauthenticated). State-changing `/api/*` requests also validate `Origin`/`Referer` headers against `CLIENT_URL` (`403` if disallowed), and all trip-scoped routes enforce owner authorization (`403` if not owner).

### Health

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `GET` | `/` | Public | Basic server status text |
| `GET` | `/health` | Public | JSON health check (`{ success: true, status: 'ok' }`) |

### Authentication (`/api/auth`)

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `POST` | `/api/auth/register` | Public | Register a new user, hash password (`bcryptjs`), set HTTP-only session cookie |
| `POST` | `/api/auth/login` | Public (Rate-limited) | Verify email & password, set HTTP-only session cookie |
| `POST` | `/api/auth/logout` | Public | Increment `tokenVersion` server-side (if authenticated) and clear cookie |
| `GET` | `/api/auth/me` | Protected | Return current authenticated user profile |

### Trips & Participants (`/api/trips`)

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `POST` | `/api/trips` | Protected | Create a trip owned by `req.user._id` |
| `GET` | `/api/trips` | Protected | List trips owned by `req.user._id` with aggregated expense totals |
| `GET` | `/api/trips/:id` | Protected (Owner) | Get one owned trip by ID |
| `POST` | `/api/trips/:id/participants` | Protected (Owner) | Add friend to owned trip (case-insensitive unique check) |
| `DELETE` | `/api/trips/:id/participants/:participantId` | Protected (Owner) | Remove friend if not referenced by expenses/repayments |

### Expenses (`/api/trips/:tripId/expenses`)

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `POST` | `/api/trips/:tripId/expenses` | Protected (Owner) | Validate splits server-side and save expense |
| `GET` | `/api/trips/:tripId/expenses` | Protected (Owner) | Retrieve all expenses for owned trip |
| `GET` | `/api/trips/:tripId/expenses/:expenseId` | Protected (Owner) | Retrieve single expense in owned trip |
| `DELETE` | `/api/trips/:tripId/expenses/:expenseId` | Protected (Owner) | Delete expense if trip has no recorded repayments |

### Repayments (`/api/repayments`)

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `POST` | `/api/repayments` | Protected (Owner) | Record partial/full repayment with overpayment & concurrency checks |
| `GET` | `/api/repayments/trip/:tripId` | Protected (Owner) | Retrieve repayment history for owned trip |
| `GET` | `/api/repayments/trip/:tripId/pair/:fromParticipantId/:toParticipantId` | Protected (Owner) | Retrieve repayment summary and logs for one settlement pair |

---

## Authentication, Security & Legacy Data Safety

- **Passwords:** Hashed with `bcryptjs` (`12` salt rounds); never returned in JSON responses.
- **Sessions & Cookies:** Signed JWT stored in HTTP-only cookie `transplit_token` (`SameSite=None; Secure` across separate Render/Vercel HTTPS origins; `SameSite=Lax` locally on HTTP). `POST /api/auth/logout` bumps `user.tokenVersion` in MongoDB to invalidate replayed tokens. Note that `SameSite=None; Secure` requires browsers that permit cross-site cookies across separate domains (`*.vercel.app` and `*.onrender.com`).
- **CSRF Protection:** CORS allows credentials only from the `CLIENT_URL` allowlist (`Vary: Origin`), and `createOriginValidationMiddleware` rejects state-changing requests (`POST`, `DELETE`) arriving from disallowed origins or missing `Origin`/`Referer` headers on cookie-authenticated browser/form requests with `403`, while preserving legitimate non-browser API clients.
- **Rate Limiting:** Failed logins are rate-limited (`5` attempts per IP+email / `25` per IP per `15` min window -> `429`), with expired bucket pruning.
- **Legacy Data Migration Approach:** Existing pre-authentication MongoDB documents retain `userId: null` (default). They are preserved intact without deletion or automatic assignment to newly registered users, excluded from `GET /api/trips`, and blocked with `403 Forbidden` until explicitly mapped to a verified user account ID.

---

## Testing

### Frontend Tests, Lint & Build

```bash
cd frontend
npm test
npm run lint
npm run build
```

### Backend Integration & Unit Tests

```bash
cd backend
npm test
```

*(Backend integration tests connect via `MONGO_URI` in `backend/.env` strictly to the isolated `transplit_test` database and clean up test documents afterward without touching production records.)*

---

## Existing Deployment

Transplit uses these existing production services (no duplicate services needed):
- **GitHub Repository:** https://github.com/RohithKumar-2007/Transplit
- **Frontend (Vercel):** https://transplit-expense-splitter.vercel.app (Root: `frontend`, Output: `dist`, `VITE_API_URL` set to the Render backend URL; `frontend/vercel.json` handles SPA routing for `/login`, `/register`, `/account`, and `/trips/:id`)
- **Backend (Render):** https://transplit-backend.onrender.com (Root: `backend`, Build: `npm install`, Start: `npm start`, Health Check: `/health`, Env Vars: `PORT=10000`, `MONGO_URI`, `CLIENT_URL=https://transplit-expense-splitter.vercel.app`, `JWT_SECRET`)
- **Database (MongoDB Atlas):** Dedicated `transplit` database.

---

## Current Limitations

- **Cross-Origin Cookie Compatibility (`SameSite=None; Secure`):** Because the Vercel frontend and Render backend run on separate domains, browsers or strict privacy settings that block third-party cookies (for example Safari/WebKit with Prevent Cross-Site Tracking enabled, Firefox Enhanced Tracking Protection Strict mode, or Brave Shields) may prevent cross-origin session cookies from persisting across page reloads unless both services share a custom parent domain.
- **Single-Instance Rate Limiter & Repayment Lock:** Login rate limiting and per-pair repayment concurrency serialization run in memory, appropriate for a single Render instance rather than horizontal multi-instance scaling.
- **Manual Repayment Recording:** Repayments record user-confirmed transfers in Transplit's ledger only and do not initiate real UPI or bank transfers.
- **Unmapped Legacy Trips:** Pre-authentication MongoDB records (`userId: null`) stay inaccessible to newly registered users until explicitly assigned offline.
- **Trip / Expense Editing UI:** No frontend UI currently exists to edit or delete trips or saved expenses (`DELETE /api/trips/:tripId/expenses/:expenseId` exists on the backend API only).
- **Exact Settlement DP Bound:** Exact minimum-transfer optimization applies up to `14` unmatched non-zero balances; larger groups use deterministic greedy fallback while settling all balances to zero.

---

**Developed by:** Rohith Kumar S.
