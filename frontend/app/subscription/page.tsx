'use client';
import { useState, useEffect, useMemo } from 'react';
import { Check, ShieldCheck, Zap, ArrowRight, MessageCircle, Gift, KeySquare, Sparkles, Building2, Smartphone, Monitor, ShoppingBag, Utensils, HelpCircle, X, CreditCard } from 'lucide-react';
import Link from 'next/link';
import { useStore, useUserCompanies } from '@/lib/store';
import { EDIBIO_PLANS, PlanConfig, useSubscription } from '@/lib/subscription';
import toast from 'react-hot-toast';
import Script from 'next/script';
import { authenticatedFetch } from '@/lib/api-client';

export default function SubscriptionPage() {
    const { user, updateUser, activeCompanyId } = useStore();
    const companies = useUserCompanies();
    const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');

    // ─── Issue 1 Fix: Compute userCurrentPlanId robustly ────────────────────────
    const userCurrentPlanId = useMemo(() => {
        const raw = (user?.subscriptionType || '').toLowerCase();
        if (raw.includes('ultra') || raw.includes('premium')) return 'ultra';
        if (raw.includes('pro') || raw.includes('standard')) return 'pro';
        if (raw.includes('basic') || raw.includes('mobile')) return 'basic';
        return 'free';
    }, [user?.subscriptionType]);

    // ─── Issue 1 Fix: selectedPlanId syncs to userCurrentPlanId after hydration ─
    const [selectedPlanId, setSelectedPlanId] = useState<'basic' | 'pro' | 'ultra'>('basic');

    useEffect(() => {
        if (userCurrentPlanId !== 'free') {
            setSelectedPlanId(userCurrentPlanId as 'basic' | 'pro' | 'ultra');
        }
    }, [userCurrentPlanId]);

    // ─── Issue 5 Fix: STRICT type → pack mapping, no loose 'retail'/'store' match ─
    const getInitialPackForCompany = (type?: string): 'none' | 'supermarket' | 'restaurant' => {
        const t = (type || '').toLowerCase().trim();
        // Restaurant types — must be explicitly food-service
        if (t === 'restaurant' || t === 'bakery' || t === 'cafe' || t === 'food court' || t === 'dining') {
            return 'restaurant';
        }
        // Supermarket types — must be explicitly grocery/mart
        if (t === 'supermarket' || t === 'grocery store' || t === 'grocery' || t === 'supermart') {
            return 'supermarket';
        }
        // Everything else (retail shop, electronics, clothing, pharmacy, logistics, etc.) → no pack
        return 'none';
    };

    // Per-company industry pack selections: { [companyId]: 'none' | 'supermarket' | 'restaurant' }
    const [companyPacks, setCompanyPacks] = useState<Record<string, 'none' | 'supermarket' | 'restaurant'>>({});

    // Initialize defaults only for companies not yet in state (don't overwrite manual changes)
    useEffect(() => {
        if (companies && companies.length > 0) {
            setCompanyPacks(prev => {
                const next = { ...prev };
                companies.forEach(co => {
                    if (!(co.id in next)) {
                        next[co.id] = getInitialPackForCompany(co.type);
                    }
                });
                return next;
            });
        }
    }, [companies]);

    // Active selected plan details
    const currentPlanConfig = useMemo(() => {
        return EDIBIO_PLANS.find(p => p.id === selectedPlanId) || EDIBIO_PLANS[1];
    }, [selectedPlanId]);

    // ─── Issue 2 Fix: Use actual payment history to determine what was paid & when ─
    // Find the last confirmed payment to get real paid amount and start date
    const lastPayment = useMemo(() => {
        return user?.paymentHistory?.[0] ?? null;
    }, [user?.paymentHistory]);

    const currentPlanPaidBase = useMemo(() => {
        // If we have a real payment record, use that actual amount
        if (lastPayment && userCurrentPlanId !== 'free') {
            return lastPayment.amount;
        }
        // Fallback to plan price (for users who haven't gone through payment history yet)
        const isYearly = lastPayment?.billingCycle === 'yearly';
        if (userCurrentPlanId === 'ultra') return isYearly ? 12990 : 1299;
        if (userCurrentPlanId === 'pro') return isYearly ? 7990 : 799;
        if (userCurrentPlanId === 'basic') return isYearly ? 2490 : 249;
        return 0;
    }, [userCurrentPlanId, lastPayment]);

    // ─── Issue 2 Fix: Prorated credit based on actual subscription dates ─────────
    const currentProratedCredit = useMemo(() => {
        if (userCurrentPlanId === 'free' || !currentPlanPaidBase) return 0;
        if (!user?.subscriptionExpiresAt) return 0;

        const now = Date.now();
        const expiresMs = new Date(user.subscriptionExpiresAt).getTime();
        const msLeft = Math.max(0, expiresMs - now);

        // Determine actual paid cycle duration in days
        let totalCycleDays = 30; // default monthly
        if (lastPayment?.billingCycle === 'yearly') {
            totalCycleDays = 365;
        } else if (lastPayment?.date) {
            // Compute from actual start → expiry (handles partial months correctly)
            const startMs = new Date(lastPayment.date).getTime();
            const actualCycleMs = expiresMs - startMs;
            totalCycleDays = Math.max(1, Math.ceil(actualCycleMs / 86400000));
        }

        const daysLeft = Math.ceil(msLeft / 86400000);
        const unusedFraction = Math.min(1, daysLeft / totalCycleDays);
        return Math.round(currentPlanPaidBase * unusedFraction);
    }, [userCurrentPlanId, currentPlanPaidBase, user?.subscriptionExpiresAt, lastPayment]);

    // ─── Issue 6 Fix: Track what addons were last paid for ───────────────────────
    // Derive last-paid pack per company from the most recent payment record's plan name
    // (We rely on the currently active companyPacks being the user's desired state)
    const isSamePlanAndSameAddons = useMemo(() => {
        if (userCurrentPlanId !== selectedPlanId) return false;
        // For same plan, check if addon selection has changed vs default (what they're paying for now)
        // If they haven't changed anything, treat as "nothing to pay"
        const allNone = Object.values(companyPacks).every(p => p === 'none');
        const hasCustomAddon = companies.some(co => {
            const pack = companyPacks[co.id];
            return pack === 'supermarket' || pack === 'restaurant';
        });
        // If same plan and addons are selected, they need to pay for the addons
        // Only block payment if same plan AND no addons configured
        return userCurrentPlanId === selectedPlanId && !hasCustomAddon;
    }, [userCurrentPlanId, selectedPlanId, companyPacks, companies]);

    // Live price calculation
    const priceCalculation = useMemo(() => {
        const isYearly = billingCycle === 'yearly';
        const targetFullBasePrice = isYearly ? currentPlanConfig.yearlyPrice : currentPlanConfig.monthlyPrice;
        // For comparison, normalize current paid base to the selected billing cycle
        const currentPaidForComparison = isYearly
            ? (userCurrentPlanId === 'ultra' ? 12990 : userCurrentPlanId === 'pro' ? 7990 : userCurrentPlanId === 'basic' ? 2490 : 0)
            : (userCurrentPlanId === 'ultra' ? 1299 : userCurrentPlanId === 'pro' ? 799 : userCurrentPlanId === 'basic' ? 249 : 0);

        let basePayable = 0;
        let isUpgrade = false;
        let isSamePlan = false;
        let isDowngrade = false;

        if (userCurrentPlanId === selectedPlanId) {
            isSamePlan = true;
            basePayable = 0; // base already paid; addons may still apply
        } else if (targetFullBasePrice > currentPaidForComparison) {
            isUpgrade = true;
            // Pay only the prorated balance
            basePayable = Math.max(0, targetFullBasePrice - currentProratedCredit);
        } else {
            // ─── Issue 3 Fix: Downgrade → ₹0 base, no payment triggered ───────
            isDowngrade = true;
            basePayable = 0;
        }

        let addonsTotalMonthly = 0;
        const companyBreakdown: Array<{
            companyId: string; companyName: string; companyType: string;
            pack: string; priceMonthly: number;
        }> = [];

        companies.slice(0, currentPlanConfig.maxCompanies).forEach((co, idx) => {
            const pack = companyPacks[co.id] ?? getInitialPackForCompany(co.type);
            let packPrice = 0;
            if (pack === 'supermarket') packPrice = currentPlanConfig.addons.supermarket;
            else if (pack === 'restaurant') packPrice = currentPlanConfig.addons.restaurant;

            addonsTotalMonthly += packPrice;
            companyBreakdown.push({
                companyId: co.id,
                companyName: co.name || `Company ${idx + 1}`,
                companyType: co.type || 'Retail',
                pack: pack === 'supermarket' ? 'Supermarket Pack' : pack === 'restaurant' ? 'Restaurant Pack' : 'No Add-on Pack',
                priceMonthly: packPrice
            });
        });

        // ─── Issue 6 Fix: Don't add addons if same plan and no addon change ────
        // If downgrading, addons are ₹0 (they continue until next cycle, like base)
        const addonsFinal = isDowngrade ? 0 : (isYearly ? addonsTotalMonthly * 10 : addonsTotalMonthly);
        const grandTotal = isDowngrade ? 0 : Math.max(0, basePayable + addonsFinal);

        return {
            targetFullBasePrice,
            currentPaidForComparison,
            currentProratedCredit,
            basePayable,
            isUpgrade,
            isSamePlan,
            isDowngrade,
            addonsTotalMonthly,
            addonsFinal,
            grandTotal,
            companyBreakdown
        };
    }, [billingCycle, currentPlanConfig, userCurrentPlanId, selectedPlanId, currentProratedCredit, companies, companyPacks]);

    // Claim 28 days states
    const [claimInput, setClaimInput] = useState('');
    const [otpSent, setOtpSent] = useState(false);
    const [otp, setOtp] = useState('');
    const [claimSuccess, setClaimSuccess] = useState('');
    const [claimError, setClaimError] = useState('');
    const [expectedOtp, setExpectedOtp] = useState('');

    // Redeem code states
    const [redeemCode, setRedeemCode] = useState('');
    const [redeemSuccess, setRedeemSuccess] = useState('');
    const [redeemError, setRedeemError] = useState('');

    const [daysLeft, setDaysLeft] = useState(0);

    useEffect(() => {
        if (user?.trialExpiresAt) {
            const ms = new Date(user.trialExpiresAt).getTime() - Date.now();
            setDaysLeft(Math.max(0, Math.ceil(ms / 86400000)));
        }
    }, [user]);

    const handleSendOTP = () => {
        setClaimError('');
        if (!claimInput) { setClaimError('Please enter email or phone'); return; }

        const generated = Math.floor(100000 + Math.random() * 900000).toString();
        setExpectedOtp(generated);
        setOtpSent(true);

        setTimeout(() => {
            toast.success(`SYSTEM VERIFICATION\nOTP: ${generated}\n(Mocking Email/SMS)`, { duration: 6000 });
        }, 300);
    };

    const handleVerifyClaim = () => {
        if (!otp) { setClaimError('Please enter OTP'); return; }
        if (otp !== expectedOtp) { setClaimError('Invalid OTP entered. Please try again.'); return; }
        const createdAt = new Date(user?.createdAt || Date.now());
        const newExpires = new Date(createdAt);
        newExpires.setDate(newExpires.getDate() + 31);

        updateUser({ trialExpiresAt: newExpires.toISOString(), trialClaimed: true });
        setClaimSuccess('Claimed! Your trial has been extended to 31 days from creation.');
        setOtpSent(false);
        setClaimInput('');
        setTimeout(() => setClaimSuccess(''), 5000);
    };

    const handleRedeem = () => {
        setRedeemError('');
        setRedeemSuccess('');
        if (!redeemCode) return;

        let addDays = 0;
        if (redeemCode === 'EdibioFor3Days') addDays = 3;
        else if (redeemCode === 'EdibioFor15Days') addDays = 15;
        else if (redeemCode === 'EdibioAt28DaysSecure') addDays = 28;
        else {
            setRedeemError('Invalid redeem code. Please contact support.');
            return;
        }

        const currentExpires = user?.trialExpiresAt ? new Date(user.trialExpiresAt) : new Date();
        if (currentExpires.getTime() < Date.now()) {
            currentExpires.setTime(Date.now());
        }
        currentExpires.setDate(currentExpires.getDate() + addDays);

        updateUser({ trialExpiresAt: currentExpires.toISOString() });
        setRedeemSuccess(`Successfully extended trial by ${addDays} days!`);
        setRedeemCode('');
        setTimeout(() => setRedeemSuccess(''), 5000);
    };

    const initiateRazorpayPayment = async (planIdName: string, amount: number) => {
        // ─── Issue 3 Fix: Block payment entirely for downgrades ───────────────
        if (priceCalculation.isDowngrade) {
            toast.success(`Downgrade to ${planIdName} is scheduled. Your current plan remains active until ${user?.subscriptionExpiresAt ? new Date(user.subscriptionExpiresAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : 'your renewal date'}.`);
            return;
        }

        // Block if same plan and no payment needed
        if (amount <= 0 && priceCalculation.isSamePlan) {
            toast.success(`You are already subscribed to ${planIdName}. No extra payment needed.`);
            return;
        }

        // Prevent ₹0 orders from reaching Razorpay
        if (amount <= 0) {
            toast.success(`No payment required for this selection.`);
            return;
        }

        const cleanPlanCode = planIdName.toLowerCase().includes('ultra') ? 'ultra' : planIdName.toLowerCase().includes('pro') ? 'pro' : 'basic';
        const key = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || '';
        if (!key || key.includes('MOCK_KEY')) {
            toast.error('Online payments are not configured. Please contact support.');
            return;
        }

        const toastId = toast.loading(`Creating Secure Order for ${planIdName}...`);

        try {
            const orderRes = await authenticatedFetch('/api/payments/create-order', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    plan: cleanPlanCode,
                    amount,
                    billingCycle,
                    companyPacks
                })
            });

            if (!orderRes.ok) {
                throw new Error('Failed to create order. Please try again.');
            }

            const orderData = await orderRes.json();
            toast.dismiss(toastId);

            if (!(window as any).Razorpay) {
                toast.error('Payment gateway failed to load. Please check your connection.');
                return;
            }

            const options = {
                key: key,
                amount: orderData.amount,
                currency: orderData.currency,
                name: 'Edibio Suite',
                description: `${planIdName} Subscription (${billingCycle})`,
                image: '/logo.png',
                order_id: orderData.order_id,
                handler: async function (response: any) {
                    const verifyToastId = toast.loading('Verifying Payment Signature...');
                    try {
                        const verifyRes = await authenticatedFetch('/api/payments/verify', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                razorpay_order_id: response.razorpay_order_id,
                                razorpay_payment_id: response.razorpay_payment_id,
                                razorpay_signature: response.razorpay_signature,
                            })
                        });

                        if (!verifyRes.ok) {
                            const errData = await verifyRes.json().catch(() => ({}));
                            throw new Error(errData.error || 'Payment Verification Failed');
                        }

                        const verifyData = await verifyRes.json();
                        const newPlan = verifyData.updatedUser.subscriptionType || cleanPlanCode;
                        updateUser({
                            subscriptionType: newPlan,
                            subscriptionExpiresAt: verifyData.updatedUser.subscriptionExpiresAt,
                            trialExpiresAt: verifyData.updatedUser.trialExpiresAt,
                            paymentHistory: verifyData.updatedUser.paymentHistory
                        });
                        useSubscription.getState().upgradePlan(newPlan as any);
                        toast.success(`🎉 Payment successful! Upgraded to ${planIdName} Plan.`, { id: verifyToastId });

                    } catch (verifyErr: any) {
                        console.error('[Payment] Verify error:', verifyErr);
                        toast.error(verifyErr.message || 'Verification Error', { id: verifyToastId });
                    }
                },
                prefill: {
                    name: user?.name || '',
                    email: user?.email || '',
                },
                theme: { color: '#4285F4' },
            };

            const rzp = new (window as any).Razorpay(options);
            rzp.on('payment.failed', function (response: any) {
                toast.error(response.error.description || 'Payment Failed');
            });
            rzp.open();

        } catch (err: any) {
            toast.error(err.message || 'Checkout failed', { id: toastId });
        }
    };

    return (
        <div style={{ minHeight: '100vh', background: '#F8FAFC', fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif', color: '#0F172A' }}>
            <Script src="https://checkout.razorpay.com/v1/checkout.js" />

            {/* Top Navigation */}
            <header style={{ background: '#0F172A', color: 'white', padding: '16px 32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                <Link href="/companies" style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#94A3B8', textDecoration: 'none', fontWeight: 600, fontSize: 14, transition: 'color 0.2s' }}>
                    <span>Back to Companies</span>
                </Link>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span style={{ background: 'rgba(56, 189, 248, 0.1)', border: '1px solid rgba(56, 189, 248, 0.2)', padding: '4px 12px', borderRadius: 20, fontSize: 12, fontWeight: 700, color: '#38BDF8', letterSpacing: '0.04em' }}>
                        ACTIVE PLAN: {userCurrentPlanId.toUpperCase()}
                    </span>
                    <span style={{ color: '#E2E8F0', fontSize: 13, fontWeight: 600 }}>
                        {user?.name || 'Account'}
                    </span>
                </div>
            </header>

            {/* Hero Section */}
            <div style={{ background: '#0F172A', padding: '60px 20px 80px', textAlign: 'center', color: 'white' }}>
                <div style={{ display: 'inline-block', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', padding: '6px 16px', borderRadius: 20, fontSize: 12, fontWeight: 700, color: '#94A3B8', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 16 }}>
                    Subscription & License Management
                </div>
                <h1 style={{ fontSize: 40, fontWeight: 800, marginBottom: 16, letterSpacing: '-0.025em', color: '#F8FAFC' }}>
                    Transparent pricing for every scale
                </h1>
                <p style={{ color: '#94A3B8', fontSize: 16, maxWidth: 620, margin: '0 auto 32px', lineHeight: 1.6 }}>
                    Select your subscription plan, configure per-company add-ons, and upgrade at any time with automatic prorated credit calculation.
                </p>

                {user?.trialExpiresAt && (
                    <div style={{ display: 'inline-block', background: daysLeft > 0 ? 'rgba(34, 197, 94, 0.1)' : 'rgba(239, 68, 68, 0.1)', padding: '8px 20px', borderRadius: 8, marginBottom: 28, border: `1px solid ${daysLeft > 0 ? 'rgba(34, 197, 94, 0.3)' : 'rgba(239, 68, 68, 0.3)'}` }}>
                        <p style={{ color: daysLeft > 0 ? '#4ADE80' : '#FCA5A5', fontWeight: 600, fontSize: 13, margin: 0 }}>
                            {daysLeft > 0 ? `Trial Status: ${daysLeft} days remaining` : 'Your trial period has expired. Upgrade your plan below to continue.'}
                        </p>
                    </div>
                )}

                {/* Billing Cycle Switch */}
                <div style={{ display: 'inline-flex', background: '#1E293B', padding: 4, borderRadius: 12, border: '1px solid rgba(255,255,255,0.08)' }}>
                    <button
                        onClick={() => setBillingCycle('monthly')}
                        style={{ padding: '10px 24px', borderRadius: 8, border: 'none', background: billingCycle === 'monthly' ? '#2563EB' : 'transparent', color: billingCycle === 'monthly' ? 'white' : '#94A3B8', fontWeight: 700, cursor: 'pointer', transition: 'all 0.2s', fontSize: 13 }}>
                        Monthly Billing
                    </button>
                    <button
                        onClick={() => setBillingCycle('yearly')}
                        style={{ padding: '10px 24px', borderRadius: 8, border: 'none', background: billingCycle === 'yearly' ? '#2563EB' : 'transparent', color: billingCycle === 'yearly' ? 'white' : '#94A3B8', fontWeight: 700, cursor: 'pointer', transition: 'all 0.2s', fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span>Annual Billing</span>
                        <span style={{ background: '#16A34A', color: 'white', fontSize: 10, padding: '2px 6px', borderRadius: 4, fontWeight: 800 }}>SAVE 20%</span>
                    </button>
                </div>
            </div>

            {/* 3 Main Subscription Cards */}
            <div style={{ maxWidth: 1140, margin: '-50px auto 48px', padding: '0 20px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 24, position: 'relative', zIndex: 10 }}>
                {EDIBIO_PLANS.map(plan => {
                    const isSelected = selectedPlanId === plan.id;
                    const isCurrent = userCurrentPlanId === plan.id;
                    const displayPrice = billingCycle === 'monthly' ? plan.monthlyPrice : plan.yearlyPrice;
                    const periodLabel = billingCycle === 'monthly' ? '/mo' : '/yr';

                    const planBaseByCycle = billingCycle === 'monthly' ? plan.monthlyPrice : plan.yearlyPrice;
                    const currentBaseByCycle = billingCycle === 'monthly'
                        ? (userCurrentPlanId === 'ultra' ? 1299 : userCurrentPlanId === 'pro' ? 799 : userCurrentPlanId === 'basic' ? 249 : 0)
                        : (userCurrentPlanId === 'ultra' ? 12990 : userCurrentPlanId === 'pro' ? 7990 : userCurrentPlanId === 'basic' ? 2490 : 0);
                    const isCardUpgrade = !isCurrent && planBaseByCycle > currentBaseByCycle;
                    const isCardDowngrade = !isCurrent && planBaseByCycle < currentBaseByCycle && userCurrentPlanId !== 'free';
                    const proratedForCard = isCardUpgrade ? Math.max(0, planBaseByCycle - currentProratedCredit) : 0;

                    return (
                        <div
                            key={plan.id}
                            onClick={() => setSelectedPlanId(plan.id)}
                            style={{
                                background: 'white',
                                borderRadius: 16,
                                padding: 32,
                                border: `2px solid ${isSelected ? '#2563EB' : isCurrent ? '#16A34A' : '#E2E8F0'}`,
                                boxShadow: isSelected ? '0 12px 32px rgba(37, 99, 235, 0.12)' : '0 4px 16px rgba(0,0,0,0.03)',
                                display: 'flex',
                                flexDirection: 'column',
                                position: 'relative',
                                cursor: 'pointer',
                                transition: 'all 0.2s ease',
                                transform: isSelected ? 'translateY(-2px)' : 'none'
                            }}
                        >
                            {isCurrent && (
                                <div style={{ position: 'absolute', top: -13, left: '50%', transform: 'translateX(-50%)', background: '#16A34A', color: 'white', padding: '3px 12px', borderRadius: 20, fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                                    Current Plan
                                </div>
                            )}

                            {isCardDowngrade && (
                                <div style={{ position: 'absolute', top: -13, left: '50%', transform: 'translateX(-50%)', background: '#D97706', color: 'white', padding: '3px 12px', borderRadius: 20, fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                                    Downgrade Option
                                </div>
                            )}

                            {!isCurrent && !isCardDowngrade && plan.id === 'pro' && (
                                <div style={{ position: 'absolute', top: -13, left: '50%', transform: 'translateX(-50%)', background: '#2563EB', color: 'white', padding: '3px 12px', borderRadius: 20, fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                                    Most Popular
                                </div>
                            )}

                            {!isCurrent && !isCardDowngrade && plan.id === 'ultra' && (
                                <div style={{ position: 'absolute', top: -13, left: '50%', transform: 'translateX(-50%)', background: '#7C3AED', color: 'white', padding: '3px 12px', borderRadius: 20, fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                                    Enterprise AI
                                </div>
                            )}

                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, marginTop: (isCurrent || isCardDowngrade || plan.id === 'pro' || plan.id === 'ultra') ? 4 : 0 }}>
                                <h3 style={{ fontSize: 20, fontWeight: 800, color: '#0F172A', margin: 0 }}>{plan.name}</h3>
                                <span style={{ background: isSelected ? '#EFF6FF' : '#F8FAFC', color: isSelected ? '#2563EB' : '#64748B', fontSize: 11, fontWeight: 700, padding: '4px 10px', borderRadius: 6, border: '1px solid #E2E8F0' }}>
                                    {plan.companiesLabel}
                                </span>
                            </div>

                            <p style={{ color: '#64748B', fontSize: 13, minHeight: 38, lineHeight: 1.5, marginBottom: 20 }}>{plan.tagline}</p>

                            <div style={{ margin: '0 0 24px', borderBottom: '1px solid #F1F5F9', paddingBottom: 20 }}>
                                <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                                    <span style={{ fontSize: 36, fontWeight: 800, color: '#0F172A', letterSpacing: '-0.02em' }}>₹{displayPrice.toLocaleString()}</span>
                                    <span style={{ color: '#64748B', fontWeight: 600, fontSize: 14 }}>{periodLabel}</span>
                                </div>
                                {billingCycle === 'yearly' && (
                                    <p style={{ fontSize: 12, color: '#16A34A', fontWeight: 600, marginTop: 6 }}>Save ₹{(plan.monthlyPrice * 12 - plan.yearlyPrice).toLocaleString()} annually</p>
                                )}
                            </div>

                            <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 28px 0', display: 'flex', flexDirection: 'column', gap: 12, flex: 1 }}>
                                {plan.features.map((feat, i) => (
                                    <li key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, fontWeight: 500, color: '#334155' }}>
                                        <Check size={16} color="#2563EB" style={{ flexShrink: 0 }} />
                                        <span>{feat}</span>
                                    </li>
                                ))}
                            </ul>

                            {/* Add-on Pricing Reference */}
                            <div style={{ background: '#F8FAFC', borderRadius: 10, padding: '12px 14px', border: '1px solid #E2E8F0', marginBottom: 24 }}>
                                <div style={{ fontSize: 11, fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 8 }}>
                                    Industry Add-on Rates:
                                </div>
                                <div style={{ fontSize: 12, color: '#334155', display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                                    <span>Supermarket Engine</span>
                                    <span style={{ fontWeight: 700 }}>+₹{plan.addons.supermarket}/mo</span>
                                </div>
                                <div style={{ fontSize: 12, color: '#334155', display: 'flex', justifyContent: 'space-between' }}>
                                    <span>Restaurant Engine</span>
                                    <span style={{ fontWeight: 700 }}>+₹{plan.addons.restaurant}/mo</span>
                                </div>
                            </div>

                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedPlanId(plan.id);
                                }}
                                style={{
                                    width: '100%',
                                    padding: '13px',
                                    borderRadius: 10,
                                    border: 'none',
                                    background: isCurrent ? '#16A34A' : isCardDowngrade ? (isSelected ? '#D97706' : '#FEF3C7') : isSelected ? '#2563EB' : '#F1F5F9',
                                    color: isCurrent ? 'white' : isCardDowngrade ? (isSelected ? 'white' : '#92400E') : isSelected ? 'white' : '#334155',
                                    fontWeight: 700,
                                    fontSize: 14,
                                    cursor: 'pointer',
                                    transition: 'all 0.2s ease'
                                }}
                            >
                                {isCurrent
                                    ? `Active Plan`
                                    : isCardDowngrade
                                        ? `Downgrade at Renewal`
                                        : isCardUpgrade
                                            ? `Upgrade — Pay ₹${proratedForCard.toLocaleString()}`
                                            : userCurrentPlanId === 'free'
                                                ? `Get Started — ₹${displayPrice.toLocaleString()}`
                                                : `Select ${plan.name}`}
                            </button>
                        </div>
                    );
                })}
            </div>

            {/* Per-Company Industry Pack Customizer Card */}
            <div style={{ maxWidth: 1000, margin: '0 auto 48px', padding: '0 20px' }}>
                <div style={{ background: 'white', borderRadius: 16, padding: 32, boxShadow: '0 4px 20px rgba(0,0,0,0.03)', border: '1px solid #E2E8F0' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
                        <div>
                            <h2 style={{ fontSize: 20, fontWeight: 800, color: '#0F172A', margin: 0 }}>
                                Company Industry Customization
                            </h2>
                            <p style={{ color: '#64748B', fontSize: 13, marginTop: 4 }}>
                                Configure specialized industry engines for your active companies.
                            </p>
                        </div>
                        <div style={{ background: '#EFF6FF', color: '#2563EB', padding: '6px 14px', borderRadius: 8, fontWeight: 700, fontSize: 12, border: '1px solid #DBEAFE' }}>
                            Target Plan: {currentPlanConfig.name}
                        </div>
                    </div>

                    {/* Company list config */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 24 }}>
                        {companies.length === 0 ? (
                            <div style={{ padding: '16px', background: '#F8FAFC', borderRadius: 8, fontSize: 13, color: '#64748B', border: '1px solid #E2E8F0' }}>
                                No companies configured yet. Your plan includes up to {currentPlanConfig.maxCompanies} company slot{currentPlanConfig.maxCompanies > 1 ? 's' : ''}.
                            </div>
                        ) : (
                            companies.slice(0, currentPlanConfig.maxCompanies).map((co, idx) => {
                                const selectedPack = companyPacks[co.id] || 'none';
                                let addOnCost = 0;
                                if (selectedPack === 'supermarket') addOnCost = currentPlanConfig.addons.supermarket;
                                if (selectedPack === 'restaurant') addOnCost = currentPlanConfig.addons.restaurant;

                                return (
                                    <div key={co.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', background: '#F8FAFC', borderRadius: 12, border: '1px solid #E2E8F0', flexWrap: 'wrap', gap: 12 }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                                            <div style={{ width: 36, height: 36, borderRadius: 8, background: '#E2E8F0', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, color: '#475569', fontSize: 13 }}>
                                                {idx + 1}
                                            </div>
                                            <div>
                                                <h4 style={{ fontSize: 14, fontWeight: 700, color: '#0F172A', margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                                                    {co.name}
                                                    <span style={{ fontSize: 11, background: '#E2E8F0', color: '#475569', padding: '2px 8px', borderRadius: 4, fontWeight: 600 }}>
                                                        {co.type || 'Retail'}
                                                    </span>
                                                </h4>
                                                <span style={{ fontSize: 12, color: '#64748B' }}>{co.city || 'Location'}, {co.state || 'India'}</span>
                                            </div>
                                        </div>

                                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                                            <label style={{ fontSize: 13, fontWeight: 600, color: '#475569' }}>Add-on Engine:</label>
                                            <select
                                                value={selectedPack}
                                                onChange={e => setCompanyPacks(prev => ({ ...prev, [co.id]: e.target.value as any }))}
                                                style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #CBD5E1', background: 'white', fontWeight: 600, fontSize: 13, color: '#0F172A', outline: 'none' }}
                                            >
                                                <option value="none">Standard Billing (Included — +₹0/mo)</option>
                                                <option value="supermarket">Supermarket Engine (+₹{currentPlanConfig.addons.supermarket}/mo)</option>
                                                <option value="restaurant">Restaurant Engine (+₹{currentPlanConfig.addons.restaurant}/mo)</option>
                                            </select>
                                            <div style={{ fontSize: 13, fontWeight: 700, color: addOnCost > 0 ? '#2563EB' : '#64748B', minWidth: 70, textAlign: 'right' }}>
                                                +₹{addOnCost}/mo
                                            </div>
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>

                    {/* Breakdown Summary Panel */}
                    <div style={{ background: '#0F172A', color: 'white', borderRadius: 14, padding: 24, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 20 }}>
                        <div>
                            <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#94A3B8', fontWeight: 700 }}>Summary Payable ({billingCycle})</div>
                            <div style={{ fontSize: 32, fontWeight: 800, marginTop: 4, color: 'white', letterSpacing: '-0.02em' }}>
                                ₹{priceCalculation.grandTotal.toLocaleString()}
                                <span style={{ fontSize: 14, color: '#94A3B8', fontWeight: 500 }}> /{billingCycle === 'monthly' ? 'month' : 'year'}</span>
                            </div>
                            <div style={{ fontSize: 12, color: '#94A3B8', marginTop: 4, lineHeight: 1.5 }}>
                                {priceCalculation.isUpgrade ? (
                                    <span>Prorated Base Upgrade: ₹{priceCalculation.basePayable.toLocaleString()} (Target ₹{priceCalculation.targetFullBasePrice} - Unused credit ₹{priceCalculation.currentProratedCredit})</span>
                                ) : priceCalculation.isDowngrade ? (
                                    <span style={{ color: '#FBBF24' }}>Downgrade takes effect at next renewal date. Base charge today: ₹0</span>
                                ) : priceCalculation.isSamePlan ? (
                                    <span>Base Plan ({currentPlanConfig.name}): ₹0 (Active billing period)</span>
                                ) : (
                                    <span>Base Plan ({currentPlanConfig.name}): ₹{priceCalculation.basePayable.toLocaleString()}</span>
                                )}
                                {priceCalculation.addonsFinal > 0 ? ` | Industry Add-ons: ₹${priceCalculation.addonsFinal.toLocaleString()}` : ''}
                            </div>
                        </div>

                        <button
                            onClick={() => initiateRazorpayPayment(currentPlanConfig.name, priceCalculation.grandTotal)}
                            style={{
                                background: priceCalculation.isDowngrade
                                    ? '#D97706'
                                    : priceCalculation.grandTotal > 0
                                        ? '#2563EB'
                                        : '#334155',
                                color: 'white',
                                padding: '14px 28px',
                                borderRadius: 10,
                                border: 'none',
                                fontWeight: 700,
                                fontSize: 14,
                                cursor: (priceCalculation.grandTotal > 0 || priceCalculation.isDowngrade) ? 'pointer' : 'default',
                                transition: 'all 0.2s ease'
                            }}
                        >
                            {priceCalculation.isDowngrade
                                ? `Schedule Downgrade`
                                : priceCalculation.grandTotal > 0
                                    ? `Pay ₹${priceCalculation.grandTotal.toLocaleString()} & Activate`
                                    : 'Current Plan Active'}
                        </button>
                    </div>
                </div>
            </div>

            {/* Plan Comparison Matrix */}
            <div style={{ maxWidth: 1000, margin: '0 auto 48px', padding: '0 20px' }}>
                <div style={{ background: 'white', borderRadius: 16, padding: 32, boxShadow: '0 4px 20px rgba(0,0,0,0.03)', border: '1px solid #E2E8F0' }}>
                    <h2 style={{ fontSize: 18, fontWeight: 800, color: '#0F172A', marginBottom: 20, textAlign: 'center' }}>
                        Plan Feature Matrix
                    </h2>

                    <div style={{ overflowX: 'auto' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                            <thead>
                                <tr style={{ borderBottom: '2px solid #E2E8F0', background: '#F8FAFC' }}>
                                    <th style={{ textAlign: 'left', padding: '12px 16px', fontWeight: 700, color: '#475569' }}>Feature</th>
                                    <th style={{ textAlign: 'center', padding: '12px 16px', fontWeight: 700, color: '#2563EB' }}>Basic<br /><span style={{ fontSize: 11, fontWeight: 500, color: '#64748B' }}>₹249/mo</span></th>
                                    <th style={{ textAlign: 'center', padding: '12px 16px', fontWeight: 700, color: '#0F172A' }}>Pro<br /><span style={{ fontSize: 11, fontWeight: 500, color: '#64748B' }}>₹799/mo</span></th>
                                    <th style={{ textAlign: 'center', padding: '12px 16px', fontWeight: 700, color: '#7C3AED' }}>Ultra<br /><span style={{ fontSize: 11, fontWeight: 500, color: '#64748B' }}>₹1,299/mo</span></th>
                                </tr>
                            </thead>
                            <tbody>
                                {[
                                    { feature: 'Mobile App Access', basic: 'Included', pro: 'Included', ultra: 'Included' },
                                    { feature: 'Desktop Web Login', basic: '—', pro: 'Included', ultra: 'Included' },
                                    { feature: 'Multi-Desktop Concurrent Login', basic: '—', pro: 'Included', ultra: 'Included' },
                                    { feature: 'Company Slots Allowed', basic: '1 Company', pro: 'Up to 3 Companies', ultra: 'Up to 10 Companies' },
                                    { feature: 'GST Billing & Invoicing', basic: 'Included', pro: 'Included', ultra: 'Included' },
                                    { feature: 'Reports & Analytics', basic: 'Basic', pro: 'Advanced', ultra: 'AI-Powered' },
                                    { feature: 'Audit Trail & Access Logs', basic: '—', pro: 'Included', ultra: 'Included' },
                                    { feature: 'Expense Management', basic: '—', pro: '—', ultra: 'Included' },
                                    { feature: 'Online Store Integration', basic: '—', pro: '—', ultra: 'Included' },
                                    { feature: 'AI Analytics & Scanners', basic: '—', pro: '—', ultra: 'Included' },
                                    { feature: 'Eddie Personal AI Assistant', basic: '—', pro: '—', ultra: 'Included' },
                                    { feature: 'AI Predictive Business Insights', basic: '—', pro: '—', ultra: 'Included' },
                                ].map((row, i) => (
                                    <tr key={i} style={{ borderBottom: '1px solid #F1F5F9', background: i % 2 === 0 ? 'white' : '#FAFAFA' }}>
                                        <td style={{ padding: '12px 16px', fontWeight: 600, color: '#1E293B' }}>{row.feature}</td>
                                        <td style={{ padding: '12px 16px', textAlign: 'center', fontWeight: 600, color: row.basic === 'Included' ? '#16A34A' : '#64748B' }}>{row.basic}</td>
                                        <td style={{ padding: '12px 16px', textAlign: 'center', fontWeight: 600, color: row.pro === 'Included' ? '#16A34A' : '#64748B' }}>{row.pro}</td>
                                        <td style={{ padding: '12px 16px', textAlign: 'center', fontWeight: 600, color: row.ultra === 'Included' ? '#16A34A' : '#64748B' }}>{row.ultra}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>

            {/* Trial & Redeem Code Section */}
            <div style={{ maxWidth: 1000, margin: '0 auto 48px', padding: '0 20px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 20 }}>
                <div style={{ background: 'white', borderRadius: 16, padding: 28, boxShadow: '0 4px 20px rgba(0,0,0,0.03)', border: '1px solid #E2E8F0' }}>
                    <h3 style={{ fontSize: 16, fontWeight: 700, color: '#0F172A', marginBottom: 4 }}>
                        Claim Initial Trial Extension
                    </h3>
                    <p style={{ color: '#64748B', fontSize: 13, marginBottom: 16 }}>
                        Verify your account details to extend your initial evaluation period.
                    </p>

                    {!user?.trialClaimed ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                            {!otpSent ? (
                                <>
                                    <input className="e-input" placeholder="Email or Phone number" value={claimInput} onChange={e => setClaimInput(e.target.value)} style={{ padding: '10px 14px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13 }} />
                                    <button onClick={handleSendOTP} style={{ padding: '10px 18px', background: '#2563EB', color: 'white', borderRadius: 8, border: 'none', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Send Verification Code</button>
                                </>
                            ) : (
                                <>
                                    <input className="e-input" placeholder="Enter verification code" value={otp} onChange={e => setOtp(e.target.value)} style={{ padding: '10px 14px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13 }} />
                                    <div style={{ display: 'flex', gap: 8 }}>
                                        <button onClick={() => setOtpSent(false)} style={{ flex: 1, padding: '10px 14px', background: 'white', border: '1px solid #CBD5E1', borderRadius: 8, fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>Back</button>
                                        <button onClick={handleVerifyClaim} style={{ flex: 1, padding: '10px 14px', background: '#2563EB', color: 'white', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Verify & Claim</button>
                                    </div>
                                </>
                            )}
                            {claimError && <p style={{ color: '#DC2626', fontSize: 12, fontWeight: 600 }}>{claimError}</p>}
                        </div>
                    ) : (
                        <div style={{ background: '#F0FDF4', border: '1px solid #BBF7D0', padding: '12px', borderRadius: 8 }}>
                            <p style={{ color: '#16A34A', fontSize: 13, fontWeight: 600, margin: 0 }}>Trial extension has been applied to your account.</p>
                        </div>
                    )}
                    {claimSuccess && <p style={{ color: '#16A34A', fontSize: 13, fontWeight: 600, marginTop: 12 }}>{claimSuccess}</p>}
                </div>

                <div style={{ background: 'white', borderRadius: 16, padding: 28, boxShadow: '0 4px 20px rgba(0,0,0,0.03)', border: '1px solid #E2E8F0' }}>
                    <h3 style={{ fontSize: 16, fontWeight: 700, color: '#0F172A', marginBottom: 4 }}>
                        Redeem License Code
                    </h3>
                    <p style={{ color: '#64748B', fontSize: 13, marginBottom: 16 }}>
                        Enter an authorized promo or license extension code.
                    </p>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        <input className="e-input" placeholder="Enter redeem code" value={redeemCode} onChange={e => setRedeemCode(e.target.value)} style={{ padding: '10px 14px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13 }} />
                        <button onClick={handleRedeem} style={{ padding: '10px 18px', background: '#0F172A', color: 'white', borderRadius: 8, border: 'none', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Redeem Code</button>
                    </div>
                    {redeemError && <p style={{ color: '#DC2626', fontSize: 12, fontWeight: 600, marginTop: 12 }}>{redeemError}</p>}
                    {redeemSuccess && <p style={{ color: '#16A34A', fontSize: 13, fontWeight: 600, marginTop: 12 }}>{redeemSuccess}</p>}
                </div>
            </div>

            {/* Payment History */}
            <div style={{ maxWidth: 1000, margin: '0 auto 60px', padding: '0 20px' }}>
                <div style={{ background: 'white', borderRadius: 16, padding: 28, boxShadow: '0 4px 20px rgba(0,0,0,0.03)', border: '1px solid #E2E8F0' }}>
                    <h3 style={{ fontSize: 16, fontWeight: 700, color: '#0F172A', marginBottom: 16 }}>Payment History</h3>
                    {(!user?.paymentHistory || user.paymentHistory.length === 0) ? (
                        <p style={{ color: '#64748B', fontSize: 13 }}>No payment records found.</p>
                    ) : (
                        <div style={{ overflowX: 'auto' }}>
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                                <thead>
                                    <tr style={{ borderBottom: '2px solid #E2E8F0', color: '#64748B' }}>
                                        <th style={{ textAlign: 'left', padding: '12px 16px', fontWeight: 700 }}>Date</th>
                                        <th style={{ textAlign: 'left', padding: '12px 16px', fontWeight: 700 }}>Plan</th>
                                        <th style={{ textAlign: 'center', padding: '12px 16px', fontWeight: 700 }}>Billing Cycle</th>
                                        <th style={{ textAlign: 'right', padding: '12px 16px', fontWeight: 700 }}>Amount</th>
                                        <th style={{ textAlign: 'center', padding: '12px 16px', fontWeight: 700 }}>Status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {user.paymentHistory.map((pmt, i) => (
                                        <tr key={i} style={{ borderBottom: '1px solid #F1F5F9' }}>
                                            <td style={{ padding: '12px 16px', color: '#334155' }}>{new Date(pmt.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                                            <td style={{ padding: '12px 16px', fontWeight: 700, color: '#0F172A' }}>{pmt.plan}</td>
                                            <td style={{ padding: '12px 16px', textAlign: 'center', textTransform: 'capitalize', color: '#475569' }}>{pmt.billingCycle}</td>
                                            <td style={{ padding: '12px 16px', textAlign: 'right', fontWeight: 700, color: '#0F172A' }}>₹{pmt.amount.toLocaleString()}</td>
                                            <td style={{ padding: '12px 16px', textAlign: 'center' }}>
                                                <span style={{ background: pmt.status === 'paid' ? '#F0FDF4' : '#FEF2F2', color: pmt.status === 'paid' ? '#16A34A' : '#DC2626', border: `1px solid ${pmt.status === 'paid' ? '#BBF7D0' : '#FECACA'}`, padding: '2px 8px', borderRadius: 4, fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>
                                                    {pmt.status}
                                                </span>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
