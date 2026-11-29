'use client';
import Sidebar from './Sidebar';
import Topbar from './Topbar';
import BottomNav from './BottomNav';
import Tutorial from './Tutorial';
import KeyboardShortcuts from './KeyboardShortcuts';
import { ConfirmDialog } from './ConfirmDialog';
import AutoBackup from './AutoBackup';
import { useState, useEffect } from 'react';
import { useStore, useActiveCompany } from '@/lib/store';
import { canAccess } from '@/components/FeatureGate';
import Link from 'next/link';
import { X, Lock, Smartphone, ShieldAlert } from 'lucide-react';
import { useRouter, usePathname } from 'next/navigation';

interface AppLayoutProps {
    children: React.ReactNode;
    title?: string;
}

function DemoBanner() {
    const { isDemo, demoExpiresAt } = useStore();
    const [dismissed, setDismissed] = useState(false);
    const [minsLeft, setMinsLeft] = useState(60);

    useEffect(() => {
        if (!isDemo || !demoExpiresAt) return;
        const tick = () => {
            const ms = new Date(demoExpiresAt).getTime() - Date.now();
            setMinsLeft(Math.max(0, Math.ceil(ms / 60000)));
        };
        tick();
        const id = setInterval(tick, 30000);
        return () => clearInterval(id);
    }, [isDemo, demoExpiresAt]);

    if (!isDemo || dismissed) return null;

    return (
        <div style={{
            background: 'linear-gradient(135deg, #065F46 0%, #047857 100%)',
            color: 'white', padding: '10px 16px',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
            fontSize: 13, fontWeight: 600,
        }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>🎯</span>
                <span>Demo Mode — <strong>{minsLeft} min{minsLeft !== 1 ? 's' : ''} remaining</strong>. Your data won't be saved.</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Link href="/subscription" style={{
                    background: 'rgba(255,255,255,0.15)', color: 'white',
                    padding: '5px 14px', borderRadius: 8, textDecoration: 'none',
                    fontWeight: 700, fontSize: 12, border: '1px solid rgba(255,255,255,0.3)',
                    whiteSpace: 'nowrap',
                }}>
                    Sign Up Free →
                </Link>
                <button onClick={() => setDismissed(true)} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.7)', cursor: 'pointer', padding: 2 }}>
                    <X size={14} />
                </button>
            </div>
        </div>
    );
}

function SubscriptionGuard({ children }: { children: React.ReactNode }) {
    const { user, isDemo } = useStore();
    const router = useRouter();
    const [isDesktop, setIsDesktop] = useState(false);

    useEffect(() => {
        setIsDesktop(window.innerWidth > 768);
        const handleResize = () => setIsDesktop(window.innerWidth > 768);
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    if (isDemo || !user || user.role === 'admin' || user.role === 'staff' || user.role === 'manager') return <>{children}</>;

    const isLifeTimeOrFree = user.subscriptionType === 'lifetime' || user.subscriptionType === 'free';

    // Check which expiry to use. Only use trial if they have no subscription date and aren't lifetime/free.
    let expiryStr = user.subscriptionExpiresAt;
    if (!expiryStr && !isLifeTimeOrFree && user.trialExpiresAt) {
        expiryStr = user.trialExpiresAt;
    }

    const isExpired = (!isLifeTimeOrFree && expiryStr) ? new Date(expiryStr).getTime() < Date.now() : false;

    let daysLeft = 0;
    if (expiryStr) {
        const ms = new Date(expiryStr).getTime() - Date.now();
        daysLeft = Math.ceil(ms / 86400000);
    }

    // Is it entirely expired?
    if (isExpired) {
        return (
            <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#F8F9FA', padding: 20, textAlign: 'center' }}>
                <ShieldAlert size={64} color="#E53E3E" style={{ marginBottom: 20 }} />
                <h1 style={{ fontSize: 28, fontWeight: 900, color: '#1A1A2E', marginBottom: 12 }}>Your Access has Expired!</h1>
                <p style={{ color: '#718096', maxWidth: 400, marginBottom: 24, lineHeight: 1.5 }}>
                    Your free trial or subscription plan has come to an end. Upgrade your plan now to regain access to your dashboard and generate invoices.
                </p>
                <button onClick={() => router.push('/subscription')} style={{ background: '#4285F4', color: 'white', padding: '12px 24px', borderRadius: 8, border: 'none', fontWeight: 800, cursor: 'pointer', fontSize: 16 }}>
                    View Subscription Plans
                </button>
            </div>
        );
    }

    // Is it mobile/basic plan trying to use desktop?
    const subType = (user.subscriptionType || '').toLowerCase();
    const isMobileOnlyPlan = subType === 'mobile' || subType === 'basic';
    if (isMobileOnlyPlan && isDesktop) {
        return (
            <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#F8F9FA', padding: 20, textAlign: 'center' }}>
                <Smartphone size={64} color="#D69E2E" style={{ marginBottom: 20 }} />
                <h1 style={{ fontSize: 28, fontWeight: 900, color: '#1A1A2E', marginBottom: 12 }}>Edibio Basic — Mobile Only Plan</h1>
                <p style={{ color: '#718096', maxWidth: 420, marginBottom: 24, lineHeight: 1.5 }}>
                    Your current <strong>Edibio Basic Plan (₹249/mo)</strong> is designed specifically for mobile devices. To manage your business from a Desktop/Laptop, please upgrade to <strong>Edibio Suite Pro</strong> or <strong>Ultra</strong>.
                </p>
                <div style={{ display: 'flex', gap: 12 }}>
                    <button onClick={() => router.push('/subscription')} style={{ background: '#3B82F6', color: 'white', padding: '12px 24px', borderRadius: 8, border: 'none', fontWeight: 800, cursor: 'pointer', fontSize: 15 }}>
                        Upgrade to Pro / Ultra →
                    </button>
                    <button onClick={() => router.push('/companies')} style={{ background: 'white', color: '#1A1A2E', padding: '12px 24px', borderRadius: 8, border: '1px solid #E2E8F0', fontWeight: 800, cursor: 'pointer', fontSize: 15 }}>
                        Back to Portal
                    </button>
                </div>
            </div>
        );
    }

    return (
        <>
            {/* Show an automatic payment alert 5 days prior */}
            {(daysLeft > 0 && daysLeft <= 5) && (
                <div style={{ background: '#FEF3C7', color: '#92400E', padding: '10px 16px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontSize: 13, fontWeight: 700 }}>
                    <Lock size={16} /> Subscription expiring in {daysLeft} days. Don't lose access! <Link href="/subscription" style={{ color: '#D97706', textDecoration: 'underline' }}>Renew Now</Link>
                </div>
            )}
            {children}
        </>
    );
}

import EdibAIChat from './EdibAIChat';

export default function AppLayout({ children, title }: AppLayoutProps) {
    const { user, isDemo } = useStore();
    const [sidebarOpen, setSidebarOpen] = useState(false);
    // Always start as false (matches SSR). Read persisted state after mount to avoid hydration mismatch.
    const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
    const pathname = usePathname();
    const company = useActiveCompany();
    const router = useRouter();

    useEffect(() => {
        if (company && company.type === 'Logistics') {
            if (pathname.startsWith('/company/dashboard')) {
                router.replace('/logistics/tracking');
            } else if (pathname.startsWith('/company/inventory')) {
                router.replace('/logistics/vehicles');
            } else if (pathname.startsWith('/company/expenses')) {
                router.replace('/logistics/fuel');
            } else if (pathname.startsWith('/company/parties')) {
                router.replace('/logistics/drivers');
            } else if (pathname.startsWith('/company/reports')) {
                router.replace('/logistics/analytics');
            } else if (pathname.startsWith('/company/settings')) {
                router.replace('/logistics/settings');
            } else if (pathname.startsWith('/company/help')) {
                router.replace('/logistics/settings');
            }
        }
    }, [company, pathname, router]);

    useEffect(() => {
        const stored = localStorage.getItem('sidebar_collapsed');
        if (stored === 'true') setSidebarCollapsed(true);
    }, []);

    const toggleDesktopSidebar = () => {
        const next = !sidebarCollapsed;
        setSidebarCollapsed(next);
        localStorage.setItem('sidebar_collapsed', String(next));
    };

    const isDashboard = pathname === '/company/dashboard' || pathname === '/company/dashboard/';
    const isCustomLayout = isDashboard && company && ['Restaurant', 'Bakery', 'Logistics'].includes(company.type);

    const hasEddieAI = canAccess('ai_analytics', user, isDemo);

    if (isCustomLayout) {
        return (
            <div style={{ background: '#F8FAFC', minHeight: '100vh' }}>
                <AutoBackup />
                <KeyboardShortcuts />
                <ConfirmDialog />
                {hasEddieAI && <EdibAIChat />}
                <SubscriptionGuard>
                    {children}
                </SubscriptionGuard>
            </div>
        );
    }

    return (
        <div className={`app-shell${sidebarCollapsed ? ' sidebar-is-collapsed' : ''}`}>
            <AutoBackup />
            <KeyboardShortcuts />
            <Tutorial />
            <ConfirmDialog />
            {hasEddieAI && <EdibAIChat />}
            <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} isCollapsed={sidebarCollapsed} />
            <main className="app-main">
                <DemoBanner />
                <Topbar
                    title={title}
                    onMenuOpen={() => setSidebarOpen(true)}
                    onDesktopToggle={toggleDesktopSidebar}
                    isSidebarCollapsed={sidebarCollapsed}
                />
                <div className="app-content" style={{ padding: 0 }}>
                    <SubscriptionGuard>
                        <div className="app-content-inner">
                            {children}
                        </div>
                    </SubscriptionGuard>
                </div>
            </main>
            <BottomNav isHidden={sidebarOpen} />
        </div>
    );
}
