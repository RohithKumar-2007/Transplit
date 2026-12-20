# Transplit — Group Travel Expense Splitter

**Transplit** is a full-stack group travel expense splitting application built with React + Vite, Node.js + Express, and MongoDB Atlas. Signed-in users can create trips with any number of friends (no accounts needed for friends), record shared expenses across four split modes, inspect live participant balances, review settlement transfer suggestions, and track repayments.

> **Repayment Notice:** Transplit records repayments in its ledger only — it does **not** transfer money or initiate live UPI/bank payments. Complete payments externally and then record them here.

---

## Implemented Features

- **Account Authentication & User Isolation:** Register (`/register`), log in (`/login`), and view account details/log out (`/account`). Passwords are hashed with `bcryptjs` (`12` rounds), sessions use HTTP-only signed JWT cookies (`transplit_token`) with server-side `tokenVersion` revocation, login attempts are rate-limited (`429`), state-changing `/api/*` requests enforce `Origin`/`Referer` CSRF validation, and trip/expense/repayment routes verify trip ownership (`userId`).
- **My Trips & Guided First-Trip Setup:** Clean **My Trips** dashboard (`/`) with a **"Create your first trip"** empty state, optional destination, **"Include me in this trip"** creator opt-in/opt-out (preventing duplicate entries), and a skippable 3-step first-trip setup (`1. Trip name -> 2. Add friends -> 3. First expense`).
- **Trip Summary & Participant Management:** Individual trip page (`/trips/:id`) displays a top summary (`total trip spending`, `expense count`, `friend count`, and each friend's current status) plus `Add / Remove Friends` with duplicate-name protection (`409`) and deletion guards if a participant is referenced by saved expenses or repayments.
- **Flexible Expense Entry, Editing & Deletion:**
  - Supports editable UTC-normalized calendar dates (`YYYY-MM-DD`, defaulting to today), categories (`Food`, `Travel`, `Stay`, `Shopping`, `Activities`, `Other`), **Equal split**, **Selected participants (Subset split)**, **Custom shares**, and optional **Itemized restaurant bills (with per-item GST)**.
  - Expandable inline expense details (`View Details`), search/category filters, editing (`PUT /api/trips/:tripId/expenses/:expenseId`), and deletion (`DELETE /api/trips/:tripId/expenses/:expenseId`) with repayment-reset confirmation whenever financial edits or deletions affect trips with recorded repayments.
- **Balances, Settlements & Repayments:** Displays total trip expenditure, each participant's `Paid`, `Share`, and `Net Balance` (`Gets back`, `Owes`, `Settled`), settlement suggestions, partial/full repayment logging (`UPI`, `Cash`, `Bank Transfer`, `Other`) with concurrency protection and `Recorded` timestamped history.

---

## Database Schema (MongoDB + Mongoose)

1. **`User` (`backend/models/User.js`)**: `name`, `email` (unique, lowercased), `passwordHash` (`select: false`), `tokenVersion` (`select: false`), `timestamps`.
2. **`Trip` (`backend/models/Trip.js`)**: `userId` (ref `User`), `name`, `destination`, `startDate`, `endDate`, `description`, embedded `participants: [{ _id, name, isCreator, userId }]`, `timestamps`.
3. **`Expense` (`backend/models/Expense.js`)**: `userId` (ref `User`), `tripId` (ref `Trip`), `title`, `amountPaise` (positive integer), `paidBy`, `splitType` (`equal | subset | custom | itemized`), `expenseType` (`standard | itemized`), `category`, `expenseDate`, `notes`, `splits: [{ participantId, amountPaise }]`, and optional itemized `items: [{ itemName, baseAmountPaise, gstPercentage, gstAmountPaise, totalAmountPaise, participantIds, individualShares }]`, `timestamps`.
4. **`Repayment` (`backend/models/Repayment.js`)**: `userId`, `tripId`, `fromParticipantId`, `toParticipantId`, `amountPaise` (positive safe integer), `paymentMethod`, `note`, `paidAt`, `timestamps`.

---

## Splitting Math, Rounding & Worked Arunachal Example

All monetary arithmetic runs in **integer paise** (`₹1.00 = 100 paise`) validated with `Number.isSafeInteger()` to avoid floating-point drift (`₹0.01` precision).

- **Equal & Selected-Participant Split:** Given total $A$ paise across $n$ selected friends, base share is $\lfloor A / n \rfloor$ and remainder $r = A \bmod n$ distributes `+1` paisa deterministically to the first $r$ selected participants (`sum(splits) === amountPaise`).
- **Custom Shares:** Each participant share must be a non-negative integer in paise summing strictly to `amountPaise`.
- **Itemized Bills & Proportional GST:** Each item computes half-up GST in paise:
  $$\text{gstAmountPaise} = \left\lfloor \frac{\text{baseAmountPaise} \times \text{gstPercentage} + 50}{100} \right\rfloor$$
  with `totalAmountPaise = baseAmountPaise + gstAmountPaise` (`gstPercentage` in `{0, 5, 12, 18, 28}`), split equally among only the friends assigned to that item, then aggregated per participant.
- **Net Balance Formula:**
  $$\text{netBalancePaise} = \text{totalPaidPaise} - \text{totalSharePaise}$$
  Positive values mean **Gets back**, negative values mean **Owes**, zero means **Settled**, and $\sum \text{netBalancePaise} = 0$.

### Arunachal Worked Example Verification

| Stop | Paid By | Total | Split Calculation | Shares |
|---|---|---|---|---|
| 1. Roadside Momos | Aarav | `₹400` | Equal split across 4 (`40000 ÷ 4`) | Aarav `₹100`, Bhavya `₹100`, Charan `₹100`, Diya `₹100` |
| 2. Shared Sumo Cab | Bhavya | `₹900` | Subset split across `[Bhavya, Charan, Diya]` (`90000 ÷ 3`) | Aarav `₹0`, Bhavya `₹300`, Charan `₹300`, Diya `₹300` |
| 3. Bomdila Restaurant | Charan | `₹1,110` | Thukpa (`₹600 + 5% GST = ₹630`) shared by **Aarav, Bhavya, and Charan** (`₹210` each); Special Platter (`₹400 + 18% GST = ₹472`) assigned to **Diya**; Bottled Water (`₹8 + 0% GST = ₹8`) shared by all 4 (`₹2` each) | Aarav `₹212`, Bhavya `₹212`, Charan `₹212`, Diya `₹474` |

- **Final Balances (`₹2,410` total):** Aarav `+₹88`, Bhavya `+₹288`, Charan `+₹498`, Diya `-₹874`.
- **Suggested Settlement (`3` transfers):** Diya pays Charan `₹498`, Diya pays Bhavya `₹288`, Diya pays Aarav `₹88`.

---

## Settlement Optimizer & Supported Limits

Trips support **any number of participants (`n`)**. Settlement calculation (`backend/utils/settlementPlanner.js` and `frontend/src/utils/balanceCalculations.js`):
1. Matches exact opposite `1-to-1` balances (`+X` / `-X`) first.
2. Uses exact zero-sum subset partition dynamic programming when `<= 14` unmatched non-zero balances remain (`EXACT_SETTLEMENT_PARTICIPANT_LIMIT = 14`), guaranteeing the minimum number of transfers within that bound.
3. Above `14` remaining unmatched balances, switches to deterministic two-pointer greedy matching (`greedy_fallback`). All balances still settle strictly to `₹0.00` without capping trip size, though transfer count above `14` unmatched balances is **not** guaranteed to be globally minimal.

---

## Local Setup

Prerequisites: **Node.js `20.19.0+` or `22.12.0+`** and a MongoDB connection string.

1. **Backend:**
   ```bash
   cd backend
   npm install
   # Copy backend/.env.example -> backend/.env and fill PORT, MONGO_URI, CLIENT_URL, JWT_SECRET
   npm run dev
   ```
2. **Frontend:**
   ```bash
   cd frontend
   npm install
   # Copy frontend/.env.example -> frontend/.env (VITE_API_URL=http://localhost:5000)
   npm run dev
   ```

### Verification Commands
```bash
cd frontend
npm test        # Unit tests (currency, splits, GST, balances, Arunachal example, guards)
npm run lint    # Oxlint
npm run build   # Vite production bundle

cd ../backend
node --test tests/settlementPlanner.test.js   # Optimizer unit tests (no DB required)
npm test        # Full integration tests (requires isolated MONGO_URI pointing to transplit_test)
```

---

## Deployment Configuration & Release Status

- **Repository (`main`):** [RohithKumar-2007/Transplit](https://github.com/RohithKumar-2007/Transplit) — all latest enhancements (guided first-trip setup, creator opt-in/opt-out, custom shares, optional itemized GST bills, expense editing/deletion, repayment history clarity, and responsive/accessibility polish) are committed to `main` (commit `ad65e59` onward).
- **Frontend (Vercel):** `https://transplit-expense-splitter.vercel.app` (Root: `frontend`, Build: `npm run build`, Output: `dist`, SPA fallback rewrites in `frontend/vercel.json`, env var `VITE_API_URL` pointing to the Render backend).
- **Backend (Render):** `https://transplit-backend.onrender.com` (Root: `backend`, Start: `npm start`, Health check: `/health`, CORS methods: `GET,POST,PUT,DELETE,OPTIONS`, env vars: `PORT`, `MONGO_URI`, `CLIENT_URL`, `JWT_SECRET`).
- **Database (MongoDB Atlas):** Dedicated `transplit` database.

---

## Known Limitations

- **Cross-Origin Session Cookies (`SameSite=None; Secure`):** Separate Vercel and Render domains depend on third-party cookie support; strict tracking blockers (e.g., Safari ITP, Firefox Strict, Brave Shields) can block session persistence unless hosted under one parent domain.
- **Exact Settlement Bound:** Guaranteed minimum-transfer optimization is capped at `14` remaining unmatched non-zero balances after `1-to-1` pair matching; larger groups use deterministic greedy fallback.
- **In-Memory Rate Limiter & Pair Locks:** Login brute-force throttling and per-pair repayment locks assume a single backend Node instance.
- **No Built-in UPI/Bank Payments:** Repayments only update Transplit's ledger after external payment.
- **Unmapped Legacy Data:** Pre-authentication records (`userId: null`) are preserved in MongoDB and remain inaccessible to signed-in users unless assigned manually.
