'use client';

import { useEffect, useRef, useCallback } from 'react';
import { useStore } from '@/lib/store';
import toast from 'react-hot-toast';
import { authenticatedFetch } from '@/lib/api-client';

export default function MongoSync() {
    const {
        isHydrating, isAuthenticated, user, isDemo,
        setLastSyncedAt, setSyncStatus, setSyncError
    } = useStore();

    const prevStateStr = useRef<string>('');
    const hasHydrated = useRef(false);
    const pullInProgress = useRef(false);
    const syncInProgress = useRef(false);

    const pull = useCallback(async () => {
        if (!isAuthenticated || !user?.uid || isDemo) return;
        if (pullInProgress.current) return;
        // Skip network fetch gracefully if the navigator is explicitly offline
        if (typeof window !== 'undefined' && !navigator.onLine) {
            return;
        }
        pullInProgress.current = true;
        try {
            const s = useStore.getState();
            const activeCompanyId = s.activeCompanyId;
            const isStaff = Boolean(s.user?.isTeamMember);
            if (isStaff && !activeCompanyId) {
                return;
            }

            const res = await authenticatedFetch('/api/sync');
            if (!res.ok) {
                if (res.status === 404) {
                    // New user or wiped account
                    return;
                }
                throw new Error('Cloud fetch failed');
            }

            const data = await res.json();
            const cloudState = data.payload;
            const cloudTime = data.updatedAt || 0;
            const localTime = parseInt(localStorage.getItem(`mongo_sync_ts_${user.uid}`) || '0', 10);
            const localModifiedAtSync = parseInt(
                localStorage.getItem(`mongo_local_modified_${user.uid}`) || String(localTime),
                10
            );
            const hasLocalRecords = [
                s.companies, s.parties, s.products, s.invoices, s.expenses,
                s.agencyClients, s.agencyProjects, s.purchaseOrders, s.stockTransfers,
            ].some(items => items.length > 0) ||
                s.templates.some(template => Boolean(template.companyId));
            const localHasPendingChanges = localTime > 0
                ? s.lastModified > localModifiedAtSync
                : hasLocalRecords;

            if (localHasPendingChanges && localTime > 0 && cloudTime > localTime) {
                setSyncStatus('error');
                setSyncError('Sync conflict: cloud data changed after this device last synced. Local changes are preserved.');
                return;
            }

            // Always pull if:
            //  - This is a new/fresh device (localTime === 0)
            //  - Cloud data is newer than local data
            //  - We have no local companies but cloud has them
            const shouldPull = localTime === 0 || cloudTime > localTime || (s.companies.length === 0 && (cloudState.companies?.length ?? 0) > 0);
            if (shouldPull && cloudState) {
                const currentState = useStore.getState();
                const pendingDeletes = (currentState.syncDeletions || []).filter(item => item.userId === user.uid);
                const deletedIds = new Set(pendingDeletes.map(item => `${item.collection}:${item.recordId}`));
                const deletedCompanyIds = new Set(pendingDeletes
                    .filter(item => item.collection === 'companies')
                    .map(item => item.recordId));
                const safeMerge = (collection: string, cloudItems: any[] = [], localItems: any[] = []) => {
                    const isDeleted = (item: any) =>
                        deletedIds.has(`${collection}:${item.id}`) ||
                        (item.companyId && deletedCompanyIds.has(item.companyId));
                    const merged = new Map<string, any>();
                    cloudItems.filter(item => !isDeleted(item)).forEach(item => merged.set(item.id, item));
                    localItems.filter(item => !isDeleted(item)).forEach(item => {
                        if (localHasPendingChanges || !merged.has(item.id)) merged.set(item.id, item);
                    });
                    return Array.from(merged.values());
                };
                const scopeLocalItems = (collection: string, items: any[]) => !isStaff
                    ? items
                    : items.filter((item: any) => collection === 'companies'
                        ? item.id === activeCompanyId
                        : collection === 'templates'
                            ? !item.companyId || item.companyId === activeCompanyId
                            : item.companyId === activeCompanyId);

                const merged: any = {};
                const mergeKeys = ['companies', 'parties', 'products', 'invoices', 'expenses', 'agencyClients', 'agencyProjects', 'purchaseOrders', 'stockTransfers', 'templates'];

                mergeKeys.forEach(k => {
                    const localItems = (currentState[k as keyof typeof currentState] || []) as any[];
                    const scopedLocalItems = scopeLocalItems(k, localItems);
                    merged[k] = safeMerge(k, cloudState[k], scopedLocalItems);
                });

                if (cloudState.user) merged.user = cloudState.user;
                if (cloudState.aiApiKey) merged.aiApiKey = cloudState.aiApiKey;
                if (cloudState.aiUsageCount !== undefined) merged.aiUsageCount = cloudState.aiUsageCount;
                if (cloudState.primarySwapCount !== undefined) merged.primarySwapCount = cloudState.primarySwapCount;

                const hasLocalOnlyRecords = mergeKeys.some(key => {
                    const cloudIds = new Set((cloudState[key] || []).map((item: any) => item.id));
                    const localItems = (currentState[key as keyof typeof currentState] || []) as any[];
                    const scopedItems = scopeLocalItems(key, localItems);
                    return scopedItems.some((item: any) =>
                        !(key === 'templates' && !item.companyId) &&
                        !cloudIds.has(item.id) && !deletedIds.has(`${key}:${item.id}`)
                    );
                });
                const hasLocalRecordsToPush = localHasPendingChanges && mergeKeys.some(key => {
                    const cloudIds = new Set((cloudState[key] || []).map((item: any) => item.id));
                    const localItems = (currentState[key as keyof typeof currentState] || []) as any[];
                    return scopeLocalItems(key, localItems).some((item: any) =>
                        cloudIds.has(item.id) && !(key === 'templates' && !item.companyId)
                    );
                });
                const nextModified = hasLocalOnlyRecords || hasLocalRecordsToPush || data.isNewUser
                    ? Math.max(Date.now(), currentState.lastModified + 1)
                    : currentState.lastModified;
                useStore.setState({ ...merged, lastModified: nextModified });
                setLastSyncedAt(cloudTime);
                setSyncError(null);
                localStorage.setItem(`mongo_sync_ts_${user.uid}`, cloudTime.toString());
                localStorage.setItem(`mongo_local_modified_${user.uid}`, currentState.lastModified.toString());

                // Auto-set activeCompanyId on new device if not already set
                if (!currentState.activeCompanyId && (merged.companies?.length ?? 0) > 0) {
                    useStore.setState({ activeCompanyId: merged.companies[0].id });
                }
            }
        } catch (err: any) {
            // Use warn string representation to prevent Next.js dev overlay interruptions during disconnections
            console.warn('[MongoSync] Pull failed/offline:', err?.message || err);
        } finally {
            pullInProgress.current = false;
        }
    }, [isAuthenticated, user?.uid, isDemo, setLastSyncedAt, setSyncStatus, setSyncError]);

    const sync = useCallback(async (showToast = true) => {
        if (!isAuthenticated || !user?.uid || isDemo) return;
        // Skip network fetch gracefully if the navigator is explicitly offline
        if (typeof window !== 'undefined' && !navigator.onLine) {
            return;
        }

        const localTime = parseInt(localStorage.getItem(`mongo_sync_ts_${user.uid}`) || '0', 10);
        if (localTime === 0) {
            console.log('[MongoSync] Skipping push sync since first pull is pending');
            return;
        }

        if (syncInProgress.current) return;
        syncInProgress.current = true;
        try {
            setSyncStatus('syncing');
            const state = useStore.getState();
            const activeCompanyId = state.activeCompanyId;
            const isStaff = Boolean(state.user?.isTeamMember);
            const companies = isStaff
                ? state.companies.filter(company => company.id === activeCompanyId)
                : state.companies;
            const companyIds = new Set(companies.map(company => company.id));
            const scopeItems = (items: any[]) => items.filter((item: any) =>
                companyIds.has(item.companyId) && (!isStaff || item.companyId === activeCompanyId)
            );
            const sentDeletions = (state.syncDeletions || []).filter(item => item.userId === user.uid);
            const modifiedAtPush = state.lastModified;

            const payload = {
                user: isStaff ? undefined : state.user,
                companies,
                parties: scopeItems(state.parties),
                products: scopeItems(state.products),
                invoices: scopeItems(state.invoices),
                expenses: scopeItems(state.expenses),
                agencyClients: scopeItems(state.agencyClients),
                agencyProjects: scopeItems(state.agencyProjects),
                templates: scopeItems(state.templates.filter(template => template.companyId)),
                purchaseOrders: scopeItems(state.purchaseOrders),
                stockTransfers: scopeItems(state.stockTransfers),
                aiApiKey: state.aiApiKey,
                aiUsageCount: state.aiUsageCount,
                primarySwapCount: state.primarySwapCount,
                deletions: sentDeletions.map(({ userId: _userId, ...deletion }) => deletion)
            };

            if (isStaff && !activeCompanyId) {
                setSyncStatus('saved');
                return;
            }

            const res = await authenticatedFetch('/api/sync', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    localTime,
                    payload
                })
            });

            if (!res.ok) {
                const data = await res.json();
                throw new Error(data.error || 'Sync Failed');
            }

            const { updatedAt } = await res.json();
            setLastSyncedAt(updatedAt);
            localStorage.setItem(`mongo_sync_ts_${user.uid}`, updatedAt.toString());
            localStorage.setItem(`mongo_local_modified_${user.uid}`, modifiedAtPush.toString());
            useStore.getState().clearSyncDeletions(sentDeletions.map(item => item.id));
            setSyncError(null);
            setSyncStatus('saved');
            if (showToast) toast.success('Cloud Synced');
        } catch (err: any) {
            // Use warn string representation to prevent Next.js dev overlay interruptions during disconnections
            console.warn('[MongoSync] Push sync failed/offline:', err?.message || err);
            setSyncStatus('error');
            setSyncError(err.message || 'Offline');
            if (showToast) {
                const isConflict = err.message && err.message.includes('Conflict');
                toast.error(isConflict ? 'Cloud data changed elsewhere. Local edits were kept.' : 'Sync Offline/Error');
            }
        } finally {
            syncInProgress.current = false;
        }
    }, [isAuthenticated, user?.uid, isDemo, setLastSyncedAt, setSyncStatus, setSyncError]);

    // Initial cloud pull (only runs AFTER local hydration completes)
    useEffect(() => {
        if (isHydrating) return; // Wait until local IndexedDB is fully loaded!

        if (!isAuthenticated || !user?.uid || isDemo) {
            hasHydrated.current = false;
            return;
        }

        if (hasHydrated.current) return;
        hasHydrated.current = true;

        (async () => {
            if (navigator.onLine) {
                await pull();
            }
        })();
    }, [isHydrating, isAuthenticated, user?.uid, isDemo, pull]);

    // Live Update Polling (Check Cloud every 20s)
    useEffect(() => {
        if (!isAuthenticated || isDemo) return;
        const interval = setInterval(() => pull(), 20000);
        return () => clearInterval(interval);
    }, [isAuthenticated, isDemo, pull]);

    useEffect(() => {
        if (!isAuthenticated || !user?.uid || isDemo) return;

        const retryPendingSync = () => {
            if (!navigator.onLine) return;
            const state = useStore.getState();
            if (state.syncError?.startsWith('Sync conflict:')) return;
            const acknowledgedLocalModified = parseInt(
                localStorage.getItem(`mongo_local_modified_${user.uid}`) || '0',
                10
            );
            const hasPendingDeletions = (state.syncDeletions || []).some(item => item.userId === user.uid);
            if (hasPendingDeletions || state.lastModified > acknowledgedLocalModified) {
                void sync(false);
            } else {
                void pull();
            }
        };
        const handleOnline = () => retryPendingSync();
        const handleVisibility = () => {
            if (document.visibilityState === 'visible') retryPendingSync();
        };
        const retryInterval = setInterval(retryPendingSync, 30000);

        window.addEventListener('online', handleOnline);
        document.addEventListener('visibilitychange', handleVisibility);
        return () => {
            clearInterval(retryInterval);
            window.removeEventListener('online', handleOnline);
            document.removeEventListener('visibilitychange', handleVisibility);
        };
    }, [isAuthenticated, user?.uid, isDemo, sync, pull]);

    // Auto sync on change
    useEffect(() => {
        if (!isAuthenticated || isDemo) return;
        let t: any;
        const sub = useStore.subscribe(state => {
            if (state.isHydrating) return;
            const sig = `${state.lastModified}`;
            if (sig !== prevStateStr.current) {
                prevStateStr.current = sig;
                if (t) clearTimeout(t);
                t = setTimeout(() => sync(), 5000);
            }
        });
        return () => {
            sub();
            if (t) clearTimeout(t);
        };
    }, [isAuthenticated, isDemo, sync]);

    // Merge cloud-only records, preserve local records, then explicitly force-push.
    useEffect(() => {
        (window as any).forceEdibioCloudSync = async () => {
            if (!isAuthenticated || !user?.uid) return;
            toast.loading('Merging local and cloud data...', { id: 'forcesync' });

            try {
                const s = useStore.getState();
                const activeCompanyId = s.activeCompanyId;

                const isStaff = Boolean(s.user?.isTeamMember);
                if (isStaff && !activeCompanyId) {
                    toast.error('No active company selected for staff sync', { id: 'forcesync' });
                    return;
                }

                const res = await authenticatedFetch('/api/sync');
                if (!res.ok) throw new Error('No cloud data found');

                const data = await res.json();
                const cloudState = data.payload;

                if (!cloudState) {
                    toast.error('No cloud data found.', { id: 'forcesync' });
                    return;
                }

                const currentState = useStore.getState();
                const merged: any = {};
                const mergeKeys = ['companies', 'parties', 'products', 'invoices', 'expenses', 'agencyClients', 'agencyProjects', 'purchaseOrders', 'stockTransfers', 'templates'];
                const pendingDeletes = (currentState.syncDeletions || []).filter(item => item.userId === user.uid);
                const deletedIds = new Set(pendingDeletes.map(item => `${item.collection}:${item.recordId}`));
                const deletedCompanyIds = new Set(pendingDeletes
                    .filter(item => item.collection === 'companies')
                    .map(item => item.recordId));
                let conflictingRecords = 0;
                const scopeLocalItems = (key: string, items: any[]) => !isStaff
                    ? items
                    : items.filter((item: any) => key === 'companies'
                        ? item.id === activeCompanyId
                        : key === 'templates'
                            ? !item.companyId || item.companyId === activeCompanyId
                            : item.companyId === activeCompanyId);

                mergeKeys.forEach(key => {
                    const localItems = (currentState[key as keyof typeof currentState] || []) as any[];
                    const scopedLocalItems = scopeLocalItems(key, localItems);
                    const mergedItems = new Map<string, any>();
                    (cloudState[key] || []).forEach((item: any) => {
                        if (!deletedIds.has(`${key}:${item.id}`) &&
                            !(item.companyId && deletedCompanyIds.has(item.companyId))) {
                            mergedItems.set(item.id, item);
                        }
                    });
                    scopedLocalItems.forEach((item: any) => {
                        if (deletedIds.has(`${key}:${item.id}`) ||
                            (item.companyId && deletedCompanyIds.has(item.companyId))) return;
                        if (mergedItems.has(item.id) &&
                            JSON.stringify(mergedItems.get(item.id)) !== JSON.stringify(item)) {
                            conflictingRecords += 1;
                        }
                        mergedItems.set(item.id, item);
                    });
                    merged[key] = Array.from(mergedItems.values());
                });

                if (conflictingRecords > 0 && !window.confirm(
                    `${conflictingRecords} record(s) differ between this device and MongoDB. Continue with local copies taking priority? Cloud-only records will be preserved.`
                )) {
                    toast.error('Force sync cancelled. Local data was not changed.', { id: 'forcesync' });
                    return;
                }

                if (currentState.user) merged.user = currentState.user;
                if (cloudState.aiApiKey) merged.aiApiKey = cloudState.aiApiKey;
                if (cloudState.aiUsageCount !== undefined) merged.aiUsageCount = cloudState.aiUsageCount;
                if (cloudState.primarySwapCount !== undefined) merged.primarySwapCount = cloudState.primarySwapCount;

                const serverTime = data.updatedAt || Date.now();
                useStore.setState({ ...merged, lastModified: Date.now() });
                const mergedState = useStore.getState();
                const companies = isStaff
                    ? mergedState.companies.filter(company => company.id === activeCompanyId)
                    : mergedState.companies;
                const companyIds = new Set(companies.map(company => company.id));
                const scopeItems = (items: any[]) => items.filter((item: any) =>
                    companyIds.has(item.companyId) && (!isStaff || item.companyId === activeCompanyId)
                );
                const deletions = (mergedState.syncDeletions || []).filter(item => item.userId === user.uid);
                const pushRes = await authenticatedFetch('/api/sync', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        localTime: serverTime,
                        force: true,
                        payload: {
                            user: isStaff ? undefined : mergedState.user,
                            companies,
                            parties: scopeItems(mergedState.parties),
                            products: scopeItems(mergedState.products),
                            invoices: scopeItems(mergedState.invoices),
                            expenses: scopeItems(mergedState.expenses),
                            agencyClients: scopeItems(mergedState.agencyClients),
                            agencyProjects: scopeItems(mergedState.agencyProjects),
                            templates: scopeItems(mergedState.templates.filter(template => template.companyId)),
                            purchaseOrders: scopeItems(mergedState.purchaseOrders),
                            stockTransfers: scopeItems(mergedState.stockTransfers),
                            aiApiKey: mergedState.aiApiKey,
                            aiUsageCount: mergedState.aiUsageCount,
                            primarySwapCount: mergedState.primarySwapCount,
                            deletions: deletions.map(({ userId: _userId, ...deletion }) => deletion),
                        },
                    }),
                });
                if (!pushRes.ok) {
                    const result = await pushRes.json();
                    throw new Error(result.error || 'Force sync failed');
                }
                const pushResult = await pushRes.json();
                setLastSyncedAt(pushResult.updatedAt);
                localStorage.setItem(`mongo_sync_ts_${user.uid}`, pushResult.updatedAt.toString());
                localStorage.setItem(`mongo_local_modified_${user.uid}`, mergedState.lastModified.toString());
                useStore.getState().clearSyncDeletions(deletions.map(item => item.id));
                setSyncError(null);
                setSyncStatus('saved');

                toast.success('Local and cloud data merged and synced.', { id: 'forcesync' });
            } catch (err) {
                console.error('[MongoSync] Force sync failed:', err);
                toast.error(err instanceof Error ? err.message : 'Sync failed. Check your connection.', { id: 'forcesync' });
            }
        };
        return () => { (window as any).forceEdibioCloudSync = null; };
    }, [isAuthenticated, user?.uid, setLastSyncedAt, setSyncError, setSyncStatus]);

    useEffect(() => {
        (window as any).triggerEdibioCloudSync = () => {
            if (!isAuthenticated || !user?.uid || isDemo) return;
            sync(false);
        };
        return () => { (window as any).triggerEdibioCloudSync = null; };
    }, [isAuthenticated, user?.uid, isDemo, sync]);

    return null;
}
