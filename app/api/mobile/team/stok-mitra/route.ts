import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { NextRequest, NextResponse } from 'next/server';

import { pool } from '@/lib/db';
import { getMobilePrincipal } from '@/lib/mobile/auth/service';
import { normalizeStockItemName, toIsoStringSafe } from '@/lib/mobile/stok-mitra';
import { getAuthorizedMitraById, parseNonNegativeInt, parsePositiveInt } from '@/lib/spvMitra';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function getMysqlErrorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;

    return typeof code === 'string' ? code : undefined;
  }

  return undefined;
}

export async function GET(request: NextRequest) {
  const principal = await getMobilePrincipal(request);

  if (!principal || principal.role !== 'supervisor') {
    return NextResponse.json(
      { success: false, message: 'Akses ditolak. Silakan masuk sebagai supervisor.' },
      { status: 401 },
    );
  }

  try {
    const idMitra = parsePositiveInt(request.nextUrl.searchParams.get('id_mitra'));

    if (!idMitra) {
      return NextResponse.json(
        { success: false, message: 'Mitra wajib dipilih terlebih dahulu.' },
        { status: 400 },
      );
    }

    const mitra = await getAuthorizedMitraById([principal.username], idMitra, {
      onlyActiveMitra: true,
    });

    if (!mitra) {
      return NextResponse.json(
        {
          success: false,
          message: 'Mitra tidak aktif atau tidak berada di bawah pengawasan tim Anda.',
        },
        { status: 403 },
      );
    }

    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT
          sm.id,
          sm.id_mitra,
          m.kode_mitra,
          m.nama_mitra,
          m.alamat_mitra,
          m.status AS status_mitra,
          sm.nama_barang,
          sm.jumlah_stok,
          sm.updated_by,
          sm.updated_at
       FROM stok_mitra sm
       INNER JOIN mitra m
         ON m.id = sm.id_mitra
       WHERE sm.id_mitra = ?
       ORDER BY sm.nama_barang ASC`,
      [idMitra],
    );

    const data = rows.map((row) => ({
      id: Number(row.id),
      id_mitra: Number(row.id_mitra),
      kode_mitra: String(row.kode_mitra),
      nama_mitra: String(row.nama_mitra),
      alamat_mitra: String(row.alamat_mitra),
      status_mitra: String(row.status_mitra),
      nama_barang: String(row.nama_barang),
      jumlah_stok: Number(row.jumlah_stok),
      updated_by: row.updated_by ? String(row.updated_by) : null,
      updated_at: toIsoStringSafe(row.updated_at),
    }));

    return NextResponse.json({ success: true, mitra, data });
  } catch (error) {
    console.error('Error GET /api/mobile/team/stok-mitra:', error);
    return NextResponse.json(
      { success: false, message: 'Data stok mitra tidak dapat dimuat.' },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  const principal = await getMobilePrincipal(request);

  if (!principal || principal.role !== 'supervisor') {
    return NextResponse.json(
      { success: false, message: 'Akses ditolak. Silakan masuk sebagai supervisor.' },
      { status: 401 },
    );
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, message: 'Data permintaan tidak valid.' },
      { status: 400 },
    );
  }

  const payload =
    typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
  const idMitra = parsePositiveInt(payload.id_mitra);
  const namaBarang = normalizeStockItemName(payload.nama_barang);
  const jumlahStok = parseNonNegativeInt(payload.jumlah_stok);

  if (!idMitra) {
    return NextResponse.json(
      { success: false, message: 'Nama mitra wajib dipilih.' },
      { status: 400 },
    );
  }

  if (!namaBarang || namaBarang.length > 255) {
    return NextResponse.json(
      { success: false, message: 'Nama barang wajib diisi (maksimal 255 karakter).' },
      { status: 400 },
    );
  }

  if (jumlahStok === null) {
    return NextResponse.json(
      { success: false, message: 'Jumlah stok harus berupa angka bulat minimal 0.' },
      { status: 400 },
    );
  }

  try {
    const mitra = await getAuthorizedMitraById([principal.username], idMitra, {
      onlyActiveMitra: true,
    });

    if (!mitra) {
      return NextResponse.json(
        {
          success: false,
          message: 'Mitra tidak aktif atau tidak terdaftar pada anggota tim Anda.',
        },
        { status: 403 },
      );
    }

    const actor = principal.username.trim().slice(0, 100);
    const [result] = await pool.query<ResultSetHeader>(
      `INSERT INTO stok_mitra (id_mitra, nama_barang, jumlah_stok, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?)`,
      [idMitra, namaBarang, jumlahStok, actor, actor],
    );

    return NextResponse.json(
      {
        success: true,
        message: 'Data stok barang berhasil ditambahkan.',
        data: { id: result.insertId, id_mitra: idMitra },
      },
      { status: 201 },
    );
  } catch (error) {
    const code = getMysqlErrorCode(error);

    if (code === 'ER_DUP_ENTRY') {
      return NextResponse.json(
        {
          success: false,
          message:
            'Barang ini sudah ada untuk mitra tersebut. Gunakan menu Ubah untuk memperbarui jumlah stok.',
        },
        { status: 409 },
      );
    }

    if (code === 'ER_NO_REFERENCED_ROW_2') {
      return NextResponse.json(
        { success: false, message: 'Data mitra tujuan tidak ditemukan.' },
        { status: 400 },
      );
    }

    console.error('Error POST /api/mobile/team/stok-mitra:', error);
    return NextResponse.json(
      { success: false, message: 'Data stok barang gagal ditambahkan.' },
      { status: 500 },
    );
  }
}
