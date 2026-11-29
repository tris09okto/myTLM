// app/api/get-non-fronting/route.ts
import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { pool } from "@/lib/db";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const mode = (searchParams.get("mode") || "").trim();
    const unitKerja = (searchParams.get("unit_kerja") || "").trim();
    const area = (searchParams.get("area") || "").trim();
    const status = (searchParams.get("status") || "").trim();
    const search = (searchParams.get("search") || "").trim();

    // 1. Ambil daftar unit kerja unik dari tabel data_non_fronting
    // Ubah bagian query unitRows pada app/api/get-non-fronting/route.ts
    const [unitRows] = await pool.query<RowDataPacket[]>(
    `SELECT 
        TRIM(unit_kerja) AS unit_kerja,
        CAST(SUM(CASE WHEN status = 'AKTIF' THEN 1 ELSE 0 END) AS UNSIGNED) AS total
    FROM data_non_fronting
    WHERE TRIM(COALESCE(unit_kerja, '')) <> ''
    GROUP BY TRIM(unit_kerja)
    ORDER BY unit_kerja ASC`
    );

    if (mode === "units") {
      return NextResponse.json({
        success: true,
        units: unitRows,
      });
    }

    // 2. Bangun filter dinamis untuk data pegawai non-fronting
    const conditions: string[] = [];
    const params: any[] = [];

    if (unitKerja && unitKerja.toUpperCase() !== "ALL") {
      conditions.push("TRIM(unit_kerja) = ?");
      params.push(unitKerja);
    }

    if (area) {
      conditions.push("TRIM(area_penempatan) = ?");
      params.push(area);
    }

    if (status && status.toUpperCase() !== "ALL") {
      conditions.push("status = ?");
      params.push(status.toUpperCase());
    }

    if (search) {
      conditions.push("(nama LIKE ? OR nik LIKE ?)");
      params.push(`%${search}%`, `%${search}%`);
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT 
        id,
        id_mitra,
        nama,
        nik,
        TRIM(unit_kerja) AS unit_kerja,
        jenis_kelamin,
        area_penempatan,
        alamat_area_penempatan,
        status_pernikahan,
        golongan_darah,
        masa_kerja,
        DATE_FORMAT(tanggal_mulai_kerja, '%Y-%m-%d') AS tanggal_mulai_kerja,
        masa_kontrak,
        jabatan,
        domisili,
        email,
        tempat_lahir,
        DATE_FORMAT(tanggal_lahir, '%Y-%m-%d') AS tanggal_lahir,
        no_whatsapp,
        pas_foto,
        surat_tugas,
        username,
        supervisor,
        tag_lokasi,
        DATE_FORMAT(last_login_at, '%Y-%m-%d %H:%i:%s') AS last_login_at,
        status,
        DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at
      FROM data_non_fronting
      ${whereClause}
      ORDER BY unit_kerja ASC, nama ASC`,
      params
    );

    return NextResponse.json({
      success: true,
      units: unitRows,
      data: rows,
    });
  } catch (error) {
    console.error("Error GET /api/get-non-fronting:", error);
    return NextResponse.json(
      { success: false, message: "Gagal mengambil data pegawai non-fronting." },
      { status: 500 }
    );
  }
}