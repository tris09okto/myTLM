import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { authOptions } from "@/app/api/auth/[...nextauth]/route"; // sesuaikan path
import {pool} from "@/lib/db"; // sesuaikan path
import {
  extractSessionIdentifiers,
  getAuthorizedMitraById,
  parseNonNegativeInt,
  parsePositiveInt,
} from "@/lib/spvMitra";

// Next.js 15+: params berupa Promise. Untuk Next.js 14, hapus Promise dan await.
interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PUT(req: NextRequest, context: RouteContext) {
  try {
    const session = await getServerSession(authOptions);
    const { identifiers, actor } = extractSessionIdentifiers(session);

    if (identifiers.length === 0) {
      return NextResponse.json(
        { success: false, message: "Unauthorized" },
        { status: 401 }
      );
    }

    const { id } = await context.params;
    const stockId = parsePositiveInt(id);
    if (!stockId) {
      return NextResponse.json(
        { success: false, message: "ID stok tidak valid." },
        { status: 400 }
      );
    }

    const body = await req.json();
    const idMitra = parsePositiveInt(body?.id_mitra);
    const namaBarang = String(body?.nama_barang ?? "")
      .trim()
      .replace(/\s+/g, " ");
    const jumlahStok = parseNonNegativeInt(body?.jumlah_stok);

    if (!idMitra) {
      return NextResponse.json(
        { success: false, message: "Nama mitra wajib dipilih." },
        { status: 400 }
      );
    }
    if (!namaBarang || namaBarang.length > 255) {
      return NextResponse.json(
        {
          success: false,
          message: "Nama barang wajib diisi (maksimal 255 karakter).",
        },
        { status: 400 }
      );
    }
    if (jumlahStok === null) {
      return NextResponse.json(
        {
          success: false,
          message: "Jumlah stok harus bilangan bulat antara 0 dan 2.147.483.647.",
        },
        { status: 400 }
      );
    }

    const [existingRows] = await pool.query<RowDataPacket[]>(
      `SELECT id_mitra FROM stok_mitra WHERE id = ? LIMIT 1`,
      [stockId]
    );
    if (existingRows.length === 0) {
      return NextResponse.json(
        { success: false, message: "Data stok tidak ditemukan." },
        { status: 404 }
      );
    }

    const currentMitraId = Number(existingRows[0].id_mitra);
    const [currentMitra, targetMitra] = await Promise.all([
      getAuthorizedMitraById(identifiers, currentMitraId, {
        onlyActiveMitra: true,
      }),
      getAuthorizedMitraById(identifiers, idMitra, {
        onlyActiveMitra: true,
      }),
    ]);

    if (!currentMitra || !targetMitra) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Anda tidak memiliki izin mengubah stok mitra ini (atau mitra berstatus INACTIVE).",
        },
        { status: 403 }
      );
    }

    const [result] = await pool.query<ResultSetHeader>(
      `UPDATE stok_mitra
       SET id_mitra = ?, nama_barang = ?, jumlah_stok = ?, updated_by = ?
       WHERE id = ? AND id_mitra = ?`,
      [idMitra, namaBarang, jumlahStok, actor, stockId, currentMitraId]
    );

    if (result.affectedRows === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "Data stok berubah atau telah dihapus. Silakan muat ulang.",
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Data stok mitra berhasil diperbarui.",
    });
  } catch (error: any) {
    if (error?.code === "ER_DUP_ENTRY") {
      return NextResponse.json(
        {
          success: false,
          message: "Nama barang tersebut sudah terdaftar pada mitra tujuan.",
        },
        { status: 409 }
      );
    }
    if (error?.code === "ER_NO_REFERENCED_ROW_2") {
      return NextResponse.json(
        { success: false, message: "Data mitra tujuan tidak ditemukan." },
        { status: 400 }
      );
    }
    console.error("Error PUT /api/spv/stok-mitra/[id]:", error);
    return NextResponse.json(
      { success: false, message: "Gagal memperbarui data stok mitra." },
      { status: 500 }
    );
  }
}

export async function DELETE(_req: NextRequest, context: RouteContext) {
  try {
    const session = await getServerSession(authOptions);
    const { identifiers } = extractSessionIdentifiers(session);

    if (identifiers.length === 0) {
      return NextResponse.json(
        { success: false, message: "Unauthorized" },
        { status: 401 }
      );
    }

    const { id } = await context.params;
    const stockId = parsePositiveInt(id);
    if (!stockId) {
      return NextResponse.json(
        { success: false, message: "ID stok tidak valid." },
        { status: 400 }
      );
    }

    const [existingRows] = await pool.query<RowDataPacket[]>(
      `SELECT id_mitra FROM stok_mitra WHERE id = ? LIMIT 1`,
      [stockId]
    );
    if (existingRows.length === 0) {
      return NextResponse.json(
        { success: false, message: "Data stok tidak ditemukan." },
        { status: 404 }
      );
    }

    const currentMitraId = Number(existingRows[0].id_mitra);
    const mitra = await getAuthorizedMitraById(identifiers, currentMitraId, {
      onlyActiveMitra: true,
    });
    if (!mitra) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Anda tidak memiliki izin menghapus stok mitra ini (atau mitra berstatus INACTIVE).",
        },
        { status: 403 }
      );
    }

    const [result] = await pool.query<ResultSetHeader>(
      `DELETE FROM stok_mitra WHERE id = ? AND id_mitra = ?`,
      [stockId, currentMitraId]
    );

    if (result.affectedRows === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "Data stok sudah berubah atau telah dihapus.",
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Data stok mitra berhasil dihapus.",
    });
  } catch (error) {
    console.error("Error DELETE /api/spv/stok-mitra/[id]:", error);
    return NextResponse.json(
      { success: false, message: "Gagal menghapus data stok mitra." },
      { status: 500 }
    );
  }
}