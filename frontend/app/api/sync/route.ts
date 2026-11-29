import { NextResponse } from 'next/server';
import dbConnect from '@/lib/mongodb';
import { UserData, CompanyData, PartyData, ProductData, InvoiceData, ExpenseData, StockTransferData, AgencyClientData, AgencyProjectData, InvoiceTemplateData, PurchaseOrderData } from '@/lib/models';
import { getRequestIdentity, hashTeamPassword, isTeamPasswordHash } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
    try {
        const identity = await getRequestIdentity(req);
        if (!identity) {
            return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
        }

        const userId = identity.uid;
        await dbConnect();

        const user = await UserData.findById(userId).lean();
        if (!user) {
            if (identity.kind === 'staff') {
                return NextResponse.json({ error: 'Staff account is no longer active' }, { status: 403 });
            }
            return NextResponse.json({
                payload: {
                    companies: [], parties: [], products: [], invoices: [], expenses: [],
                    agencyClients: [], agencyProjects: [], templates: [], hsnCache: [],
                    aiApiKey: '', aiUsageCount: 0, primarySwapCount: 0
                },
                updatedAt: 0,
                isNewUser: true
            }, { status: 200 });
        }

        const companies = identity.kind === 'staff'
            ? await CompanyData.find({ _id: identity.companyId, userId }).lean()
            : await CompanyData.find({ userId }).lean();

        if (identity.kind === 'staff') {
            const company = companies[0] as any;
            const activeMember = company?.team?.find((member: any) =>
                member.id === identity.teamMemberId && member.role === identity.role
            );
            if (!company || !activeMember) {
                return NextResponse.json({ error: 'Staff account is no longer authorized' }, { status: 403 });
            }
        }

        const companyIds = companies.map((c: any) => c._id);
        const [parties, products, invoices, expenses, purchaseOrders, stockTransfers, agencyClients, agencyProjects, templates] = await Promise.all([
            PartyData.find({ companyId: { $in: companyIds } }).lean(),
            ProductData.find({ companyId: { $in: companyIds } }).lean(),
            InvoiceData.find({ companyId: { $in: companyIds } }).lean(),
            ExpenseData.find({ companyId: { $in: companyIds } }).lean(),
            PurchaseOrderData.find({ companyId: { $in: companyIds } }).lean(),
            StockTransferData.find({ companyId: { $in: companyIds } }).lean(),
            AgencyClientData.find({ companyId: { $in: companyIds } }).lean(),
            AgencyProjectData.find({ companyId: { $in: companyIds } }).lean(),
            InvoiceTemplateData.find({ companyId: { $in: companyIds } }).lean()
        ]);

        const formatDocs = (docs: any[]) => docs.map((d: any) => {
            const rest = { ...d };
            delete rest._id;
            delete rest.__v;
            return { id: d._id.toString(), ...rest };
        });

        const safeCompanies = companies.map((company: any) => ({
            ...company,
            team: (company.team || []).map((member: any) => {
                const safeMember = { ...member };
                delete safeMember.password;
                return safeMember;
            }),
        }));
        const payload: any = {
            companies: formatDocs(safeCompanies),
            parties: formatDocs(parties),
            products: formatDocs(products),
            invoices: formatDocs(invoices),
            expenses: formatDocs(expenses),
            purchaseOrders: formatDocs(purchaseOrders),
            stockTransfers: formatDocs(stockTransfers),
            agencyClients: formatDocs(agencyClients),
            agencyProjects: formatDocs(agencyProjects),
            templates: formatDocs(templates),
            hsnCache: [],
            aiApiKey: '',
            aiUsageCount: 0,
            primarySwapCount: 0
        };

        if (identity.kind === 'firebase') {
            payload.user = { ...user, uid: user._id, id: undefined, _id: undefined, __v: undefined };
        }

        let cloudTime = 0;
        const allDocs = [
            user, ...companies, ...parties, ...products, ...invoices, ...expenses,
            ...purchaseOrders, ...stockTransfers, ...agencyClients, ...agencyProjects, ...templates
        ];
        allDocs.forEach((d: any) => {
            if (d.updatedAt) {
                const time = new Date(d.updatedAt).getTime();
                if (time > cloudTime) cloudTime = time;
            }
        });

        return NextResponse.json({
            payload,
            updatedAt: cloudTime || Date.now()
        });
    } catch (error: any) {
        console.error('GET /api/sync error:', error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

export async function POST(req: Request) {
    try {
        const identity = await getRequestIdentity(req);
        if (!identity) {
            return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
        }

        const body = await req.json();
        const payload = body?.payload;
        const deletions = Array.isArray(body?.payload?.deletions) ? body.payload.deletions : [];
        if (!payload || typeof payload !== 'object') {
            return NextResponse.json({ error: 'Sync payload is required' }, { status: 400 });
        }

        const userId = identity.uid;
        await dbConnect();

        const now = Date.now();
        const nowStr = new Date(now).toISOString();

        const user = payload.user || {};
        let companies = Array.isArray(payload.companies) ? payload.companies : [];
        const parties = Array.isArray(payload.parties) ? payload.parties : [];
        let products = Array.isArray(payload.products) ? payload.products : [];
        let invoices = Array.isArray(payload.invoices) ? payload.invoices : [];
        const expenses = Array.isArray(payload.expenses) ? payload.expenses : [];
        const purchaseOrders = Array.isArray(payload.purchaseOrders) ? payload.purchaseOrders : [];
        const stockTransfers = Array.isArray(payload.stockTransfers) ? payload.stockTransfers : [];
        const agencyClients = Array.isArray(payload.agencyClients) ? payload.agencyClients : [];
        const agencyProjects = Array.isArray(payload.agencyProjects) ? payload.agencyProjects : [];
        const templates = Array.isArray(payload.templates) ? payload.templates : [];
        const getDocumentId = (item: any) => String(item?.id || item?._id || '');

        if (identity.kind === 'staff') {
            const company = await CompanyData.findOne({ _id: identity.companyId, userId }).lean() as any;
            const activeMember = company?.team?.find((member: any) =>
                member.id === identity.teamMemberId && member.role === identity.role
            );
            if (!company || !activeMember) {
                return NextResponse.json({ error: 'Staff account is no longer authorized' }, { status: 403 });
            }
            companies = companies.filter((item: any) => getDocumentId(item) === identity.companyId);
        }

        if (companies.some((company: any) => !getDocumentId(company))) {
            return NextResponse.json({ error: 'Every company must have an ID' }, { status: 400 });
        }

        const ownedCompanyIds = identity.kind === 'staff'
            ? [identity.companyId]
            : Array.from(new Set([
                ...await CompanyData.find({ userId }).distinct('_id'),
                ...companies.map(getDocumentId),
            ].map(String)));
        const ownedCompanyIdSet = new Set(ownedCompanyIds);
        const deletionCollections: Record<string, any> = {
            parties: PartyData,
            products: ProductData,
            invoices: InvoiceData,
            expenses: ExpenseData,
            purchaseOrders: PurchaseOrderData,
            stockTransfers: StockTransferData,
            agencyClients: AgencyClientData,
            agencyProjects: AgencyProjectData,
            templates: InvoiceTemplateData,
        };
        if (deletions.some((deletion: any) =>
            !deletion || typeof deletion.recordId !== 'string' || !deletion.recordId ||
            (deletion.collection !== 'companies' && !deletionCollections[deletion.collection]) ||
            (deletion.collection === 'companies' && identity.kind === 'staff') ||
            (deletion.collection === 'companies' && !ownedCompanyIdSet.has(String(deletion.recordId))) ||
            (deletion.collection !== 'companies' &&
                (!deletion.companyId || !ownedCompanyIdSet.has(String(deletion.companyId))))
        )) {
            return NextResponse.json({ error: 'Sync contains an invalid or unauthorized deletion' }, { status: 403 });
        }
        const deletedCompanyIds = new Set(deletions
            .filter((deletion: any) => deletion.collection === 'companies')
            .map((deletion: any) => String(deletion.recordId)));

        const childCollections = [parties, products, invoices, expenses, purchaseOrders, stockTransfers, agencyClients, agencyProjects, templates];
        if (childCollections.some(items => items.some((item: any) =>
            !item.companyId || !ownedCompanyIdSet.has(String(item.companyId))
        ))) {
            return NextResponse.json({ error: 'Sync contains records outside the authenticated account' }, { status: 403 });
        }

        const localTime = Number(body.localTime) || 0;
        if (localTime > 0 && body.force !== true) {
            const models = [
                PartyData, ProductData, InvoiceData, ExpenseData,
                PurchaseOrderData, StockTransferData, AgencyClientData, AgencyProjectData, InvoiceTemplateData,
            ];
            const [userRecord, companyRecords, ...records] = await Promise.all([
                UserData.findById(userId).select('updatedAt').lean(),
                CompanyData.find({ _id: { $in: ownedCompanyIds } }).select('updatedAt').lean(),
                ...models.map(Model => Model.find({ companyId: { $in: ownedCompanyIds } }).select('updatedAt').lean()),
            ]);
            let cloudUpdatedAt = userRecord?.updatedAt ? new Date(userRecord.updatedAt).getTime() : 0;
            [...companyRecords, ...records.flat()].forEach((record: any) => {
                const updatedAt = record.updatedAt ? new Date(record.updatedAt).getTime() : 0;
                cloudUpdatedAt = Math.max(cloudUpdatedAt, updatedAt);
            });
            if (cloudUpdatedAt > localTime) {
                return NextResponse.json({
                    error: 'Sync conflict: cloud data changed after this device last synced',
                    updatedAt: cloudUpdatedAt,
                }, { status: 409 });
            }
        }

        if (identity.kind === 'firebase' && user && typeof user === 'object') {
            const safeUser = {
                email: identity.email || user.email,
                name: user.name,
                phone: user.phone,
                photoUrl: user.photoUrl,
                createdAt: user.createdAt,
                updatedAt: nowStr,
            };
            if (!safeUser.email) {
                return NextResponse.json({ error: 'Account email is required to sync' }, { status: 400 });
            }
            await UserData.findOneAndUpdate({ _id: userId }, { $set: safeUser }, { upsert: true });
        }

        const syncCollection = async (Model: any, items: any[], scope: 'company' | 'record') => {
            if (!items.length) return;
            const ops = [];
            for (const item of items) {
                const doc = { ...item };
                const docId = getDocumentId(doc);
                const companyId = scope === 'record' ? String(doc.companyId || '') : '';
                if (!docId || (scope === 'record' && !companyId)) {
                    throw new Error('Sync record is missing its ID or company ID');
                }
                if ((scope === 'company' && deletedCompanyIds.has(docId)) ||
                    (scope === 'record' && deletedCompanyIds.has(companyId))) {
                    continue;
                }

                delete doc.id;
                delete doc._id;
                doc.updatedAt = nowStr;

                if (scope === 'company') {
                    doc.userId = userId;
                    if (identity.kind === 'staff') {
                        delete doc.team;
                        delete doc.licenseNo;
                        delete doc.branches;
                        delete doc.userId;
                    } else if (Array.isArray(doc.team)) {
                        const existing = await CompanyData.findOne({ _id: docId, userId }).select('team').lean() as any;
                        const existingMembers = new Map((existing?.team || []).map((member: any) => [member.id, member]));
                        doc.team = await Promise.all(doc.team.map(async (member: any) => {
                            const previous = existingMembers.get(member.id) as any;
                            const password = member.password || previous?.password;
                            if (!password) return member;
                            if (password === previous?.password && isTeamPasswordHash(password)) return { ...member, password };
                            return { ...member, password: await hashTeamPassword(password) };
                        }));
                    }
                }

                const filter = scope === 'company'
                    ? { _id: docId, userId }
                    : { _id: docId, companyId };

                ops.push({
                    updateOne: {
                        filter,
                        update: { $set: doc },
                        upsert: true,
                    },
                });
            }
            if (ops.length) await Model.bulkWrite(ops);
        };

        invoices = invoices.map((inv: any) => {
            const grandTotal = Math.max(0, Number(inv.grandTotal) || 0);
            const rawPayments = Array.isArray(inv.payments) ? inv.payments : [];
            const sanitizedPayments = rawPayments
                .filter((p: any) => Number(p.amount) > 0)
                .map((p: any) => ({ ...p, amount: Math.round((Number(p.amount) || 0) * 100) / 100 }));

            const totalPaid = sanitizedPayments.reduce((sum: number, p: any) => sum + p.amount, 0);
            const amountPaid = Math.min(grandTotal, totalPaid);
            const balanceDue = Math.max(0, Math.round((grandTotal - amountPaid) * 100) / 100);
            const changeAmount = totalPaid > grandTotal ? Math.round((totalPaid - grandTotal) * 100) / 100 : 0;

            return {
                ...inv,
                grandTotal,
                amountPaid,
                balanceDue,
                changeAmount,
                payments: sanitizedPayments
            };
        });

        const companyMap = new Map<string, any>();
        companies.forEach((company: any) => companyMap.set(getDocumentId(company), company));
        products = products.map((p: any) => {
            const comp = companyMap.get(String(p.companyId));
            const allowNeg = comp?.allowNegativeStock ?? false;
            const stockQty = allowNeg ? Number(p.stockQty) || 0 : Math.max(0, Number(p.stockQty) || 0);
            return {
                ...p,
                stockQty
            };
        });

        await syncCollection(CompanyData, companies, 'company');
        await syncCollection(PartyData, parties, 'record');
        await syncCollection(ProductData, products, 'record');
        await syncCollection(InvoiceData, invoices, 'record');
        await syncCollection(ExpenseData, expenses, 'record');
        await syncCollection(PurchaseOrderData, purchaseOrders, 'record');
        await syncCollection(StockTransferData, stockTransfers, 'record');
        await syncCollection(AgencyClientData, agencyClients, 'record');
        await syncCollection(AgencyProjectData, agencyProjects, 'record');
        await syncCollection(InvoiceTemplateData, templates, 'record');

        for (const deletion of deletions) {
            if (deletion.collection === 'companies') {
                const companyId = String(deletion.recordId);
                await Promise.all([
                    PartyData.deleteMany({ companyId }),
                    ProductData.deleteMany({ companyId }),
                    InvoiceData.deleteMany({ companyId }),
                    ExpenseData.deleteMany({ companyId }),
                    PurchaseOrderData.deleteMany({ companyId }),
                    StockTransferData.deleteMany({ companyId }),
                    AgencyClientData.deleteMany({ companyId }),
                    AgencyProjectData.deleteMany({ companyId }),
                    InvoiceTemplateData.deleteMany({ companyId }),
                    CompanyData.deleteOne({ _id: companyId, userId }),
                ]);
            } else {
                const Model = deletionCollections[deletion.collection];
                await Model.deleteOne({
                    _id: String(deletion.recordId),
                    companyId: String(deletion.companyId),
                });
            }
        }

        return NextResponse.json({ success: true, updatedAt: now });

    } catch (error: any) {
        console.error('POST /api/sync error:', error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
