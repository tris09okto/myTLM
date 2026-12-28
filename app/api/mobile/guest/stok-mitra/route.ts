import { NextRequest, NextResponse } from 'next/server';

import { getMobilePrincipal } from '@/lib/mobile/auth/service';
import { getGuestStockOverview, parseStockCondition } from '@/lib/mobile/stok-mitra';
import { parsePositiveInt } from '@/lib/spvMitra';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const principal = await getMobilePrincipal(request);

  if (!principal || principal.role !== 'guest') {
    return NextResponse.json(
      { success: false, message: 'Akses ditolak. Silakan masuk sebagai guest.' },
      { status: 401 },
    );
  }

  try {
    const { searchParams } = request.nextUrl;
    const rawIdMitra = (searchParams.get('id_mitra') ?? '').trim();
    const search = (searchParams.get('search') ?? '').trim();
    const kondisi = parseStockCondition(searchParams.get('kondisi'));

    if (search.length > 128) {
      return NextResponse.json(
        { success: false, message: 'Kata pencarian terlalu panjang.' },
        { status: 400 },
      );
    }

    if (!kondisi) {
      return NextResponse.json(
        { success: false, message: 'Pilihan kondisi stok tidak valid.' },
        { status: 400 },
      );
    }

    let selectedIdMitra: number | null = null;

    if (rawIdMitra && rawIdMitra.toUpperCase() !== 'ALL') {
      selectedIdMitra = parsePositiveInt(rawIdMitra);

      if (!selectedIdMitra) {
        return NextResponse.json(
          { success: false, message: 'Pilihan mitra tidak valid.' },
          { status: 400 },
        );
      }
    }

    const result = await getGuestStockOverview({
      idMitra: selectedIdMitra,
      search,
      kondisi,
    });

    if (result.kind === 'not_found') {
      return NextResponse.json(
        { success: false, message: 'Data mitra tidak ditemukan.' },
        { status: 404 },
      );
    }

    return NextResponse.json({
      success: true,
      lowStockThreshold: result.lowStockThreshold,
      selectedMitra: result.selectedMitra,
      stats: result.stats,
      mitraSummary: result.mitraSummary,
      filteredCount: result.filteredCount,
      data: result.data,
    });
  } catch (error) {
    console.error('Error GET /api/mobile/guest/stok-mitra:', error);
    return NextResponse.json(
      { success: false, message: 'Data stok barang mitra tidak dapat dimuat.' },
      { status: 500 },
    );
  }
}
