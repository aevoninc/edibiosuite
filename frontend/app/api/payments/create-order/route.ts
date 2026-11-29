import { NextResponse } from 'next/server';
import dbConnect from '@/lib/mongodb';
import { CompanyData, UserData } from '@/lib/models';
import { getRequestIdentity } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
    try {
        const identity = await getRequestIdentity(req);
        if (!identity || identity.kind !== 'firebase') {
            return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
        }

        const { plan, amount, billingCycle, companyPacks } = await req.json();
        const configs = {
            basic: { monthly: 249, yearly: 2490, maxCompanies: 1, supermarket: 149, restaurant: 149 },
            pro: { monthly: 799, yearly: 7990, maxCompanies: 3, supermarket: 199, restaurant: 299 },
            ultra: { monthly: 1299, yearly: 12990, maxCompanies: 10, supermarket: 300, restaurant: 499 },
        } as const;
        if (
            typeof plan !== 'string' || !Object.prototype.hasOwnProperty.call(configs, plan) ||
            (billingCycle !== 'monthly' && billingCycle !== 'yearly') ||
            !Number.isFinite(Number(amount)) ||
            !companyPacks || typeof companyPacks !== 'object'
        ) {
            return NextResponse.json({ error: 'Invalid subscription order details' }, { status: 400 });
        }

        await dbConnect();
        const user = await UserData.findById(identity.uid).lean() as any;
        if (!user) {
            return NextResponse.json({ error: 'Account is not ready for billing' }, { status: 404 });
        }

        const target = configs[plan as keyof typeof configs];
        const currentPlanName = String(user.subscriptionType || '').toLowerCase();
        const currentPlan = currentPlanName.includes('ultra') || currentPlanName.includes('premium')
            ? 'ultra'
            : currentPlanName.includes('pro') || currentPlanName.includes('standard')
                ? 'pro'
                : currentPlanName.includes('basic') || currentPlanName.includes('mobile')
                    ? 'basic'
                    : null;
        const current = currentPlan ? configs[currentPlan] : null;
        const targetBase = billingCycle === 'yearly' ? target.yearly : target.monthly;
        const currentComparison = current
            ? (billingCycle === 'yearly' ? current.yearly : current.monthly)
            : 0;

        let currentPaidBase = 0;
        const lastPayment = user.paymentHistory?.[0];
        if (lastPayment && currentPlan) {
            currentPaidBase = Number(lastPayment.amount) || 0;
        } else if (currentPlan) {
            const lastWasYearly = lastPayment?.billingCycle === 'yearly';
            currentPaidBase = currentPlan === 'ultra'
                ? lastWasYearly ? 12990 : 1299
                : currentPlan === 'pro'
                    ? lastWasYearly ? 7990 : 799
                    : lastWasYearly ? 2490 : 249;
        }

        let currentCredit = 0;
        const expiresAt = user.subscriptionExpiresAt ? new Date(user.subscriptionExpiresAt).getTime() : 0;
        if (currentPlan && currentPaidBase > 0 && expiresAt > Date.now()) {
            const daysLeft = Math.ceil((expiresAt - Date.now()) / 86400000);
            let cycleDays = 30;
            if (lastPayment?.billingCycle === 'yearly') {
                cycleDays = 365;
            } else if (lastPayment?.date) {
                const startAt = new Date(lastPayment.date).getTime();
                if (Number.isFinite(startAt)) cycleDays = Math.max(1, Math.ceil((expiresAt - startAt) / 86400000));
            }
            currentCredit = Math.round(currentPaidBase * Math.min(1, daysLeft / cycleDays));
        }

        let baseAmount = 0;
        if (currentPlan !== plan && targetBase > currentComparison) {
            baseAmount = Math.max(0, targetBase - currentCredit);
        }

        const companies = await CompanyData.find({ userId: identity.uid }).select('_id type').lean() as any[];
        const defaultPack = (type: string) => {
            const normalized = type.toLowerCase().trim();
            if (['restaurant', 'bakery', 'cafe', 'food court', 'dining'].includes(normalized)) return 'restaurant';
            if (['supermarket', 'grocery store', 'grocery', 'supermart'].includes(normalized)) return 'supermarket';
            return 'none';
        };
        const addons = companies.slice(0, target.maxCompanies).reduce((total, company) => {
            const selectedPack = companyPacks[String(company._id)] || defaultPack(company.type || '');
            if (selectedPack !== 'none' && selectedPack !== 'supermarket' && selectedPack !== 'restaurant') {
                throw new Error('Invalid company add-on selection');
            }
            return total + (selectedPack === 'supermarket'
                ? target.supermarket
                : selectedPack === 'restaurant'
                    ? target.restaurant
                    : 0);
        }, 0);
        const expectedAmount = Math.max(0, baseAmount + (billingCycle === 'yearly' ? addons * 10 : addons));
        const expectedPaise = Math.round(expectedAmount * 100);
        if (expectedPaise <= 0 || Math.round(Number(amount) * 100) !== expectedPaise) {
            return NextResponse.json({ error: 'Subscription price changed. Refresh and try again.' }, { status: 409 });
        }

        const key_id = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID?.trim();
        const key_secret = process.env.RAZORPAY_KEY_SECRET?.trim();
        if (!key_id || key_id.includes('MOCK_KEY') || !key_secret) {
            return NextResponse.json({ error: 'Online payments are not configured' }, { status: 503 });
        }

        const Razorpay = (await import('razorpay')).default;
        const razorpay = new Razorpay({
            key_id: key_id,
            key_secret: key_secret,
        });

        const options = {
            amount: expectedPaise,
            currency: 'INR',
            receipt: `rcpt_${identity.uid.substring(0, 10)}_${Date.now()}`,
            notes: {
                userId: identity.uid,
                plan,
                billingCycle,
            },
        };

        const order = await razorpay.orders.create(options);

        return NextResponse.json({
            success: true,
            order_id: order.id,
            amount: order.amount,
            currency: options.currency,
        });

    } catch (error: any) {
        console.error('Create Order Error:', error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
