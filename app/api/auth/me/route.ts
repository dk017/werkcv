import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUserFromRequest } from '@/lib/auth';
import { isGoogleOAuthConfigured } from '@/lib/google-oauth';
import { getWorkspaceEntitlementsForUser, isWorkspaceSwitcherEnabled } from '@/lib/workspace/entitlements';

export async function GET(request: NextRequest) {
    const googleOAuthEnabled = isGoogleOAuthConfigured();
    const user = await getCurrentUserFromRequest(request);
    if (!user) return NextResponse.json({ authenticated: false, googleOAuthEnabled }, {
        status: 401,
        headers: { 'Cache-Control': 'private, no-store' },
    });
    const workspaces = await getWorkspaceEntitlementsForUser(user.id);
    return NextResponse.json({
        authenticated: true,
        googleOAuthEnabled,
        user: {
            id: user.id,
            email: user.email,
        },
        workspaces,
        workspaceSwitcherEnabled: isWorkspaceSwitcherEnabled(workspaces),
    }, {
        headers: { 'Cache-Control': 'private, no-store' },
    });
}
