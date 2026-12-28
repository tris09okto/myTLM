import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import type { RowDataPacket } from "mysql2";
import { authOptions } from "@/lib/auth"; // sesuaikan path (atau "@/app/api/auth/[...nextauth]/route")
import {pool} from "@/lib/db"; // sesuaikan path koneksi mysql2/promise

export const dynamic = "force-dynamic";

const FILTER_COLUMN_MAP: Record<string, string> = {
  nama: "mp.nama",
  area: "mp.area",
  kanwil: "mp.kanwil",
  penempatan: "mp.penempatan",
};

function escapeLikePattern(value: string): string {
  // Aman walau mode NO_BACKSLASH_ESCAPES aktif di MariaDB/MySQL
  return value.replace(/([!%_])/g, "!$1");
}

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const user = session?.user as
      | { name?: string | null; username?: string | null; role?: string | null }
      | undefined;

    if (!user) {
      return NextResponse.json(
        {
          success: false,
          error: "Unauthorized. Silakan login kembali.",
          message: "Unauthorized. Silakan login kembali.",
        },
        { status: 401 }
      );
    }

    const role = String(user.role ?? "").trim().toLowerCase();
    // Sesuaikan jika admin/super_admin juga boleh mengakses halaman /guest
    if (role !== "guest") {
      return NextResponse.json(
        {
          success: false,
          error: "Akses khusus akun Guest.",
          message: "Akses khusus akun Guest.",
        },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const filterBy = (searchParams.get("filterBy") ?? "nama")
      .trim()
      .toLowerCase();
    const keyword = (searchParams.get("keyword") ?? "").trim();

    // Base scope: semua pegawai fronting di master_pegawai
    // (parameter ?username=... dari URL sengaja tidak dipakai untuk memfilter)
    const baseWhere =
      "LOWER(TRIM(COALESCE(mp.jenis_pegawai, ''))) = 'fronting'";

    const whereClauses: string[] = [baseWhere];
    const params: string[] = [];

    if (keyword) {
      const targetCol = FILTER_COLUMN_MAP[filterBy] ?? "mp.nama";
      whereClauses.push(`COALESCE(${targetCol}, '') LIKE ? ESCAPE '!'`);
      params.push(`%${escapeLikePattern(keyword)}%`);
    }

    const whereSql = `WHERE ${whereClauses.join(" AND ")}`;

    // 1. Statistik kartu ringkasan (mengikuti seluruh pegawai fronting)
    const [statsRows] = await pool.query<RowDataPacket[]>(
      `SELECT
          COUNT(*) AS total_fronting,
          COUNT(DISTINCT NULLIF(TRIM(mp.kanwil), '')) AS total_kanwil,
          COUNT(DISTINCT NULLIF(TRIM(mp.area), '')) AS total_area,
          COUNT(DISTINCT NULLIF(TRIM(mp.penempatan), '')) AS total_penempatan
       FROM master_pegawai mp
       WHERE ${baseWhere}`
    );

    // 2. Daftar pegawai fronting untuk tabel dashboardData.team
    // Catatan: master_pegawai belum punya kolom omset, jadi default 0
    // (ganti 0 dengan COALESCE(SUM(o.nominal), 0) bila sudah LEFT JOIN tabel omset)
    const [teamRows] = await pool.query<RowDataPacket[]>(
      `SELECT
          mp.id,
          mp.nik,
          mp.nama,
          mp.kanwil,
          mp.area,
          mp.penempatan,
          mp.leader,
          mp.jenis_pegawai,
          0 AS omset
       FROM master_pegawai mp
       ${whereSql}
       ORDER BY mp.kanwil ASC, mp.area ASC, mp.penempatan ASC, mp.nama ASC`,
      params
    );

    const s = statsRows[0] ?? {};
    const guestDisplayName =
      String(user.name ?? "").trim() ||
      String(user.username ?? "").trim() ||
      "Guest";

    return NextResponse.json({
      success: true,
      guest: {
        nama_guest: guestDisplayName,
      },
      totalFronting: Number(s.total_fronting ?? 0),
      totalKanwil: Number(s.total_kanwil ?? 0),
      totalArea: Number(s.total_area ?? 0),
      totalPenempatan: Number(s.total_penempatan ?? 0),
      team: teamRows.map((r) => ({
        id: Number(r.id),
        nik: String(r.nik ?? ""),
        nama: String(r.nama ?? ""),
        kanwil: String(r.kanwil ?? ""),
        area: String(r.area ?? ""),
        penempatan: String(r.penempatan ?? ""),
        leader: String(r.leader ?? ""),
        jenis_pegawai: String(r.jenis_pegawai ?? "fronting"),
        omset: Number(r.omset ?? 0),
      })),
    });
  } catch (error) {
    console.error("Error GET /api/guest/dashboard:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Gagal memuat data fronting dari server.",
        message: "Gagal memuat data fronting dari server.",
      },
      { status: 500 }
    );
  }
}