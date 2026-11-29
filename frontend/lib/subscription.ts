'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type PlanId = 'trial' | 'basic' | 'pro' | 'ultra' | 'mobile' | 'standard' | 'premium';

export interface PlanConfig {
    id: 'basic' | 'pro' | 'ultra';
    name: string;
    tagline: string;
    monthlyPrice: number;
    yearlyPrice: number;
    color: string;
    badgeColor: string;
    emoji: string;
    mobileAccess: boolean;
    desktopAccess: boolean;
    multiDesktopAccess: boolean;
    maxCompanies: number;
    companiesLabel: string;
    features: string[];
    aiPowered: boolean;
    addons: {
        supermarket: number; // monthly add-on price per company
        restaurant: number;  // monthly add-on price per company
    };
}

export const EDIBIO_PLANS: PlanConfig[] = [
    {
        id: 'basic',
        name: 'Edibio Basic',
        tagline: 'For small businesses that primarily need mobile billing.',
        monthlyPrice: 249,
        yearlyPrice: 2490,
        color: '#2563EB',
        badgeColor: '#EFF6FF',
        emoji: '',
        mobileAccess: true,
        desktopAccess: false,
        multiDesktopAccess: false,
        maxCompanies: 1,
        companiesLabel: '1 Company',
        features: [
            'Mobile App Access',
            'GST Billing & Invoicing',
            'Basic Reports & Analytics',
            'Inventory & Stock Logging',
            'Party Ledgers & WhatsApp Billing'
        ],
        aiPowered: false,
        addons: {
            supermarket: 149,
            restaurant: 149,
        }
    },
    {
        id: 'pro',
        name: 'Edibio Suite Pro',
        tagline: 'For growing businesses needing desktop access & multiple companies.',
        monthlyPrice: 799,
        yearlyPrice: 7990,
        color: '#0F172A',
        badgeColor: '#F1F5F9',
        emoji: '',
        mobileAccess: true,
        desktopAccess: true,
        multiDesktopAccess: true,
        maxCompanies: 3,
        companiesLabel: 'Up to 3 Companies',
        features: [
            'Mobile App & Multi-Desktop Login',
            'Up to 3 Companies',
            'Complete Billing & Inventory',
            'Reports & Financial Analytics',
            'Audit Trail & Security Logs'
        ],
        aiPowered: false,
        addons: {
            supermarket: 199,
            restaurant: 299,
        }
    },
    {
        id: 'ultra',
        name: 'Edibio Suite Ultra',
        tagline: 'Complete AI-first ecosystem for modern enterprise operations.',
        monthlyPrice: 1299,
        yearlyPrice: 12990,
        color: '#7C3AED',
        badgeColor: '#F5F3FF',
        emoji: '',
        mobileAccess: true,
        desktopAccess: true,
        multiDesktopAccess: true,
        maxCompanies: 10,
        companiesLabel: 'Up to 10 Companies',
        features: [
            'Mobile App & Multi-Desktop Login',
            'Multiple Companies & Warehouses',
            'Advanced Billing & Expense Management',
            'Online Store E-Commerce Integration',
            'Eddie Personal AI Assistant',
            'AI Business Insights & Recommendations',
            'AI-Powered Analytics & Smart Scanners'
        ],
        aiPowered: true,
        addons: {
            supermarket: 300,
            restaurant: 499,
        }
    }
];

export interface Subscription {
    planId: PlanId;
    startDate: string;
    endDate: string;
    isActive: boolean;
    trialUsed: boolean;
}

interface SubState {
    subscription: Subscription | null;
    initTrial: () => void;
    upgradePlan: (planId: PlanId) => void;
    isFeatureAllowed: (feature: string) => boolean;
}

const PLAN_FEATURES: Record<string, string[]> = {
    trial: ['billing', 'inventory', 'parties', 'reports', 'max_3_companies', 'max_2_godowns'],
    basic: ['billing', 'inventory', 'parties', 'reports', 'max_1_company', 'mobile_only'],
    pro: ['billing', 'inventory', 'parties', 'reports', 'audit_trail', 'max_3_companies', 'desktop'],
    ultra: ['billing', 'inventory', 'parties', 'reports', 'audit_trail', 'expenses', 'online_store', 'ai_analytics', 'eddie_ai', 'ai_insights', 'multiple_companies', 'desktop'],
    mobile: ['billing', 'inventory', 'parties', 'reports', 'max_1_company'],
    standard: ['billing', 'inventory', 'parties', 'reports', 'audit_trail', 'max_3_companies', 'desktop'],
    premium: ['billing', 'inventory', 'parties', 'reports', 'audit_trail', 'expenses', 'online_store', 'ai_analytics', 'eddie_ai', 'multiple_companies', 'desktop'],
};

export const useSubscription = create<SubState>()(
    persist(
        (set, get) => ({
            subscription: null,
            initTrial: () => {
                const start = new Date().toISOString();
                const end = new Date(Date.now() + 21 * 86400000).toISOString();
                set({ subscription: { planId: 'trial', startDate: start, endDate: end, isActive: true, trialUsed: true } });
            },
            upgradePlan: (planId) => {
                const start = new Date().toISOString();
                const durationMs = 30 * 86400000;
                const end = new Date(Date.now() + durationMs).toISOString();
                set({ subscription: { planId, startDate: start, endDate: end, isActive: true, trialUsed: true } });
            },
            isFeatureAllowed: (feature) => {
                const { subscription } = get();
                if (!subscription) return false;
                const now = new Date();
                const end = new Date(subscription.endDate);
                if (now > end) return false;
                return PLAN_FEATURES[subscription.planId]?.includes(feature) ?? false;
            },
        }),
        { name: 'edibio-subscription' }
    )
);

