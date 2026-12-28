import { NextRequest, NextResponse } from 'next/server';

import { getMobilePrincipal } from '@/lib/mobile/auth/service';
import { getAuthorizedMitrasBySpv } from '@/lib/spvMitra';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const principal = await getMobilePrincipal(request);

  if (!principal || principal.role !== 'supervisor') {
    return NextResponse.json(
      { success: false, message: 'Akses ditolak. Silakan masuk sebagai supervisor.' },
      { status: 401 },
    );
  }

  try {
    const query = (request.nextUrl.searchParams.get('q') ?? '').trim();

    if (query.length > 128) {
      return NextResponse.json(
        { success: false, message: 'Kata pencarian terlalu panjang.' },
        { status: 400 },
      );
    }

    const data = await getAuthorizedMitrasBySpv([principal.username], query, {
      onlyActiveMitra: true,
    });

    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error('Error GET /api/mobile/team/mitra-bawahan:', error);
    return NextResponse.json(
      { success: false, message: 'Daftar mitra tidak dapat dimuat.' },
      { status: 500 },
    );
  }
}
