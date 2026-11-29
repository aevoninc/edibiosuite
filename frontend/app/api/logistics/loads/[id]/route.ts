import { NextRequest, NextResponse } from 'next/server';
import connectMongo from '@/lib/mongodb';
import { LsLoad, LsLoadEvent } from '@/lib/logistics/models';
import { getAuthorizedCompanyId } from '@/lib/server-auth';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await connectMongo();
    const { id } = await params;
    const existing = await LsLoad.findById(id).lean();
    if (!existing) return NextResponse.json({ error: 'Load not found' }, { status: 404 });
    const companyId = await getAuthorizedCompanyId(req, String((existing as any).companyId));
    if (!companyId) return NextResponse.json({ error: 'Unauthorized company access' }, { status: 403 });
    const load = existing;
    if (!load) return NextResponse.json({ error: 'Load not found' }, { status: 404 });
    const events = await LsLoadEvent.find({ loadId: id }).sort({ timestamp: 1 }).lean();
    return NextResponse.json({ load, events });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await connectMongo();
    const { id } = await params;
    const body = await req.json();
    const existing = await LsLoad.findById(id).lean();
    if (!existing) return NextResponse.json({ error: 'Load not found' }, { status: 404 });
    const companyId = await getAuthorizedCompanyId(req, String((existing as any).companyId));
    if (!companyId) return NextResponse.json({ error: 'Unauthorized company access' }, { status: 403 });
    const { companyId: _requested, ...updates } = body;
    const load = await LsLoad.findByIdAndUpdate(id, { ...updates, updatedAt: new Date().toISOString() }, { new: true }).lean();
    return NextResponse.json({ load });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await connectMongo();
    const { id } = await params;
    const existing = await LsLoad.findById(id).lean();
    if (!existing) return NextResponse.json({ error: 'Load not found' }, { status: 404 });
    const companyId = await getAuthorizedCompanyId(req, String((existing as any).companyId));
    if (!companyId) return NextResponse.json({ error: 'Unauthorized company access' }, { status: 403 });
    await LsLoad.findByIdAndDelete(id);
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
