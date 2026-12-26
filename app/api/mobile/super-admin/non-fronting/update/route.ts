import { NextResponse } from 'next/server';

import { getMobilePrincipal } from '@/lib/mobile/auth/service';
import { updateNonFrontingAccount } from '@/lib/mobile/update-non-fronting';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const principal = await getMobilePrincipal(request);

  if (!principal || principal.role !== 'super_admin') {
    return NextResponse.json({ success: false, message: 'Akses ditolak.' }, { status: 401 });
  }

  return updateNonFrontingAccount(request);
}
