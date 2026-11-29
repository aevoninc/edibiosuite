# Edibio Architecture & Sync Mechanism Guide

This guide is designed to help developers understand the core architecture of Edibio, particularly focusing on state management, IndexedDB persistence, and the MongoDB Cloud Sync engine. Read this to understand how data flows and how to debug or add new features safely.

## 1. Overall Architecture Overview
Edibio is an offline-first Next.js web application.
- **Frontend State:** `Zustand` (Global State Management)
- **Local Storage / Offline:** `IndexedDB` (via `idb-keyval` integrated into Zustand using `zustand/middleware` persist)
- **Cloud Database:** `MongoDB Atlas` (via Mongoose models in `lib/models.ts`)
- **Sync Engine:** A custom sync script (`MongoSync.tsx` + `app/api/sync/route.ts`) that orchestrates two-way syncing between the local IndexedDB data and the Cloud MongoDB.

**Core Philosophy:** 
Data is always read from and written to the local Zustand state first. This makes the UI extremely fast and responsive. The `MongoSync` component quietly pushes changes to the cloud and pulls updates from other devices in the background.

---

## 2. The Data Flow (Creating & Syncing Data)

When a user performs an action (e.g., creating an invoice or a party):

1. **User Action (UI):** The UI components (like `Billing`, `Parties`) call a Zustand action from `lib/store.ts` (e.g., `addInvoice()`, `addParty()`).
2. **Local State Update:** 
   - `lib/store.ts` updates its internal state. 
   - Because it uses the `persist` middleware with `idbStorage`, Zustand *automatically* serializes the state to IndexedDB (`idb-keyval`).
   - The store updates its `lastModified` timestamp in the state.
3. **Triggering Sync (Push):**
   - The `addInvoice()` action usually calls `syncAfter(get)` which triggers the global `window.triggerEdibioCloudSync()`.
   - Alternatively, `MongoSync.tsx` subscribes to the Zustand state. When it detects a change in `lastModified`, it sets a 5-second debounce timer.
   - After 5 seconds, the `sync()` function POSTs the local payload to `/api/sync`.
4. **Cloud Database Update (MongoDB):**
   - `app/api/sync/route.ts` (POST) receives the payload.
   - It performs `bulkWrite(upsert: true)` on matching Mongoose models. 
   - It updates the items and sends back the exact `updatedAt` timestamp from the server.
5. **Background Polling (Pull):**
   - `MongoSync.tsx` also polls `/api/sync` (GET) every 20 seconds.
   - If the server has a newer timestamp, it downloads the cloud data.
   - It safely **merges** the cloud data with the local data (giving priority to cloud versions of existing records, but preserving local-only records that haven't pushed yet).

---

## 3. Important Design Patterns

### `lib/store.ts` (The Brain)
- **Store Shape:** Contains top-level arrays for `companies`, `invoices`, `parties`, `products`, etc.
- **Getters:** Uses hooks like `useActiveCompany()` or `useCompanyData('invoices')` strictly because the multi-company architecture stores *everything* in one flat list. `useCompanyData` automatically filters the list for the currently active company/branch.
- **Computed Safety:** `store.ts` acts as a backend regarding calculations. E.g., `addInvoice` recalculates totals, validates payments against grand total, adjusts stock, and recalculates party balances dynamically locally before pushing to the cloud.

### `MongoSync.tsx` & `pull()` / `sync()`
This is a headless component rendered inside the AppLayout. It manages network connectivity and data marshaling.
- `pull()`: GET request. Compares `localTime` vs server `updatedAt` to fetch. Uses `safeMerge` to merge collections without wiping un-synced local documents.
- `sync()`: POST push. Pushes current Zustand items to the backend via UPSERT logic.
- `forceEdibioCloudSync()`: Exists globally on `window` to manually trigger a fresh pull and safe merge in case the user feels they are out of sync.

### The Backend Sync Route (`app/api/sync/route.ts`)
- **GET Request:** Calculates `cloudTime` based on the most recent `updatedAt` field across all requested collections and returns the `payload`.
- **POST Request:** Efficiently does bulk `updateOne` operations with `upsert: true`. 
- **Deletions:** Previously, the route did an implicit absence lookup (`deleteMany { _nin: incomingIds }`). This was removed to prevent multi-tab device races wiping un-synced data. If you need explicit deletions in the future, you should implement a `deletedIds` queue inside Zustand.

---

## 4. How to Debug Data Issues

### "Data Disappears on Reload"
- **Cause:** Zustand might not be hydrating properly from IndexedDB.
- **Check:** Look at Application > Storage > IndexedDB in Chrome DevTools. Check the `keyval-store` inside `edibio-store`. Check if your created item exists inside the JSON.

### "Data Disappears After 5-10 Seconds"
- **Cause:** This implies the local save succeeded, but the `pull()` operation from `MongoSync.tsx` overwrote your local state with older cloud state before your item could be pushed via `sync()`.
- **Check:** The `safeMerge` function in `MongoSync.tsx`. Ensure the ID being generated locally (using `uid()`) is matching expected formats and the object is being merged correctly by evaluating `!cloudIds.has(i.id)`.

### "Changes Revert to Old Values"
- **Cause:** Cloud conflict. The 5-second debounce might be ignoring your rapid UI updates, while the background pull kicks in and pulls down an older cloud version, replacing your local changes (because cloud records overwrite local records with the same ID).

### Manual Troubleshooting Tools
- **Force Sync:** Use `window.forceEdibioCloudSync()` in the console. 
- **Check Logs:** The sync operations output `[MongoSync]` logs into the browser console. Observe `updatedAt` vs `localTime` printouts to understand the timestamp dance.

## 5. Adding New Features

If you need to add a new entity (e.g., `Tasks`):

1. **Frontend Types:** Add the interface to `lib/types.ts`.
2. **Store State:** Add `tasks: Task[]` and methods `addTask()`, `updateTask()`, `deleteTask()` to `EdibioState` in `lib/store.ts`. Ensure mutations update `lastModified` and call `syncAfter(get)`.
3. **Backend Schema:** Create a Mongoose schema and model in `lib/models.ts` (`TaskData`).
4. **API Route (Sync):** 
   - Add `TaskData.find()` to the `Promise.all` in the `GET` block of `app/api/sync/route.ts`.
   - Add `syncCollection(TaskData, tasks, dataFilter)` in the `POST` block.
5. **MongoSync:** 
   - Add `'tasks'` to `mergeKeys` array inside `pull()` and `forceEdibioCloudSync()` in `MongoSync.tsx` so pulling safely integrates your items.
   - Include `tasks: state.tasks` in the POST payload under `sync()`.
