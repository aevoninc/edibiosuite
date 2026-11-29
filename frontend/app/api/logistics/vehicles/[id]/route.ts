import { NextRequest, NextResponse } from 'next/server';
import connectMongo from '@/lib/mongodb';
import { LsVehicle } from '@/lib/logistics/models';
import { getAuthorizedCompanyId } from '@/lib/server-auth';

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await connectMongo();
    const { id } = await params;
    const body = await req.json();
    const existing = await LsVehicle.findById(id).lean();
    if (!existing) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 });
    const companyId = await getAuthorizedCompanyId(req, String((existing as any).companyId));
    if (!companyId) return NextResponse.json({ error: 'Unauthorized company access' }, { status: 403 });
    const { companyId: _requested, ...updates } = body;
    const vehicle = await LsVehicle.findByIdAndUpdate(id, updates, { new: true }).lean();
    return NextResponse.json({ vehicle });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await connectMongo();
    const { id } = await params;
    const existing = await LsVehicle.findById(id).lean();
    if (!existing) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 });
    const companyId = await getAuthorizedCompanyId(req, String((existing as any).companyId));
    if (!companyId) return NextResponse.json({ error: 'Unauthorized company access' }, { status: 403 });
    await LsVehicle.findByIdAndDelete(id);
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
