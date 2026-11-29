'use client';
import { useEffect, useState } from 'react';
import { useStore } from '@/lib/store';
import { useSubscription } from '@/lib/subscription';
import { usePathname, useRouter } from 'next/navigation';
import { Lock } from 'lucide-react';

export default function TrialGuard({ children }: { children: React.ReactNode }) {
    const { user, isAuthenticated, isHydrating } = useStore();
    const { subscription } = useSubscription();
    const pathname = usePathname();
    const router = useRouter();
    const [isExpired, setIsExpired] = useState(false);

    useEffect(() => {
        // Do not check or pop up while store is hydrating
        if (isHydrating) {
            setIsExpired(false);
            return;
        }

        if (isAuthenticated && user) {
            // Bypass for admin, staff, and manager roles
            if (user.role === 'admin' || user.role === 'staff' || user.role === 'manager') {
                setIsExpired(false);
                return;
            }

            // Active plan flags (PRO, Premium, lifetime, free, or active subscription status)
            if (
                (user as any).plan === 'pro' ||
                (user as any).plan === 'premium' ||
                (user as any).isPro === true ||
                (user as any).subscriptionStatus === 'active' ||
                user.subscriptionType === 'lifetime' ||
                user.subscriptionType === 'free'
            ) {
                setIsExpired(false);
                return;
            }

            const now = Date.now();

            // Check subscriptionExpiresAt timestamp
            if (user.subscriptionExpiresAt) {
                if (new Date(user.subscriptionExpiresAt).getTime() > now) {
                    setIsExpired(false);
                    return;
                }
            }

            // Check trialExpiresAt timestamp
            if (user.trialExpiresAt) {
                if (new Date(user.trialExpiresAt).getTime() > now) {
                    setIsExpired(false);
                    return;
                } else {
                    // Explicitly expired
                    setIsExpired(true);
                    return;
                }
            }

            // Check local Zustand subscription state
            if (subscription && subscription.isActive) {
                if (new Date(subscription.endDate).getTime() > now) {
                    setIsExpired(false);
                    return;
                } else {
                    setIsExpired(true);
                    return;
                }
            }

            // Default fallback for active users without explicit expiration date set
            setIsExpired(false);
        } else {
            setIsExpired(false);
        }
    }, [user, isAuthenticated, isHydrating, subscription, pathname]);

    return (
        <>
            {children}
            {isExpired && !pathname?.startsWith('/subscription') && (
                <div style={{
                    position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(26, 26, 46, 0.95)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(10px)',
                    padding: 16
                }}>
                    <div style={{ background: 'white', padding: '36px 28px', borderRadius: '24px', maxWidth: 440, width: '100%', textAlign: 'center', boxShadow: '0 24px 64px rgba(0,0,0,0.4)' }}>
                        <div style={{ width: 72, height: 72, borderRadius: 999, background: '#FEF2F2', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px', border: '6px solid #FFF5F5' }}>
                            <Lock size={30} color="#DC2626" />
                        </div>
                        <h2 style={{ fontSize: 22, fontWeight: 900, color: '#1A1A2E', marginBottom: 10 }}>Subscription Ended</h2>
                        <p style={{ color: '#4A5568', fontSize: 14, marginBottom: 28, lineHeight: 1.6 }}>
                            Your trial or subscription period has ended. Upgrade your plan to unlock full access to billing, inventory, and reports.
                        </p>
                        <button
                            onClick={() => router.push('/subscription')}
                            style={{ background: 'linear-gradient(135deg, #4285F4, #34A853)', color: 'white', padding: '14px 28px', borderRadius: '14px', border: 'none', fontWeight: 800, fontSize: 15, width: '100%', cursor: 'pointer', boxShadow: '0 8px 20px rgba(66, 133, 244, 0.3)' }}>
                            Upgrade & Renew Subscription →
                        </button>
                    </div>
                </div>
            )}
        </>
    );
}
