import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { NextRequest, NextResponse } from 'next/server';

import { pool } from '@/lib/db';
import { getMobilePrincipal } from '@/lib/mobile/auth/service';
import { normalizeStockItemName } from '@/lib/mobile/stok-mitra';
import { getAuthorizedMitraById, parseNonNegativeInt, parsePositiveInt } from '@/lib/spvMitra';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ id: string }>;
}

function getMysqlErrorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;

    return typeof code === 'string' ? code : undefined;
  }

  return undefined;
}

export async function PUT(request: NextRequest, context: RouteContext) {
  const principal = await getMobilePrincipal(request);

  if (!principal || principal.role !== 'supervisor') {
    return NextResponse.json(
      { success: false, message: 'Akses ditolak. Silakan masuk sebagai supervisor.' },
      { status: 401 },
    );
  }

  const { id } = await context.params;
  const stockId = parsePositiveInt(id);

  if (!stockId) {
    return NextResponse.json(
      { success: false, message: 'Data stok tidak valid.' },
      { status: 400 },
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
    const [existingRows] = await pool.query<RowDataPacket[]>(
      'SELECT id_mitra FROM stok_mitra WHERE id = ? LIMIT 1',
      [stockId],
    );

    if (existingRows.length === 0) {
      return NextResponse.json(
        { success: false, message: 'Data stok tidak ditemukan.' },
        { status: 404 },
      );
    }

    const currentMitraId = Number(existingRows[0].id_mitra);
    const [currentMitra, targetMitra] = await Promise.all([
      getAuthorizedMitraById([principal.username], currentMitraId, { onlyActiveMitra: true }),
      getAuthorizedMitraById([principal.username], idMitra, { onlyActiveMitra: true }),
    ]);

    if (!currentMitra || !targetMitra) {
      return NextResponse.json(
        {
          success: false,
          message: 'Anda tidak memiliki izin mengubah stok mitra ini atau status mitra tidak aktif.',
        },
        { status: 403 },
      );
    }

    const actor = principal.username.trim().slice(0, 100);
    const [result] = await pool.query<ResultSetHeader>(
      `UPDATE stok_mitra
       SET id_mitra = ?, nama_barang = ?, jumlah_stok = ?, updated_by = ?
       WHERE id = ? AND id_mitra = ?`,
      [idMitra, namaBarang, jumlahStok, actor, stockId, currentMitraId],
    );

    if (result.affectedRows === 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Data stok sudah berubah atau terhapus. Silakan muat ulang.',
        },
        { status: 409 },
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Data stok barang berhasil diperbarui.',
    });
  } catch (error) {
    const code = getMysqlErrorCode(error);

    if (code === 'ER_DUP_ENTRY') {
      return NextResponse.json(
        {
          success: false,
          message: 'Nama barang tersebut sudah terdaftar pada mitra tujuan.',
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

    console.error('Error PUT /api/mobile/team/stok-mitra/[id]:', error);
    return NextResponse.json(
      { success: false, message: 'Data stok barang gagal diperbarui.' },
      { status: 500 },
    );
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const principal = await getMobilePrincipal(request);

  if (!principal || principal.role !== 'supervisor') {
    return NextResponse.json(
      { success: false, message: 'Akses ditolak. Silakan masuk sebagai supervisor.' },
      { status: 401 },
    );
  }

  const { id } = await context.params;
  const stockId = parsePositiveInt(id);

  if (!stockId) {
    return NextResponse.json(
      { success: false, message: 'Data stok tidak valid.' },
      { status: 400 },
    );
  }

  try {
    const [existingRows] = await pool.query<RowDataPacket[]>(
      'SELECT id_mitra FROM stok_mitra WHERE id = ? LIMIT 1',
      [stockId],
    );

    if (existingRows.length === 0) {
      return NextResponse.json(
        { success: false, message: 'Data stok tidak ditemukan.' },
        { status: 404 },
      );
    }

    const currentMitraId = Number(existingRows[0].id_mitra);
    const mitra = await getAuthorizedMitraById([principal.username], currentMitraId, {
      onlyActiveMitra: true,
    });

    if (!mitra) {
      return NextResponse.json(
        {
          success: false,
          message:
            'Anda tidak memiliki izin menghapus stok mitra ini atau status mitra tidak aktif.',
        },
        { status: 403 },
      );
    }

    const [result] = await pool.query<ResultSetHeader>(
      'DELETE FROM stok_mitra WHERE id = ? AND id_mitra = ?',
      [stockId, currentMitraId],
    );

    if (result.affectedRows === 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Data stok sudah berubah atau terhapus.',
        },
        { status: 409 },
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Data stok barang berhasil dihapus.',
    });
  } catch (error) {
    console.error('Error DELETE /api/mobile/team/stok-mitra/[id]:', error);
    return NextResponse.json(
      { success: false, message: 'Data stok barang gagal dihapus.' },
      { status: 500 },
    );
  }
}
