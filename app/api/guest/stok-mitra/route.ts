import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import type { RowDataPacket } from "mysql2";
import { authOptions } from "@/lib/auth"; // sesuaikan path (atau "@/app/api/auth/[...nextauth]/route")
import {pool} from "@/lib/db"; // sesuaikan path koneksi mysql2/promise

export const dynamic = "force-dynamic";

const LOW_STOCK_THRESHOLD = 10;
const ALLOWED_KONDISI = new Set(["ALL", "TERSEDIA", "MENIPIS", "HABIS"]);

function parsePositiveInt(raw: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const num = Number(trimmed);
  if (!Number.isSafeInteger(num) || num <= 0 || num > 2_147_483_647) {
    return null;
  }
  return num;
}

function escapeLikePattern(value: string): string {
  // Gunakan '!' sebagai escape char agar aman walau NO_BACKSLASH_ESCAPES aktif
  return value.replace(/([!%_])/g, "!$1");
}

function toIsoStringSafe(value: unknown): string | null {
  if (!value) return null;
  const dateObj = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(dateObj.getTime())) return null;
  return dateObj.toISOString();
}

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const user = session?.user as { role?: string | null } | undefined;

    if (!user) {
      return NextResponse.json(
        { success: false, message: "Unauthorized. Silakan login kembali." },
        { status: 401 }
      );
    }

    const role = String(user.role ?? "").trim().toLowerCase();
    // Jika admin/super_admin juga diizinkan membuka /guest, sesuaikan daftar role di sini
    if (role !== "guest") {
      return NextResponse.json(
        { success: false, message: "Akses khusus akun Guest." },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const rawIdMitra = (searchParams.get("id_mitra") ?? "").trim();
    const search = (searchParams.get("search") ?? "").trim();
    const kondisi = (searchParams.get("kondisi") ?? "ALL").trim().toUpperCase();

    let selectedIdMitra: number | null = null;
    if (rawIdMitra && rawIdMitra.toUpperCase() !== "ALL") {
      selectedIdMitra = parsePositiveInt(rawIdMitra);
      if (!selectedIdMitra) {
        return NextResponse.json(
          { success: false, message: "Parameter id_mitra tidak valid." },
          { status: 400 }
        );
      }
    }

    if (!ALLOWED_KONDISI.has(kondisi)) {
      return NextResponse.json(
        { success: false, message: "Parameter kondisi tidak valid." },
        { status: 400 }
      );
    }

    // 1. Ringkasan stok per mitra (selalu semua mitra untuk dropdown & tab Ringkasan)
    const [summaryRows] = await pool.query<RowDataPacket[]>(
      `SELECT
          m.id,
          m.kode_mitra,
          m.nama_mitra,
          m.status,
          COUNT(sm.id) AS total_jenis_barang,
          COALESCE(SUM(sm.jumlah_stok), 0) AS total_unit_stok,
          COALESCE(SUM(CASE WHEN sm.jumlah_stok = 0 THEN 1 ELSE 0 END), 0) AS total_stok_habis,
          COALESCE(SUM(CASE WHEN sm.jumlah_stok > 0 AND sm.jumlah_stok <= ? THEN 1 ELSE 0 END), 0) AS total_stok_menipis,
          MAX(sm.updated_at) AS last_updated_at
       FROM mitra m
       LEFT JOIN stok_mitra sm
         ON sm.id_mitra = m.id
       GROUP BY m.id, m.kode_mitra, m.nama_mitra, m.status
       ORDER BY m.nama_mitra ASC`,
      [LOW_STOCK_THRESHOLD]
    );

    const mitraSummary = summaryRows.map((r) => ({
      id: Number(r.id),
      kode_mitra: String(r.kode_mitra),
      nama_mitra: String(r.nama_mitra),
      status: String(r.status ?? "ACTIVE"),
      total_jenis_barang: Number(r.total_jenis_barang ?? 0),
      total_unit_stok: Number(r.total_unit_stok ?? 0),
      total_stok_habis: Number(r.total_stok_habis ?? 0),
      total_stok_menipis: Number(r.total_stok_menipis ?? 0),
      last_updated_at: toIsoStringSafe(r.last_updated_at),
    }));

    const selectedMitra = selectedIdMitra
      ? mitraSummary.find((m) => m.id === selectedIdMitra) ?? null
      : null;

    if (selectedIdMitra && !selectedMitra) {
      return NextResponse.json(
        { success: false, message: "Mitra tidak ditemukan." },
        { status: 404 }
      );
    }

    // 2. Detail barang (hanya tabel stok_mitra + mitra)
    const whereClauses: string[] = [];
    const params: (string | number)[] = [];

    if (selectedIdMitra) {
      whereClauses.push("sm.id_mitra = ?");
      params.push(selectedIdMitra);
    }

    if (search) {
      const likeTerm = `%${escapeLikePattern(search)}%`;
      whereClauses.push(
        `(sm.nama_barang LIKE ? ESCAPE '!'
          OR m.nama_mitra LIKE ? ESCAPE '!'
          OR m.kode_mitra LIKE ? ESCAPE '!'
          OR COALESCE(sm.updated_by, '') LIKE ? ESCAPE '!')`
      );
      params.push(likeTerm, likeTerm, likeTerm, likeTerm);
    }

    if (kondisi === "HABIS") {
      whereClauses.push("sm.jumlah_stok = 0");
    } else if (kondisi === "MENIPIS") {
      whereClauses.push("sm.jumlah_stok > 0 AND sm.jumlah_stok <= ?");
      params.push(LOW_STOCK_THRESHOLD);
    } else if (kondisi === "TERSEDIA") {
      whereClauses.push("sm.jumlah_stok > ?");
      params.push(LOW_STOCK_THRESHOLD);
    }

    const whereSql =
      whereClauses.length > 0 ? `WHERE ${whereClauses.join(" AND ")}` : "";

    const [itemRows] = await pool.query<RowDataPacket[]>(
      `SELECT
          sm.id,
          sm.id_mitra,
          m.kode_mitra,
          m.nama_mitra,
          m.status AS status_mitra,
          sm.nama_barang,
          sm.jumlah_stok,
          sm.updated_by,
          sm.updated_at
       FROM stok_mitra sm
       INNER JOIN mitra m
         ON m.id = sm.id_mitra
       ${whereSql}
       ORDER BY m.nama_mitra ASC, sm.nama_barang ASC`,
      params
    );

    const data = itemRows.map((r) => ({
      id: Number(r.id),
      id_mitra: Number(r.id_mitra),
      kode_mitra: String(r.kode_mitra),
      nama_mitra: String(r.nama_mitra),
      status_mitra: String(r.status_mitra ?? "ACTIVE"),
      nama_barang: String(r.nama_barang),
      jumlah_stok: Number(r.jumlah_stok ?? 0),
      updated_by: r.updated_by ? String(r.updated_by) : null,
      updated_at: toIsoStringSafe(r.updated_at),
    }));

    // Summary cards mengikuti cakupan mitra yang dipilih (tidak ikut nol saat filter kondisi)
    const scopedSummary = selectedMitra ? [selectedMitra] : mitraSummary;
    const stats = {
      totalMitra: scopedSummary.length,
      totalMitraDenganStok: scopedSummary.filter((m) => m.total_jenis_barang > 0)
        .length,
      totalJenisBarang: scopedSummary.reduce(
        (sum, m) => sum + m.total_jenis_barang,
        0
      ),
      totalUnitStok: scopedSummary.reduce((sum, m) => sum + m.total_unit_stok, 0),
      totalStokMenipis: scopedSummary.reduce(
        (sum, m) => sum + m.total_stok_menipis,
        0
      ),
      totalStokHabis: scopedSummary.reduce(
        (sum, m) => sum + m.total_stok_habis,
        0
      ),
      lastUpdatedAt: scopedSummary.reduce<string | null>((latest, m) => {
        if (!m.last_updated_at) return latest;
        return !latest || m.last_updated_at > latest ? m.last_updated_at : latest;
      }, null),
    };

    return NextResponse.json({
      success: true,
      lowStockThreshold: LOW_STOCK_THRESHOLD,
      selectedMitra,
      stats,
      mitraSummary,
      filteredCount: data.length,
      data,
    });
  } catch (error) {
    console.error("Error GET /api/guest/stok-mitra:", error);
    return NextResponse.json(
      { success: false, message: "Gagal memuat data stok barang mitra." },
      { status: 500 }
    );
  }
}