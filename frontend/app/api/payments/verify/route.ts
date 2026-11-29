import { NextResponse } from 'next/server';
import dbConnect from '@/lib/mongodb';
import { UserData } from '@/lib/models';
import crypto from 'crypto';
import { getRequestIdentity } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
    try {
        const identity = await getRequestIdentity(req);
        if (!identity || identity.kind !== 'firebase') {
            return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
        }

        const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = await req.json();
        if (
            typeof razorpay_order_id !== 'string' ||
            typeof razorpay_payment_id !== 'string' ||
            typeof razorpay_signature !== 'string'
        ) {
            return NextResponse.json({ error: 'Payment verification fields are required' }, { status: 400 });
        }

        const keyId = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID?.trim();
        const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
        if (!keyId || !keySecret) {
            return NextResponse.json({ error: 'Payment verification is not configured' }, { status: 503 });
        }
        if (!/^[a-f\d]{64}$/i.test(razorpay_signature)) {
            return NextResponse.json({ error: 'Payment signature invalid. Please contact support.' }, { status: 400 });
        }

        const body = `${razorpay_order_id}|${razorpay_payment_id}`;
        const expectedSignature = crypto.createHmac('sha256', keySecret).update(body).digest();
        const receivedSignature = Buffer.from(razorpay_signature, 'hex');
        if (
            receivedSignature.length !== expectedSignature.length ||
            !crypto.timingSafeEqual(expectedSignature, receivedSignature)
        ) {
            return NextResponse.json({ error: 'Payment signature invalid. Please contact support.' }, { status: 400 });
        }

        const Razorpay = (await import('razorpay')).default;
        const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
        const [order, payment] = await Promise.all([
            razorpay.orders.fetch(razorpay_order_id),
            razorpay.payments.fetch(razorpay_payment_id),
        ]);
        if (
            payment.order_id !== order.id ||
            payment.status !== 'captured' ||
            payment.amount !== order.amount ||
            payment.currency !== order.currency ||
            order.currency !== 'INR' ||
            order.notes?.userId !== identity.uid ||
            !['basic', 'pro', 'ultra'].includes(String(order.notes?.plan)) ||
            !['monthly', 'yearly'].includes(String(order.notes?.billingCycle))
        ) {
            return NextResponse.json({ error: 'Payment does not match this account or subscription' }, { status: 400 });
        }

        await dbConnect();
        const existingUser = await UserData.findById(identity.uid).lean() as any;
        if (!existingUser) {
            return NextResponse.json({ error: 'Account not found' }, { status: 404 });
        }
        const existingPayment = (existingUser.paymentHistory || []).some((entry: any) => entry.id === payment.id);
        if (existingPayment) {
            return NextResponse.json({
                success: true,
                message: 'Payment was already verified.',
                updatedUser: existingUser,
            });
        }

        const cleanPlanCode = String(order.notes.plan);
        const billingCycle = String(order.notes.billingCycle);
        const currentDate = new Date();
        const expiryDate = new Date();
        if (billingCycle === 'yearly') {
             expiryDate.setFullYear(expiryDate.getFullYear() + 1);
        } else {
             expiryDate.setMonth(expiryDate.getMonth() + 1);
        }

        const newPayment = {
             plan: cleanPlanCode,
             amount: Number(order.amount) / 100,
             date: currentDate.toISOString(),
             billingCycle,
             status: 'paid',
             id: payment.id
        };

        const updatedUser = await UserData.findOneAndUpdate(
             { _id: identity.uid, 'paymentHistory.id': { $ne: payment.id } },
             {
                  $set: {
                       subscriptionType: cleanPlanCode,
                       subscriptionExpiresAt: expiryDate.toISOString(),
                       trialExpiresAt: null,
                  },
                  $push: {
                       paymentHistory: {
                             $each: [newPayment],
                             $position: 0
                       }
                  }
             },
             { new: true }
        ).lean();

        if (!updatedUser) {
             const latestUser = await UserData.findById(identity.uid).lean() as any;
             if (latestUser?.paymentHistory?.some((entry: any) => entry.id === payment.id)) {
                 return NextResponse.json({
                     success: true,
                     message: 'Payment was already verified.',
                     updatedUser: latestUser,
                 });
             }
             return NextResponse.json({ error: 'Database error: could not update user' }, { status: 500 });
        }

        return NextResponse.json({
             success: true,
             message: 'Payment verified successfully and plan updated.',
             updatedUser
        });

    } catch (error: any) {
        console.error('Verify Payment Error:', error);
        return NextResponse.json({ error: error.message || 'Payment verification failed' }, { status: 500 });
    }
}
