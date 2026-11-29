# Edibio Developer Handbook (v3 + Barcode Feature)

> **CRITICAL WARNING:** This document is the ultimate source of truth, verified directly against the `Edibio` source code. Do not trust assumptions; trust the code implementations mapped below.

Welcome to Edibio. This handbook will guide you through understanding the architecture, finding where features live, safely modifying code, and debugging effectively.

---

## 1. Project Organization (File Tree)

Edibio is an Offline-First Next.js application.

```text
frontend/
├── app/                      # UI Routes (App Router)
│   ├── login/                # Authentication UI 
│   ├── company/              # Protected application shell
│   │   ├── dashboard/        # Dashboards
│   │   ├── billing/          # Invoices & POS
│   │   ├── inventory/        # Products & stock
│   │   ├── parties/          # Customers & Suppliers
│   │   ├── expenses/         # Expense tracking
│   │   ├── reports/          # Analytics
│   │   └── settings/         # Shop configs, Branches
│   └── api/                  # Server-side APIs
│       ├── sync/route.ts     # Main data sync API (Zustand ↔ MongoDB)
│       └── barcode/route.ts  # Barcode product enrichment proxy [NEW]
├── components/               # React Components
│   ├── AppLayout.tsx         # Main layout & auth guard
│   ├── MongoSync.tsx         # Background Sync Engine
│   └── ... 
├── lib/                      # Core Logic
│   ├── store.ts              # Zustand State (The absolute core)
│   ├── types.ts              # TypeScript Models
│   ├── models.ts             # MongoDB/Mongoose Schemas
│   ├── utils.ts              # Global math & helpers
│   ├── matchHsn.ts           # Fuzzy HSN/GST matcher [NEW]
│   └── data/
│       └── hsnMaster.json    # Local Indian GST/HSN catalog [NEW]
└── package.json              # Dependencies (Zustand, idb-keyval, mongoose, etc.)
```

---

## 2. Complete Module → File Map

If you need to modify a feature, use this map to find EVERY associated file.

### MODULE: INVENTORY
* **UI/Pages:** `app/company/inventory/page.tsx`
* **Components:** `components/AIAddItemModal.tsx`, `components/QrLabelModal.tsx`
* **Hooks:** `useCompanyData('products')` inside `lib/store.ts`
* **Zustand Actions:** `addProduct`, `updateProduct`, `deleteProduct`, `adjustStock`
* **Types:** `Product` in `lib/types.ts`
* **Local Storage:** `edibio-store` (IndexedDB via `idb-keyval`)
* **API Route (Sync):** `app/api/sync/route.ts`
* **API Route (Barcode):** `app/api/barcode/route.ts`
* **Mongo Model:** `ProductData` in `lib/models.ts`
* **Barcode Utilities:** `lib/matchHsn.ts`, `lib/data/hsnMaster.json`
* **Important Utilities:** `predictStockDays`, `fetchHsnOnline` in `lib/utils.ts`

### MODULE: BILLING / INVOICES
* **UI/Pages:** `app/company/billing/page.tsx` (List), `app/company/billing/new/page.tsx` (POS Cart), `app/company/billing/invoice/[id]/page.tsx` (Viewer)
* **Components:** `components/InvoicePrintTemplate.tsx`, `components/GstSuitePanel.tsx`
* **Hooks:** `useCompanyData('invoices')`
* **Zustand Actions:** `addInvoice`, `updateInvoice`, `deleteInvoice`
* **Types:** `Invoice`, `InvoiceItem`, `Payment` in `lib/types.ts`
* **Local Storage:** `edibio-store` -> `invoices` array
* **API Route:** `app/api/sync/route.ts`
* **Mongo Model:** `InvoiceData` in `lib/models.ts`
* **Important Utilities:** `validatePayments` in `lib/utils.ts`

### MODULE: PARTIES (Customers & Suppliers)
* **UI/Pages:** `app/company/parties/page.tsx`
* **Components:** Ledger drawer inside the page.
* **Hooks:** `useCompanyData('parties')`
* **Zustand Actions:** `addParty`, `updateParty`, `addBalancePayment`
* **Types:** `Party`, `TransactionLog`
* **Local Storage:** `edibio-store` -> `parties` array
* **API Route:** `app/api/sync/route.ts`
* **Mongo Model:** `PartyData`

### MODULE: AUTHENTICATION
* **UI/Pages:** `app/login/page.tsx`, `app/signup/page.tsx`
* **Components:** `components/AppLayout.tsx` (Redirects if `user` is null)
* **Hooks:** `useStore(state => state.user)`
* **Zustand Actions:** `setUser`, `logout`
* **Types:** `EdibioUser`
* **Local Storage:** `edibio-store` -> `user` object

---

## 3. Developer Quick Navigation

**"I need to..."**
* **modify product stock calculations:** → `lib/store.ts` (`addInvoice`, `deleteInvoice`, `adjustStock`)
* **modify invoice grand total math:** → `app/company/billing/new/page.tsx` (UI calc) AND `lib/store.ts` (`addInvoice` safety clamp)
* **modify payment/change logic:** → `app/company/billing/new/page.tsx` AND `lib/store.ts` (Check `addChangeToBalance` usage)
* **modify party balance ledger:** → `lib/store.ts` (`addInvoice`, `addBalancePayment`)
* **modify synchronization logic:** → `components/MongoSync.tsx` AND `app/api/sync/route.ts`
* **add a new persisted Zustand field:** → `lib/store.ts` (Add to `EdibioState` interface, then initial state)
* **add a new MongoDB collection:** → `lib/models.ts` (Schema) and `app/api/sync/route.ts`
* **debug data disappearing on refresh:** → `components/MongoSync.tsx` (Check `safeMerge`)
* **modify barcode lookup / HSN matching:** → `app/api/barcode/route.ts` + `lib/matchHsn.ts` + `lib/data/hsnMaster.json`
* **change how barcode triggers in the form:** → `app/company/inventory/page.tsx` (`handleBarcodeLookup`)

---

## 4. How Data Moves Through Edibio (Data Lifecycle)

### A. Application Startup & Pull

```mermaid
flowchart TD
    App[App Boots] --> IDB[(IndexedDB\nidb-keyval)]
    IDB -->|Hydrate| Zustand[Zustand Memory]
    Zustand --> UI[React Renders UI Instantly]
    UI -.->|20 seconds later| Polling[MongoSync.tsx poll()]
    Polling -->|GET /api/sync| API[Next.js API]
    API -->|Fetch newer updated documents| MDB[(MongoDB)]
    API -->|Returns Cloud Payload| MongoSync[MongoSync.tsx]
    MongoSync -->|safeMerge()| Zustand
```
* **Who does what:** `zustand/middleware/persist` reads IndexedDB immediately upon JS load. It hydrates memory so the UI looks active immediately. `MongoSync.tsx` wakes up afterward and fires a `GET /api/sync` if online.

### B. Normal Write Flow

```mermaid
flowchart TD
    User[User Clicks Save] --> Handler[Page UI Handler]
    Handler --> ZAction[Zustand Action\ne.g. addProduct]
    ZAction --> State[Mutate Memory]
    State -->|Auto-fire| IDB[(Persist to IndexedDB)]
    State -->|Updates lastModified| SyncTrigger[MongoSync debounce timer starts]
    SyncTrigger -->|5 seconds idle| MongoSync[MongoSync fires sync()]
    MongoSync -->|POST /api/sync| API[Next.js API]
    API -->|Schema Map| MDB[(MongoDB bulkWrite upsert)]
```
* **Who does what:** `lib/store.ts` is the boss. It does the math, changes memory, sets the `lastModified` timestamp, and explicitly delegates to `MongoSync` by letting the component detect the state change.

### C. Offline Write Flow

* UI ➔ Zustand ➔ IndexedDB.
* State sets `lastModified` to current offline time.
* `MongoSync` tries to POST but fails (or aborts because `navigator.onLine` is false).
* **When Internet is Restored:** `MongoSync` detects online status via React effects, gathers the *current* state of IndexedDB in its entirety, and fires the delayed `POST /api/sync`.

---

## 5. Conflict Resolution (What if two devices edit data?)

**Scenario:** Device A and Device B open the same product. A edits price to $10. B edits price to $15. Both go online.

**How it actually behaves (Based on source code):**
- This is a **Last Sync Wins** system, NOT traditional Last Write Wins.
- The `POST /api/sync` sends full objects based on `uid()`. 
- The backend API loops through the payload and runs:
  `bulkWrite([{ updateOne: { filter: { _id }, update: payload, upsert: true } }])`
- It does **not** compare individual field timestamps. It literally overwrites the MongoDB document entirely with whatever JSON payload arrived last.
- If Device A syncs at 1:00 PM and Device B syncs at 1:01 PM, MongoDB will permanently store B's version ($15) and set a new `updatedAt: 1:01 PM`.
- Within 20 seconds, Device A's `MongoSync` will fire a `GET`, receive the 1:01 PM document, and run `safeMerge`.
- `safeMerge` logic takes all keys from the Cloud that exist in both places, and overwrites Device A's memory. Device A UI updates to $15.

**Exceptions:** 
- If Device A created an entirely new Invoice offline (new ID), `safeMerge() ` will preserve it because the new ID doesn't exist in the downloaded cloud list yet. Once Device A successfully syncs, that invoice goes up to the cloud safely.

---

## 6. Important Business Rules (Verified Implementation)

Do not alter these rules inside `lib/store.ts` without extreme caution.

* **Invoice Overpayments & Change:**
  - *Implemented in:* `lib/store.ts` (`addInvoice`).
  - If a user pays ₹100 for a ₹80 bill, backend sanitizes it. The `balanceDue` mathematically clamps to `0`. `changeAmount` equals `20`. 
  - If `addChangeToBalance: true`, the store *explicitly* deducts `20` from the party's ledger (acting as a credit for next time), detached from the invoice's internal state. 

* **Party Due/Payment Management:**
  - *Implemented in:* `app/company/parties/page.tsx`.
  - The generic party payment modal is explicitly for **manual/external cash/UPI settlements** against the ledger directly. 
  - **Core Rule:** The Amount field is intentionally disabled. Shopkeepers are instructed to manage invoice-level dues and returns strictly from the `Billing` page to ensure proper reconciliation tied to a definitive invoice.

* **Inventory Deductions:**
  - *Implemented in:* `lib/store.ts` (`addInvoice`, `deleteInvoice`).
  - Creating a Sale invoice strictly loops over items and calls `stockQty -= qty`.
  - Creating a Purchase invoice calls `stockQty += qty`.

* **Date Tracking:**
  - *Bug Prevention:* The app explicitly strictly uses `new Date().toLocaleDateString('sv-SE')` rather than `.toISOString()`. Indian users (UTC+5:30) saving an invoice at 2:00 AM local time MUST land on the current local day, not the prior UTC calendar day.

---

## 7. Bug → Where To Look (Troubleshooting Matrix)

Go exactly where the bug dictates.

| Problem | 1st Check (Memory) | 2nd Check (Math) | 3rd Check (Sync) | Typical Files |
| --- | --- | --- | --- | --- |
| **Product stock is wrong globally** | `console.log(window.__EDIBIO_STATE__.products)` | `lib/store.ts` (`adjustStock`/`addInvoice`) | `MongoSync.tsx` | `lib/store.ts` |
| **Product ledger is empty/fails to render** | `activeProduct.stockLogs` | `StockLedgerTab.tsx` mapping | `lib/store.ts` (`appendStockLog`) | `StockLedgerTab.tsx` |
| **Invoice grand total is wrong** | UI cart state | `app/company/billing/new/page.tsx` | Backend validation | `billing/new/page.tsx` |
| **Data disappears immediately on save**| IDB Hydration flag | `zustand-persist` config | `MongoSync.safeMerge`| `MongoSync.tsx` (`safeMerge`) |
| **Data exists locally but not in Mongo**| Network Tab `POST /sync` | Payload limit checks | `app/api/sync/route.ts` | `route.ts` (API error logs) |
| **Auth/Login fails** | Firebase state | `app/login/page.tsx` | `route.ts` User pull | `app/login/page.tsx` |

---

## 8. Golden Debugging Workflow

If you get a bug report: `"The customer's remaining balance is showing incorrect on the invoice list."`
1. **Reproduce:** Go to `app/company/billing/page.tsx`.
2. **Find the UI file:** Locate the column where the balance is printed. Does the UI do math, or just print a variable? (It prints the variable).
3. **Inspect the State:** Open the browser console: `window.__EDIBIO_STATE__.invoices[0]`. Look at `balanceDue`. Is it wrong here? (Yes).
4. **Trace the Action:** Open `lib/store.ts`. Find `addInvoice`. 
5. **Inspect the Logic:** Read the `balanceDue` clamp math. Find the bug.
6. **Fix the Smallest Correct Layer:** Change the math in `store.ts`.
7. **Test Offline:** Turn off Wifi. Create an invoice. Did it calculate right?
8. **Test Sync:** Turn on Wifi. Wait 5 seconds. Ensure `POST /api/sync` says 200 OK. 
9. **Verify MongoDB:** Open Compass/Atlas and confirm the server accepted it.

---

## 9. How to Add a New Feature (Developer Checklist)

If you need to add a completely new module (e.g., `Task Management`):

- [ ] **Step 1:** Define the Type. Open `lib/types.ts`. Add `export interface Task { id: string; name: string... }`.
- [ ] **Step 2:** Define State. Open `lib/store.ts`. Add `tasks: Task[]` to `EdibioState`. Add `tasks: []` to the default state.
- [ ] **Step 3:** Add Actions. In `lib/store.ts`, add `addTask: (task) => set(...)`. Crucially, it must call `syncAfter(get)` before finishing.
- [ ] **Step 4:** Define Moongose Schema. Open `lib/models.ts`. Add `TaskSchema` and `TaskData = mongoose.models.TaskData...`.
- [ ] **Step 5:** Configure API Pull. Open `app/api/sync/route.ts`. In the `GET` handler, add `TaskData.find()` to the Promise array, and format it into the payload.
- [ ] **Step 6:** Configure API Push. In the `POST` handler of `route.ts`, add `await syncCollection(TaskData, tasks, dataFilter)`.
- [ ] **Step 7:** Configure SafeMerge. Open `components/MongoSync.tsx`. Add `'tasks'` into `mergeKeys` array so pulling doesn't delete local data.
- [ ] **Step 8:** Build UI. Create `app/company/tasks/page.tsx`. Use `const tasks = useCompanyData('tasks')` to read instantly.

---

## 10. Do Not Modify These Files Blindly (High Risk)

- **`lib/store.ts`**: The absolute core of Edibio. One infinite loop or improper array mutation here crashes the entire app. Never mutate state directly (always use Zustand `set(state => ...)`).
- **`components/MongoSync.tsx`**: The `safeMerge` logic is brutally specific. If you alter how it matches IDs, you will wipe out users' offline data on the next polling attempt.
- **`app/api/sync/route.ts`**: The `bulkWrite` operation with `upsert: true` assumes a specific ID format (`_id` vs `id`). If you map the IDs incorrectly during the POST loop, MongoDB will create duplicate ghosts.

---

## 11. Barcode Product Enrichment System

> **Design intent:** Online product enrichment + local/offline HSN/GST suggestion. External lookups are best-effort. The local tax matcher works offline. A failed lookup never blocks saving.

### Architecture Flow

```mermaid
flowchart TD
    User[User types/scans barcode] -->|onBlur or Enter key| Handler[handleBarcodeLookup]
    Handler -->|GET /api/barcode?barcode=...| API[app/api/barcode/route.ts]
    API -->|Stage 1| OFF[Open Food Facts\nworld.openfoodfacts.org]
    OFF -->|Found| Norm[Normalize name/brand/categories]
    OFF -->|Not found| UPC[UPCitemdb Trial\napi.upcitemdb.com]
    UPC -->|Found| Norm
    UPC -->|Not found| NoResult[Return found:false]
    Norm -->|suggestHsn name+brand+cats| Match[lib/matchHsn.ts]
    Match --> HSN[lib/data/hsnMaster.json]
    HSN --> Result[Return enrichment result]
    Result --> Form[Inventory Form]
    Form -->|Only empty fields| Hydrate[Smart field hydration]
    NoResult -->|Toast info message| Form
```

### Files Involved

| File | Responsibility |
|---|---|
| `app/api/barcode/route.ts` | Server-side proxy. Calls OFF, falls back to UPC, runs `suggestHsn`, returns normalized result |
| `lib/matchHsn.ts` | Pure function. Scores every `hsnMaster.json` entry via keyword + category matching. Returns best `HsnSuggestion` or `null` |
| `lib/data/hsnMaster.json` | Static regulatory dataset. ~55 entries covering FMCG, grocery, restaurant, personal care, and household goods |
| `app/company/inventory/page.tsx` | Mounts `handleBarcodeLookup`, triggers on `onBlur`/`Enter`, hydrates form fields |

### Smart Hydration Rules (Never Overwrites User Input)

```text
Field          | Autofill condition
-----------    | ------------------
name           | Only if form.name === ''
brand          | Only if form.brand === ''
category       | Only if form.category === ''
hsnCode        | Only if form.hsnCode === ''
gstRate        | Only if form.gstRate === '0' (the default)
```

If the user has already typed anything, that field is kept unchanged.

### Tax Confidence Levels

| Confidence | Score Threshold | Meaning |
|---|---|---|
| `high` | score > 25 | Keyword matched directly. Very likely correct. |
| `medium` | score 15–25 | Category match. Possibly correct; verify. |
| `low` | score < 15 | Marginal match. User should confirm. |
| `none` | No match | HSN/GST left blank. |

When `confidence !== 'none'` and a suggestion was applied, the form displays a purple notice:
> ⚡ HSN & GST are *suggested* based on product category — please verify before saving.

### External API Limitations

| API | Tier Used | Rate Limit | Notes |
|---|---|---|---|
| Open Food Facts | Free, no auth | Generous | Best for Indian FMCG. Barcode must be registered in OFF database. |
| UPCitemdb | Trial (no key) | 100 req/day per IP | Fallback only. General goods. Do not use as primary source in production. |

### Offline Behavior

When the device is offline:
- `handleBarcodeLookup` fires a `fetch` to `/api/barcode` (a Next.js server route).
- The server itself will fail to reach OFF/UPCitemdb since it has no internet.
- The API returns an error or timeout.
- `handleBarcodeLookup` catches this silently in its `catch` block.
- **The form remains fully usable.** Nothing is blocked.
- `lib/matchHsn.ts` is statically imported—it always works offline if the user types a name first and manually triggers.

### Adding More HSN Entries

To add new product categories to the local matcher:
1. Open `lib/data/hsnMaster.json`.
2. Add a new JSON object following the existing schema:
   ```json
   {
     "hsnCode": "XXXX",
     "description": "Official statutory description",
     "gstRate": 18,
     "categories": ["category1", "category2"],
     "keywords": ["brand name", "generic name"],
     "priority": 5
   }
   ```
3. No build step required — it's a static import.
4. Update the `description` comment at the top of the file to record the modification date and source.

### Troubleshooting Barcode Lookup

| Problem | Where to Look |
|---|---|
| Barcode typed but no autofill | Check Network tab for `GET /api/barcode` — did it fire? Check `handleBarcodeLookup` in inventory page. |
| Product found (toast shows) but fields didn't fill | Form fields were not empty. Hydration is intentionally skipped. Check the hydration conditions in `setForm`. |
| HSN filled but wrong | Check `lib/matchHsn.ts` scoring. Add a more specific keyword to `hsnMaster.json`. |
| Open Food Facts not finding product | Indian barcodes vary; try scanning with a real physical scanner. UPCitemdb will be tried as fallback. |
| 429 Too Many Requests from UPCitemdb | Trial tier limit hit. The error is silently caught; users can still enter manually. In production, consider caching results or upgrading to a paid plan. |

