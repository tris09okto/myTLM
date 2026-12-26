import { NextResponse } from 'next/server';

import { getMobilePrincipal } from '@/lib/mobile/auth/service';
import { getMitraStockByUsername } from '@/lib/mobile/stok-mitra';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const principal = await getMobilePrincipal(request);

  if (!principal || principal.role !== 'mitra') {
    return NextResponse.json(
      { success: false, message: 'Akses ditolak. Silakan masuk sebagai mitra.' },
      { status: 401 },
    );
  }

  try {
    const result = await getMitraStockByUsername(principal.username);

    if (result.kind === 'not_found') {
      return NextResponse.json(
        { success: false, message: 'Data mitra tidak ditemukan untuk akun ini.' },
        { status: 404 },
      );
    }

    if (result.kind === 'inactive') {
      return NextResponse.json(
        { success: false, message: 'Status akun mitra sedang tidak aktif.' },
        { status: 403 },
      );
    }

    return NextResponse.json({
      success: true,
      mitra: result.mitra,
      stats: result.stats,
      data: result.data,
    });
  } catch (error) {
    console.error('Error GET /api/mobile/mitra/stok-mitra:', error);
    return NextResponse.json(
      { success: false, message: 'Data stok barang mitra tidak dapat dimuat.' },
      { status: 500 },
    );
  }
}
