import { NextRequest, NextResponse } from 'next/server';
import connectMongo from '@/lib/mongodb';
import { LsDriver } from '@/lib/logistics/models';
import { getAuthorizedCompanyId } from '@/lib/server-auth';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await connectMongo();
    const { id } = await params;
    const driver = await LsDriver.findById(id).lean();
    if (!driver) return NextResponse.json({ error: 'Driver not found' }, { status: 404 });
    const companyId = await getAuthorizedCompanyId(req, String((driver as any).companyId));
    if (!companyId) return NextResponse.json({ error: 'Unauthorized company access' }, { status: 403 });
    return NextResponse.json({ driver });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await connectMongo();
    const { id } = await params;
    const body = await req.json();
    const existing = await LsDriver.findById(id).lean();
    if (!existing) return NextResponse.json({ error: 'Driver not found' }, { status: 404 });
    const companyId = await getAuthorizedCompanyId(req, String((existing as any).companyId));
    if (!companyId) return NextResponse.json({ error: 'Unauthorized company access' }, { status: 403 });
    const { companyId: _requested, ...updates } = body;
    const driver = await LsDriver.findByIdAndUpdate(id, updates, { new: true }).lean();
    return NextResponse.json({ driver });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await connectMongo();
    const { id } = await params;
    const existing = await LsDriver.findById(id).lean();
    if (!existing) return NextResponse.json({ error: 'Driver not found' }, { status: 404 });
    const companyId = await getAuthorizedCompanyId(req, String((existing as any).companyId));
    if (!companyId) return NextResponse.json({ error: 'Unauthorized company access' }, { status: 403 });
    await LsDriver.findByIdAndDelete(id);
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
