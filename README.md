# Transplit — Group Travel Expense Splitter

**Transplit** is a full-stack web application designed to simplify shared expense management during group trips.

When friends travel together, different participants pay for food, transport, accommodation, and shared activities. Tracking who paid for what, dividing itemized bills with taxes, calculating individual shares, and figuring out who owes whom quickly becomes error-prone with manual notes or basic spreadsheets.

Transplit solves this by helping groups:

- Create and manage trips with dates and destinations.
- Add and remove trip participants.
- Record shared expenses with integer-paisa precision.
- Split expenses equally or among selected participants (subset splitting).
- Create itemized restaurant bills with item-wise GST rates.
- View real-time participant balances (total paid, actual share, and net balance).
- Generate settlement transfer suggestions.
- Record partial and full repayments and view complete expense and repayment history.

> **Note:** Transplit is a trip expense tracker and settlement calculator. It does not include user authentication or integrate with real UPI or banking payment gateways; repayments represent manually confirmed payment records.

## Project Objective

The objective of Transplit is to make group travel accounting transparent, mathematically accurate, and easy to audit. By performing all financial calculations in integer paise and separating original expense shares from repayment tracking, the application ensures zero rounding drift while giving groups clear settlement instructions.

---

## Features

### Trip Management
- Create trips with name, destination, start date, end date, and optional description.
- Enforce required fields, valid calendar dates, and date-range ordering (`endDate >= startDate`).
- Display computed trip status (`Upcoming`, `Active`, `Completed`) and aggregated trip expenditure on the dashboard.
- Manage participants (add friends, reject case-insensitive duplicates, and safely remove participants not referenced by saved expenses or repayments).

### Expense Management
- Add shared expenses specifying payer, amount, category (`Food`, `Stay`, `Travel`, `Activities`, `Shopping`, `Other`), date, and optional notes.
- Support both **Equal Split** across all trip participants and **Subset Split** across chosen participants.
- View a chronological expense timeline grouped by date with live search (title, payer, or itemized food item), category filtering, date sorting (`Newest First` / `Oldest First`), and an individual expense breakdown modal.

### Itemized Restaurant Bill and GST
- Add multiple line items on a single restaurant bill with item name, quantity/price in rupees, GST slab (`0%`, `5%`, `12%`, `18%`, `28%`), and per-item consumer selection.
- Calculate GST per item in integer paise using half-up rounding (`Math.floor((basePaise * gstPercentage + 50) / 100)`).
- Exclude non-consumers from item costs and distribute any division remainder paise deterministically.
- Save the finalized restaurant bill as one validated expense so dashboard totals and net balances never double-count it.

### Balance Dashboard
- Display total trip expenditure alongside per-participant **Total Paid**, **Actual Share**, and **Net Balance**.
- Categorize every participant cleanly (`Gets back`, `Owes`, or `Settled`).
- Verify that combined paid amounts equal combined actual shares and all net balances sum strictly to `₹0.00`.
- Generate deterministic settlement instructions to bring all participant balances to zero.

### Repayment Tracking
- Record partial repayments, multiple installments per settlement, or full settlement completion against suggested transfers.
- Track payment method (`UPI`, `Cash`, `Bank Transfer`, `Card`, `Other`), optional notes, and timestamp.
- Monitor settlement progress (`Pending`, `Partially Paid`, `Paid`) and remaining balance alongside chronological repayment history.
- Prevent overpayments and concurrent race overpayments on the backend via authoritative recalculation and per-pair request serialization.
- *Limitation:* Repayments record user-confirmed transfers only; no real UPI, card, or bank transaction processing takes place.

---

## Technology Stack

Verified directly from `frontend/package.json` and `backend/package.json`:

| Layer | Technologies |
|---|---|
| **Frontend** | React (`^19.3.1`), JavaScript (ES Modules), Vite (`^8.4.3`), React Router (`react-router-dom ^7.18.7`), Plain CSS |
| **Backend** | Node.js, Express.js (`^5.3.0`), `dotenv` (`^18.0.10`), Nodemon (`^3.1.14` dev dependency) |
| **Database** | MongoDB, Mongoose (`^9.13.4`) |
| **Testing & Quality** | Node.js built-in test runner (`node --test`), Oxlint (`^1.97.0`), Vite production build |

---

## Application Architecture

```mermaid
flowchart TD
    U["User (Browser)"] --> FE["React + Vite Frontend"]
    FE --> API["Frontend API Utility (src/utils/api.js)"]
    API -->|"HTTP / JSON"| REST["Express.js REST API (backend/server.js)"]
    REST --> CTRL["Controllers & Validation (Trips, Expenses, Repayments)"]
    CTRL --> MOD["Mongoose Models"]
    MOD --> DB[("MongoDB Database")]

    MOD --> D1["Trips and Embedded Participants"]
    MOD --> D2["Expenses and Splits"]
    MOD --> D3["Repayments"]
```

### Data Domains
- **Trips and Participants (`Trip`):** Trip metadata and embedded participant subdocuments (`_id`, `name`).
- **Expenses and Splits (`Expense`):** Trip reference, integer `amountPaise`, `paidBy` participant reference, split mode (`equal`, `subset`, `itemized`), itemized lines (when applicable), and validated `splits`.
- **Repayments (`Repayment`):** Trip reference, `fromParticipantId`, `toParticipantId`, integer `amountPaise`, `paymentMethod`, `note`, and `paidAt` stored separately from expenses.

---

## Project Structure

```text
Transplit/
├── backend/
│   ├── config/
│   │   └── db.js                      # MongoDB Atlas / Mongoose connection setup
│   ├── controllers/
│   │   ├── tripController.js          # Trip CRUD + participant management + expense totals aggregation
│   │   ├── expenseController.js       # Expense creation, split validation, itemized bill verification, retrieval
│   │   └── repaymentController.js     # Authoritative repayment validation, overpayment locks, history
│   ├── models/
│   │   ├── Trip.js                    # Trip schema with embedded Participant schema
│   │   ├── Expense.js                 # Expense & itemized line schema in integer paise
│   │   └── Repayment.js               # Repayment record schema in integer paise
│   ├── routes/
│   │   ├── tripRoutes.js              # /api/trips endpoints
│   │   ├── expenseRoutes.js           # /api/trips/:tripId/expenses endpoints
│   │   └── repaymentRoutes.js         # /api/repayments endpoints
│   ├── tests/
│   │   ├── testHelper.js              # Isolated transplit_test DB & HTTP test harness
│   │   ├── trip.test.js
│   │   ├── expense.test.js
│   │   ├── repayment.test.js
│   │   └── settlementPlanner.test.js
│   ├── utils/
│   │   └── settlementPlanner.js       # Minimum-transfer & fallback planner shared with repayment checks
│   ├── .env.example
│   ├── package.json
│   └── server.js                      # Express app setup, CORS, JSON error handling, route mounting
│
├── frontend/
│   ├── public/
│   │   └── favicon.svg
│   ├── src/
│   │   ├── components/                # Reusable UI cards, forms, modals, history, and balance panels
│   │   │   ├── AddExpenseForm.jsx
│   │   │   ├── BalanceDashboard.jsx
│   │   │   ├── CreateTripForm.jsx
│   │   │   ├── ExpenseHistory.jsx
│   │   │   ├── ItemizedBillForm.jsx
│   │   │   ├── ParticipantsManager.jsx
│   │   │   ├── RepaymentForm.jsx
│   │   │   ├── RepaymentHistory.jsx
│   │   │   ├── Sidebar.jsx
│   │   │   ├── SummaryCard.jsx
│   │   │   ├── Topbar.jsx
│   │   │   └── TripCard.jsx
│   │   ├── pages/
│   │   │   ├── Dashboard.jsx          # Overview summary cards and trip grid
│   │   │   └── TripDetails.jsx        # Trip detail tabs, participants, expenses, balances, repayments
│   │   ├── styles/                    # Theme variables, layout, cards, modals, and feature stylesheets
│   │   │   ├── variables.css
│   │   │   ├── layout.css
│   │   │   ├── dashboard.css
│   │   │   ├── tripDetails.css
│   │   │   ├── modal.css
│   │   │   ├── expenseHistory.css
│   │   │   ├── balanceDashboard.css
│   │   │   ├── itemizedBillForm.css
│   │   │   └── repayment.css
│   │   └── utils/                     # Pure integer-paise financial logic & API/date helpers
│   │       ├── api.js
│   │       ├── balanceCalculations.js
│   │       ├── currencyUtils.js
│   │       ├── expenseHelpers.js
│   │       ├── itemizedCalculations.js
│   │       ├── repaymentCalculations.js
│   │       ├── splitCalculations.js
│   │       ├── tripHelpers.js
│   │       ├── useModalEscape.js
│   │       └── __tests__/             # Unit test suites for all pure financial utilities
│   ├── .env.example
│   ├── .oxlintrc.json
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
│
├── .gitignore
└── README.md
```

### Folder Responsibilities
- **`frontend/src/components/` & `pages/`**: UI views and interactive modals decoupled from persistence details.
- **`frontend/src/utils/`**: Deterministic integer-paise conversion, splitting, GST math, balance/settlement engines, and fetch API wrappers.
- **`backend/routes/` & `controllers/`**: REST routing, strict schema/business validation, and MongoDB queries.
- **`backend/models/`**: Mongoose schemas enforcing positive safe-integer paise amounts and entity integrity.

---

## Core Calculation Logic

All monetary values in Transplit are stored and processed internally as **integer paise** (`₹1.00 = 100 paise`) checked against `Number.isSafeInteger()` so floating-point precision drift cannot happen.

### 1. Equal Splitting
Each participant receives an equal share of the expense total in integer paise:

```text
Individual base share = floor(Total paise / Number of participants)
```

- **Example:** `₹900` (`90,000` paise) split equally among `3` participants = `30,000` paise (`₹300.00`) each.

### 2. Remainder Distribution
When `Total paise` is not evenly divisible by the participant count, the remaining `r = Total paise % N` paise are distributed deterministically by adding `+1` paisa to the first `r` selected participants in order so the sum of shares always equals the original expense total.

- **Example:** `₹1,000` (`100,000` paise) divided among `3` participants (`100000 = 33333 * 3 + 1`):
  - Participant A: `₹333.34` (`33,334` paise)
  - Participant B: `₹333.33` (`33,333` paise)
  - Participant C: `₹333.33` (`33,333` paise)
  - **Total:** `₹1,000.00` (`100,000` paise)

### 3. Subset Splitting
Only the participants selected for a specific expense are included in its split division; unselected trip participants receive no share allocation for that expense.

- **Example:** Out of `4` trip participants, `₹900` shared among `3` selected participants allocates `₹300.00` each to those `3` participants and excludes the `4th` participant.

### 4. GST Calculation (Itemized Restaurant Bills)
Each item computes GST in integer paise using exact half-up rounding to the nearest paisa:

```text
GST paise = Math.floor((Base paise * GST percentage + 50) / 100)
Final item amount = Base paise + GST paise
```

Supported GST slabs: `0%`, `5%`, `12%`, `18%`, and `28%`. Each item total is then divided among its selected consumers using integer-paisa splitting with deterministic remainder distribution.

**Worked Example (4 Participants: A, B, C, D):**

| Item | Base Amount | GST | Final Amount | Consumers |
|---|---:|---:|---:|---|
| Thukpa | ₹600 | 5% | ₹630 | A, B, C (`₹210` each) |
| Special Platter | ₹400 | 18% | ₹472 | D (`₹472`) |
| Water | ₹8 | 0% | ₹8 | A, B, C, D (`₹2` each) |
| **Total** | **₹1,008** | — | **₹1,110** | — |

Individual shares:
- Participant A: `₹212`
- Participant B: `₹212`
- Participant C: `₹212`
- Participant D: `₹474`

### 5. Net Balance Calculation

```text
Net balance = Total amount paid - Total expense share
```

- **Positive (`> 0`):** Participant gets money back.
- **Negative (`< 0`):** Participant owes money.
- **Zero (`0`):** Participant is settled.

Because combined amounts paid across all trip expenses equal combined allocated shares across those expenses, the sum of all participant net balances is strictly `₹0.00`.

### 6. Settlement Optimization
Transplit executes a multi-stage deterministic planner (`calculateSettlementPlan` on the frontend and `solveMinimumSettlements` on the backend):

1. **Exact opposite-pair elimination:** Participants whose balances directly cancel out (`+X` and `-X`) are matched immediately in 1 transfer.
2. **Zero-sum subset partitioning (up to 14 remaining non-zero balances):** Bitmask dynamic programming partitions the remaining unmatched balances into the maximum number of disjoint minimal zero-sum subsets, producing the **mathematically minimum number of transfers** (`N - C` transfers for `N` balances across `C` subsets).
3. **Deterministic greedy fallback (above 14 remaining non-zero balances):** When more than `14` unmatched non-zero balances remain after exact pair elimination, the planner falls back to sorted two-pointer greedy matching so settlement generation stays fast.

The greedy fallback is not claimed to be globally minimum-transfer; in both modes, all transfers still bring every participant net balance strictly to zero.

### 7. Repayment Calculation
Repayments are saved independently in the `Repayment` collection and applied against the matching settlement pairs when rendering progress (`Pending`, `Partially Paid`, `Paid`) and remaining balance. Recording repayments never modifies original `Expense` splits or original participant net balances.

---

## Local Setup and Installation

### Prerequisites
- Node.js (v18+ recommended; tested on Node.js with built-in `node --test`) and `npm`
- MongoDB Atlas account or reachable MongoDB instance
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

Create a local `backend/.env` file (you can copy `backend/.env.example`) and replace the placeholder connection string with your own MongoDB URI:

```env
PORT=5000
MONGO_URI=your_mongodb_connection_string
CLIENT_URL=http://localhost:5173
```

Start the Express development server:

```bash
npm run dev
```

The backend API runs locally on `http://localhost:5000`. (`npm start` runs `node server.js` for non-watch startup.)

### 3. Frontend Setup

Open a second terminal from the repository root:

```bash
cd frontend
npm install
```

Create a local `frontend/.env` file (you can copy `frontend/.env.example`):

```env
VITE_API_URL=http://localhost:5000
```

Start the Vite development server:

```bash
npm run dev
```

Vite serves the frontend locally at `http://localhost:5173`.

---

## API Documentation

All API routes live under `http://localhost:5000` and return JSON responses wrapped in `{ success: true | false, ... }`.

### Health Check

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/` | Verify that the Express backend is running |

### Trips & Participants (`/api/trips`)

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/trips` | Create a new trip with validated dates and optional initial participants |
| `GET` | `/api/trips` | Retrieve all trips with aggregated `totalExpensesPaise` and `expenseCount` |
| `GET` | `/api/trips/:id` | Retrieve a single trip by MongoDB ObjectId |
| `POST` | `/api/trips/:id/participants` | Add a participant to a trip (rejects case-insensitive duplicates) |
| `DELETE` | `/api/trips/:id/participants/:participantId` | Remove an unreferenced participant (blocked if used in expenses/repayments) |

### Expenses (`/api/trips/:tripId/expenses`)

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/trips/:tripId/expenses` | Validate and create an `equal`, `subset`, or `itemized` expense |
| `GET` | `/api/trips/:tripId/expenses` | Retrieve all expenses belonging to a trip |
| `GET` | `/api/trips/:tripId/expenses/:expenseId` | Retrieve one specific expense by ID |
| `DELETE` | `/api/trips/:tripId/expenses/:expenseId` | Delete an expense if no repayments exist on that trip |

### Repayments (`/api/repayments`)

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/repayments` | Validate and record a partial or full repayment without overpayment |
| `GET` | `/api/repayments/trip/:tripId` | Retrieve all recorded repayments for a trip |
| `GET` | `/api/repayments/trip/:tripId/pair/:fromParticipantId/:toParticipantId` | Retrieve repayments and remaining balance summary for one settlement pair |

---

## Testing

### Commands

**Frontend (run inside `frontend/`):**

```bash
npm test
npm run lint
npm run build
```

**Backend (run inside `backend/`):**

```bash
npm test
```

> **Note:** Backend integration tests in `backend/tests/` connect via `MONGO_URI` in `backend/.env` and execute exclusively against the isolated `transplit_test` database, cleaning up test documents without touching user trip data.

### Covered Test Areas
- **Currency utilities:** Rupee-to-paise parsing, two-decimal enforcement, Indian currency formatting, and safe-integer bounds.
- **Equal & subset splitting:** Divisible splits, deterministic remainder paise distribution, smallest valid amount (`₹0.01`), subset exclusion, and invalid/outsider rejection.
- **Itemized GST calculation:** All GST slabs (`0%`, `5%`, `12%`, `18%`, `28%`), half-up integer rounding, non-consumer exclusion, and official Arunachal worked restaurant example (`₹1,110`).
- **Balance & settlement engine:** Multi-payer accumulation, non-payer handling, zero-sum consistency, exact minimum-transfer optimality vs greedy counterexamples, and large-group (`> 14`) fallback.
- **Repayment calculations & concurrency:** Partial/full repayments, overpayment rejection, invalid payment method rejection, and in-process per-pair serialization against concurrent overpayments.
- **Expense & trip validation:** Form input/filter/sort/grouping helpers and backend API validation rejecting tampered splits, invalid calendar dates, duplicate participants, and referenced participant deletion.

### Latest Verified Results
- **Frontend unit tests (`npm test`):** `6` suites, `24` tests passed, `0` failed.
- **Backend integration & planner tests (`npm test`):** `4` suites, `6` tests passed, `0` failed.
- **Frontend lint (`oxlint`):** `0` warnings, `0` errors across `32` files.
- **Frontend production build (`vite build`):** Succeeded cleanly (`54` modules transformed).

---

## Environment Variables and Security

| Variable | Location | Purpose |
|---|---|---|
| `VITE_API_URL` | `frontend/.env` | Base URL for backend API requests (only `VITE_`-prefixed variables are exposed to browser code) |
| `PORT` | `backend/.env` | Express server port (defaults to `5000`) |
| `MONGO_URI` | `backend/.env` | MongoDB connection string (backend-only; never exposed to frontend) |
| `CLIENT_URL` | `backend/.env` | Allowed CORS origin for browser requests (defaults to `http://localhost:5173`) |

- `.gitignore` excludes `.env`, `.env.local`, `.env.*.local`, `node_modules/`, and `dist/` from version control.
- Use `.env.example` files strictly as placeholder templates; never commit real credentials or database URLs.

---

## Current Limitations and Future Improvements

### Current Limitations
- No user authentication, login, or multi-user access control; the profile indicator (`Rohith Kumar`) is static.
- `Dashboard` and `My Trips` sidebar items both route to `/`.
- No frontend UI for editing trips or editing/deleting existing expenses (`DELETE /api/trips/:tripId/expenses/:expenseId` exists on the backend API only).
- Exact minimum-transfer DP optimization supports up to `14` unmatched non-zero balances after exact pair elimination, using deterministic greedy fallback above that count.
- Repayment concurrency serialization uses an in-process Node mutex appropriate for single-instance deployment rather than distributed locks across multiple servers.
- Repayments track user-confirmed settlements and do not execute real UPI or bank transfers.

### Future Improvements
- User authentication and shared collaborative multi-user trips.
- Frontend edit and delete controls for trips and saved expenses.
- Exportable trip expense and settlement summaries (PDF/CSV).
- Payment link helpers or verified gateway integration if payment execution is added later.

---

## Author and Repository

**Developed by:** Rohith Kumar S.

**GitHub Repository:** https://github.com/RohithKumar-2007/Transplit
