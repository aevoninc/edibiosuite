import { NextResponse } from 'next/server';
import dbConnect from '@/lib/mongodb';
import { CompanyData } from '@/lib/models';
import { createStaffSession, getStaffCookieName, getStaffSessionCookieOptions, hashTeamPassword, verifyTeamPassword } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
    try {
        const { licenseNo, email, password, branchLicenseKey, teamMemberId } = await req.json();
        const branchLogin = typeof branchLicenseKey === 'string' && branchLicenseKey.length > 0;
        if (
            typeof password !== 'string' || password.length === 0 ||
            (branchLogin
                ? typeof teamMemberId !== 'string' || teamMemberId.length === 0
                : typeof licenseNo !== 'string' || !licenseNo || typeof email !== 'string' || !email)
        ) {
            return NextResponse.json({ error: 'Missing credentials' }, { status: 400 });
        }

        await dbConnect();
        const company = branchLogin
            ? await CompanyData.findOne({ 'branches.licenseKey': branchLicenseKey }).lean() as any
            : await CompanyData.findOne({ licenseNo }).lean() as any;
        if (!company) {
            return NextResponse.json({ error: 'Invalid company or branch license' }, { status: 404 });
        }

        const branch = branchLogin
            ? (company.branches || []).find((item: any) => item.licenseKey === branchLicenseKey)
            : null;
        const branchTeam = branch
            ? (company.team || []).filter((member: any) => member.branchId === branch.id)
            : [];
        const eligibleTeam = branch && branchTeam.length > 0 ? branchTeam : (company.team || []);
        const teamMember = eligibleTeam.find((member: any) =>
            branchLogin
                ? (member.id === teamMemberId || member.name === teamMemberId || member.contact === teamMemberId) &&
                    typeof member.password === 'string'
                : (member.contact === email || member.name === email) && typeof member.password === 'string'
        );

        if (!teamMember || !await verifyTeamPassword(password, teamMember.password)) {
            return NextResponse.json({ error: 'Invalid Username or Password' }, { status: 401 });
        }

        if (!company.userId || !teamMember.id || !teamMember.role || (branchLogin && !branch)) {
            return NextResponse.json({ error: 'Team account is missing required identity information' }, { status: 403 });
        }

        if (!teamMember.password.startsWith('scrypt$')) {
            const hashedPassword = await hashTeamPassword(teamMember.password);
            const updatedTeam = (company.team || []).map((member: any) =>
                member.id === teamMember.id ? { ...member, password: hashedPassword } : member
            );
            await CompanyData.updateOne({ _id: company._id }, { $set: { team: updatedTeam } });
        }

        const safeTeamMember = Object.fromEntries(
            Object.entries(teamMember).filter(([key]) => key !== 'password')
        );
        const safeCompany = { id: String(company._id), name: company.name, type: company.type };
        const safeBranch = branch ? { id: branch.id, name: branch.name } : null;
        const response = NextResponse.json({
            success: true,
            company: safeCompany,
            teamMember: safeTeamMember,
            ownerUid: company.userId,
            branch: safeBranch,
        });
        response.cookies.set(
            getStaffCookieName(),
            createStaffSession(company.userId, company._id, teamMember.id, teamMember.role),
            getStaffSessionCookieOptions()
        );
        return response;

    } catch (error: any) {
        console.error('Role Auth Error:', error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

export async function DELETE() {
    const response = NextResponse.json({ success: true });
    response.cookies.set(getStaffCookieName(), '', { ...getStaffSessionCookieOptions(), maxAge: 0 });
    return response;
}
