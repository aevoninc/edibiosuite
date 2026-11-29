# Edibio Project Guide

> **Audience**: Developers (including you, the founder) who need to understand how Edibio works end-to-end so you can debug independently and build new features confidently.

---

## 📦 Project Structure

Edibio is a single **Next.js** application located in the `frontend/` folder. It is a fully offline-capable, multi-device POS and business management platform for Indian shopkeepers.

```
frontend/
├── app/                    # Next.js App Router pages
│   ├── company/            # All authenticated shop pages
│   │   ├── dashboard/      # Main shop dashboard (sales, charts, KPIs)
│   │   ├── billing/        # Invoices list & create new invoice
│   │   ├── parties/        # Customers & Supplier management
│   │   ├── inventory/      # Products & stock management
│   │   ├── expenses/       # Expense tracking
│   │   ├── reports/        # Analytics & reports
│   │   └── settings/       # Shop settings, staff, branches
│   ├── api/                # Next.js API routes (server-side)
│   │   └── sync/           # Cloud sync endpoint (MongoDB)
│   ├── login/              # Login page
│   ├── signup/             # Signup page
│   └── subscription/       # Subscription/billing page
├── components/
│   ├── AppLayout.tsx       # Root layout + SubscriptionGuard
│   ├── MongoSync.tsx       # Offline ↔ Cloud sync engine
│   ├── TrialGuard.tsx      # Trial expiration check
│   └── ...                 # Other UI components
├── lib/
│   ├── store.ts            # Zustand global state (the heart of the app)
│   ├── types.ts            # All TypeScript types (Invoice, Party, Product...)
│   └── utils.ts            # Utility functions (formatShort, formatDate...)
└── public/                 # Static assets
```

---

## 🧠 State Management — `lib/store.ts`

**This is the most important file in the whole project.**

The app uses **Zustand + IndexedDB** for a fully offline-first experience.

```
User Action
    ↓
Zustand store action (e.g. addInvoice)
    ↓
Updates in-memory state (Re-renders UI instantly)
    ↓
IndexedDB persists the state locally (via zustand-persist)
    ↓
MongoSync pushes to MongoDB Atlas (after 5-second debounce)
```

### Key State Slices

| Slice | What it stores |
|---|---|
| `companies[]` | All shops the user manages (including settings, branches) |
| `invoices[]` | ALL invoices across all companies |
| `parties[]` | Customers and suppliers |
| `products[]` | Inventory items |
| `expenses[]` | Expense records |
| `user` | Logged-in user (userId, role, email) |
| `activeCompanyId` | Which shop is currently active |
| `activeBranchId` | Which branch is active (for franchise shops) |
| `lastModified` | Timestamp — triggers sync when updated |

### Key Store Actions

| Action | What it does |
|---|---|
| `addInvoice(inv)` | Validates stock, creates invoice, updates party balance |
| `updateInvoice(id, updates)` | Merges updates and re-calculates payment status |
| `deleteInvoice(id)` | Reverts stock, reverts party balance, deletes record |
| `addParty(party)` | Adds a new Customer or Supplier |
| `addBalancePayment(partyId, payment)` | Records manual cash-in or cash-out payment |
| `addProduct(product)` | Adds a new inventory item |
| `adjustStock(productId, delta, reason)` | Changes stock level |
| `syncAfter(get)` | Debounced trigger to push data to MongoDB |

### How to Read Data (Hooks)

```tsx
// Only reads data for the currently active company
const invoices = useCompanyData('invoices');
const parties = useCompanyData('parties');
const products = useCompanyData('products');

// Gets the full company object (settings, name, type, etc.)
const company = useActiveCompany();

// Direct store access (for non-company-filtered data)
const user = useStore(state => state.user);
```

---

## 🔄 Sync Engine — `components/MongoSync.tsx`

The sync engine runs silently in the background. It has two modes:

### Push (Local → Cloud)
**Triggered:** Every time `lastModified` changes (i.e., after any store action, with a 5-second debounce).

```
Debounced 5s → POST /api/sync → syncCollection() per collection → MongoDB upsertMany
```

### Pull (Cloud → Local)
**Triggered:** Every 20 seconds and on app startup.

```
GET /api/sync → Compare cloudTime vs localTime → safeMerge() state
```

### ⚠️ Critical: safeMerge
The `pull()` function uses a **safe merge** strategy. It does NOT blindly overwrite local state. Instead:
- Records that exist in cloud: **replaced by cloud version**
- Records that exist only locally (not yet pushed): **preserved**

This prevents newly created records from disappearing before they are synced.

---

## 🏪 Company Types & Dashboard Routing

When a user logs in and opens a shop, the `dashboard/page.tsx` checks the `company.type` and renders a different dashboard:

| Company Type | Dashboard Used |
|---|---|
| `Restaurant`, `Bakery` | `RestaurantBakeryDashboard` — POS with tables, KOT, Z-Reports |
| `Logistics`, `Trucking` | `LogisticsDashboard` — Load and trip tracking |
| `Franchise` (head office) | `FranchiseConsolidatedDashboard` — Multi-outlet analytics |
| Everything else (Retail, Wholesale, Medical...) | `RetailDashboard` — Standard POS |

---

## 🧾 Invoice Lifecycle

### Creating an Invoice (`/company/billing/new`)
1. User selects type (sale / purchase / estimate / return...)
2. Adds items with qty, rate, discount, GST
3. Fills payment details
4. Clicks "Save Invoice"
5. `addInvoice()` in `store.ts` runs:
   - Validates payment totals
   - Checks stock availability (for sales)
   - Creates the invoice object
   - Deducts stock (for sales), adds stock (for purchases)
   - Updates party balance (if a party is selected)
   - Triggers `syncAfter()`

### Invoice Flags
| Flag | Meaning |
|---|---|
| `isGstBill` | True if the invoice includes any GST line items |
| `isHidden` | True if manually hidden (password-protected) |
| `isPrivate` | True if only admin can see it |
| `invoiceType` | `sale`, `purchase`, `estimate`, `proforma`, `sale_return`, `purchase_return`, `credit_note`, `debit_note`, `delivery_challan` |

### Overpayment & Change Handling
When a customer pays more than the grand total (e.g. pays ₹120 for a ₹100 bill), the system explicitly records `amountPaid = 120`, `changeAmount = 20`. 
Shopkeepers have a choice when creating a bill:
- **Return cash**: The user takes the ₹20 back. The `balanceDue = 0` and the party's ledger is unaffected by the ₹20.
- **Add to Party Balance**: The `addChangeToBalance = true` flag is saved on the Invoice. The ₹20 is credited to the customer's `balance` instead of being returned as cash.
- Note: Both cases correctly display the `amountPaid` and `changeAmount` on the UI and printed invoices to reflect the actual money handled.

### Subscription Guard Logic
Access control is managed in `components/AppLayout.tsx` and `components/TrialGuard.tsx`:
- Before restricting access, the guards explicitly check if a user has a `lifetime` or `free` `subscriptionType`.
- The guards will only forcefully redirect a user if their explicit `subscriptionExpiresAt` (or `trialExpiresAt` as a fallback) date is in the past. It will NOT redirect a valid 'lifetime' or 'standard' user simply because they lack an expiry date.

### 🧠 Case Study: Ledger "Applied Credit" vs "Cash Received"
**The Problem**: Previously, if a customer had a `+20` credit in their ledger and made a purchase for ₹100, they could pay `₹80` and standard logic stated `100 - 80 = 20`. The invoice was saved as **"Partial"** with a visible `balanceDue = 20`. This frustrated users because mathematically they had fully settled their bill using their old credit!

**The Diagnosis**: Invoices explicitly only recorded physical cash passed around (`amountPaid`). This meant `amountPaid` was 80 instead of 100. However, the store explicitly debited the party's ledger automatically using `balanceDelta = grandTotal - amountReceived`, which correctly reduced their credit to zero. The numbers were right, but the visual UX on the invoice was broken (it incorrectly claimed they hadn't paid).

**The Solution**: State strictly separates fresh cash from credit applied!
1. **Types.ts**: Added `appliedCredit?: number` to `Invoice` to permanently store how much ledger credit was used.
2. **new/page.tsx**: When saving, calculate `appliedCredit = min(grandTotal - paid, prevCredit)`. Pass it to the invoice payload, AND visually display "Credit Applied: X" to the shopkeeper so they know exactly what's happening.
3. **store.ts (addInvoice / deleteInvoice)**: 
   - `amountPaid` is completely detached from "freshCash". `amountPaid = amountReceived + appliedCredit`. This magically makes `balanceDue = 0` and correctly marks the Invoice as **"Paid"**.
   - **CRITICAL INVARIANT**: Ledger math `invoiceDelta` remains strictly locked to `grandTotal - freshCash`. This ensures the customer's overall credit is debited without artificially creating a loop where their "virtual" payment shields them from losing credit! By separating the Invoice's perceived status from the Ledger's actual cash changes, Both the UX and Math satisfy all constraints.

### ⚠️ Common Bug: UTC Date vs Local Date
Invoice dates are stored as `YYYY-MM-DD` strings using the **local** timezone. But JavaScript's `new Date().toISOString()` returns **UTC** date. In India (IST = UTC+5:30), this causes invoices created before 5:30 AM to appear under the previous day.

**Correct way to get today's date:**
```ts
const today = new Date().toLocaleDateString('sv-SE'); // Returns YYYY-MM-DD in local time
```

---

## 👥 Parties (Customers & Suppliers)

Each party has a running `balance`:
- **Positive balance** = customer owes you money (receivable)
- **Negative balance** = you owe the supplier money (payable)

### How balance changes
| Action | Balance change |
|---|---|
| Create Sale invoice (balance due > 0) | +balanceDue to party |
| Create Purchase invoice (balance due > 0) | -balanceDue to party |
| Record a "Received" payment | -amount from party balance |
| Record a "Paid" payment | +amount to party balance |

### Customer Ledger Drawer (History icon 🕒)
When you click the history icon on any party, a side drawer opens with 3 tabs:
- **🧾 Invoices** — All actual sale/purchase invoices linked to this party (filtered by `partyId`)
- **💳 Payments** — Manual cash-in/cash-out payments recorded via the "Record Payment" modal
- **🌟 Loyalty** — Points earned and redeemed from invoices (only if Loyalty feature is enabled)

---

## 🔧 How to Add a New Feature

### 1. Define the Type
Add your TypeScript type to `lib/types.ts`:
```ts
export interface MyNewRecord {
    id: string;
    companyId: string;
    name: string;
    // ...
}
```

### 2. Add to Store
In `lib/store.ts`, add the state slice and actions:
```ts
// State
myNewRecords: [] as MyNewRecord[],

// Actions
addMyNewRecord: (record) => {
    const newRec = { ...record, id: uid(), createdAt: new Date().toISOString() };
    set(s => ({ myNewRecords: [newRec, ...s.myNewRecords], lastModified: Date.now() }));
    syncAfter(get);
},
```

### 3. Add to Sync
In `components/MongoSync.tsx`, add `'myNewRecords'` to the `dataKeys` array inside `safeMerge()`.

In `app/api/sync/route.ts`, add your collection to the POST and GET handlers.

### 4. Build the UI
Create your page inside `app/company/my-feature/page.tsx` and use `useCompanyData('myNewRecords')` to read.

---

## 🐛 Debugging Tips

### Data Disappears After Creation
- Check `MongoSync.tsx` → `pull()` and verify `safeMerge` is preserving local-only IDs
- Check `app/api/sync/route.ts` → `syncCollection()` — should NOT have a `deleteMany` without explicit deleted IDs

### Dashboard / Today's Sales Shows 0
- The date comparison may be failing because UTC date ≠ local date
- Make sure `today` is computed with `new Date().toLocaleDateString('sv-SE')` (not `toISOString()`)

### Invoice Not Visible in Billing List
- Check if `isGstBill` is `false` — in the default "All Bills" tab, all bills should now appear
- If an invoice has `isHidden = true`, enable "Show Hidden" toggle in billing page settings

### Customer History Empty
- Verify the invoice has a `partyId` that matches the party's `id`
- The ledger now filters by both `partyId` and `partyPhone` as a fallback

### Subscription Page Showing Every Time
- Check `TrialGuard.tsx` and `AppLayout.tsx`'s `SubscriptionGuard`
- The guard redirects if `new Date(trialExpiresAt).getTime() < Date.now()`
- If `trialExpiresAt` is `null` or `undefined`, it must NOT redirect — add null check

### Viewing Real-time Store State (Debug)
Open browser dev tools → Console → run:
```js
window.__EDIBIO_STATE__ = require('@/lib/store').useStore.getState();
// or use Zustand devtools if enabled
```

---

## 📁 Key Files Reference

| File | Purpose |
|---|---|
| `lib/store.ts` | Central state — all data and actions live here |
| `lib/types.ts` | All TypeScript types |
| `components/MongoSync.tsx` | Background offline-cloud sync engine |
| `app/api/sync/route.ts` | Server-side sync endpoint |
| `components/AppLayout.tsx` | App shell, nav, subscription guard |
| `components/TrialGuard.tsx` | Trial period expiration check |
| `app/company/dashboard/page.tsx` | All dashboard variants (7000+ lines) |
| `app/company/billing/new/page.tsx` | Create invoice form |
| `app/company/billing/page.tsx` | Invoice list with filters |
| `app/company/parties/page.tsx` | Customer/supplier ledger |
| `app/company/inventory/page.tsx` | Product management |

---

## 🚦 Important Business Rules

1. **Draft types** (estimate, proforma, delivery_challan) do NOT affect party balance or stock
2. **Sale Return / Credit Note** reverses a sale — decreases receivable, adds back stock
3. **Invoice deletion** fully reverses all side effects (stock, balance, loyalty points)
4. Every invoice must have a `grandTotal`, `amountPaid`, and `balanceDue`
5. `paymentStatus` = `'paid'` if `balanceDue === 0`, `'partial'` if `amountPaid > 0`, else `'unpaid'`
