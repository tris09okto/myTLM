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

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const { identifiers } = extractSessionIdentifiers(session);

    if (identifiers.length === 0) {
      return NextResponse.json(
        { success: false, message: "Unauthorized" },
        { status: 401 }
      );
    }

    const idMitra = parsePositiveInt(req.nextUrl.searchParams.get("id_mitra"));
    if (!idMitra) {
      return NextResponse.json(
        { success: false, message: "Parameter id_mitra wajib valid." },
        { status: 400 }
      );
    }

    const mitra = await getAuthorizedMitraById(identifiers, idMitra, {
      onlyActiveMitra: true,
    });

    if (!mitra) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Mitra tidak aktif atau tidak berada di bawah pengawasan tim Anda.",
        },
        { status: 403 }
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
          sm.updated_at
       FROM stok_mitra sm
       INNER JOIN mitra m
         ON m.id = sm.id_mitra
       WHERE sm.id_mitra = ?
       ORDER BY sm.nama_barang ASC`,
      [idMitra]
    );

    return NextResponse.json({ success: true, mitra, data: rows });
  } catch (error) {
    console.error("Error GET /api/spv/stok-mitra:", error);
    return NextResponse.json(
      { success: false, message: "Gagal memuat data stok mitra." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const { identifiers, actor } = extractSessionIdentifiers(session);

    if (identifiers.length === 0) {
      return NextResponse.json(
        { success: false, message: "Unauthorized" },
        { status: 401 }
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

    const mitra = await getAuthorizedMitraById(identifiers, idMitra, {
      onlyActiveMitra: true,
    });
    if (!mitra) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Mitra tidak aktif atau tidak terdaftar pada bawahan Anda.",
        },
        { status: 403 }
      );
    }

    const [result] = await pool.query<ResultSetHeader>(
      `INSERT INTO stok_mitra (id_mitra, nama_barang, jumlah_stok, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?)`,
      [idMitra, namaBarang, jumlahStok, actor, actor]
    );

    return NextResponse.json(
      {
        success: true,
        message: "Data stok mitra berhasil ditambahkan.",
        data: { id: result.insertId, id_mitra: idMitra },
      },
      { status: 201 }
    );
  } catch (error: any) {
    if (error?.code === "ER_DUP_ENTRY") {
      return NextResponse.json(
        {
          success: false,
          message:
            "Nama barang tersebut sudah ada pada mitra ini. Gunakan tombol Edit untuk mengubah stok.",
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
    console.error("Error POST /api/spv/stok-mitra:", error);
    return NextResponse.json(
      { success: false, message: "Gagal menambahkan stok mitra." },
      { status: 500 }
    );
  }
}