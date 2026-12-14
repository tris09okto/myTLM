import type { RowDataPacket } from "mysql2";
import * as XLSX from "xlsx";

import { pool } from "@/lib/db";
import { resolveUploadUrl } from "@/lib/mobile/attachment-path";

export enum NonFrontingStatusFilter {
  All = "ALL",
  Active = "AKTIF",
  Inactive = "NON-AKTIF",
}

const DEFAULT_MITRA_LIST = ["PT. TRAYA LANGGENG MANDIRI", "PT PEGADAIAN"] as const;

interface UnitKerjaRow extends RowDataPacket {
  unit_kerja: string;
  total: number | string;
}

interface MitraNameRow extends RowDataPacket {
  nama_mitra: string;
}

interface NonFrontingQueryRow extends RowDataPacket {
  id: number;
  id_mitra: number | null;
  nama: string;
  nik: string;
  unit_kerja: string | null;
  jenis_kelamin: string | null;
  area_penempatan: string | null;
  alamat_area_penempatan: string | null;
  status_pernikahan: string | null;
  golongan_darah: string | null;
  masa_kerja: string | null;
  tanggal_mulai_kerja: string | null;
  masa_kontrak: string | null;
  jabatan: string | null;
  domisili: string | null;
  email: string | null;
  tempat_lahir: string | null;
  tanggal_lahir: string | null;
  no_whatsapp: string | null;
  pas_foto: string | null;
  surat_tugas: string | null;
  username: string | null;
  supervisor: string | null;
  tag_lokasi: string | null;
  last_login_at: string | null;
  status: string | null;
  created_at: string | null;
}

export interface AdminUnitKerjaItem {
  unit_kerja: string;
  total: number;
}

export interface AdminNonFrontingEmployee {
  id: number;
  id_mitra: number | null;
  nama: string;
  nik: string;
  unit_kerja: string;
  jenis_kelamin: string;
  area_penempatan: string;
  alamat_area_penempatan: string;
  status_pernikahan: string;
  golongan_darah: string | null;
  masa_kerja: string;
  tanggal_mulai_kerja: string | null;
  masa_kontrak: string | null;
  jabatan: string;
  domisili: string;
  email: string;
  tempat_lahir: string;
  tanggal_lahir: string | null;
  no_whatsapp: string;
  pas_foto: string | null;
  pas_foto_url: string | null;
  surat_tugas: string | null;
  surat_tugas_url: string | null;
  username: string;
  supervisor: string | null;
  tag_lokasi: string | null;
  last_login_at: string | null;
  status: string;
  created_at: string | null;
}

export interface AdminNonFrontingFilterInput {
  unitKerja?: string;
  area?: string;
  status?: NonFrontingStatusFilter;
  search?: string;
}

export interface AdminNonFrontingDirectory {
  units: AdminUnitKerjaItem[];
  data: AdminNonFrontingEmployee[];
}

export function parseNonFrontingStatusFilter(raw: string | null): NonFrontingStatusFilter | null {
  const normalized = (raw ?? "").trim().toUpperCase();

  if (!normalized || normalized === NonFrontingStatusFilter.All) {
    return NonFrontingStatusFilter.All;
  }

  if (normalized === NonFrontingStatusFilter.Active) {
    return NonFrontingStatusFilter.Active;
  }

  if (normalized === NonFrontingStatusFilter.Inactive) {
    return NonFrontingStatusFilter.Inactive;
  }

  return null;
}

export async function getAdminActiveUnitCounts(): Promise<AdminUnitKerjaItem[]> {
  const [rows] = await pool.query<UnitKerjaRow[]>(
    `SELECT
      TRIM(unit_kerja) AS unit_kerja,
      CAST(SUM(CASE WHEN status = 'AKTIF' THEN 1 ELSE 0 END) AS UNSIGNED) AS total
    FROM data_non_fronting
    WHERE TRIM(COALESCE(unit_kerja, '')) <> ''
    GROUP BY TRIM(unit_kerja)
    ORDER BY unit_kerja ASC`,
  );

  return rows.map((row) => ({
    unit_kerja: String(row.unit_kerja),
    total: Number(row.total) || 0,
  }));
}

export async function getAdminActiveMitraList(): Promise<string[]> {
  const [rows] = await pool.query<MitraNameRow[]>(
    `SELECT DISTINCT TRIM(nama_mitra) AS nama_mitra
     FROM mitra
     WHERE status = 'ACTIVE' AND TRIM(COALESCE(nama_mitra, '')) <> ''
     ORDER BY nama_mitra ASC`,
  );

  const dbMitra = rows.map((row) => String(row.nama_mitra));
  const merged = new Map<string, string>();

  for (const name of [...DEFAULT_MITRA_LIST, ...dbMitra]) {
    const trimmed = name.trim();

    if (!trimmed) {
      continue;
    }

    const dedupeKey = trimmed.toLowerCase().replace(/\./g, "");
    merged.set(dedupeKey, trimmed);
  }

  return Array.from(merged.values());
}

export async function getAdminNonFrontingDirectory(
  filters: AdminNonFrontingFilterInput = {},
): Promise<AdminNonFrontingDirectory> {
  const units = await getAdminActiveUnitCounts();
  const unitKerja = (filters.unitKerja ?? "").trim();
  const area = (filters.area ?? "").trim();
  const status = filters.status ?? NonFrontingStatusFilter.All;
  const search = (filters.search ?? "").trim();

  const conditions: string[] = [];
  const params: string[] = [];

  if (unitKerja && unitKerja.toUpperCase() !== NonFrontingStatusFilter.All) {
    conditions.push("TRIM(unit_kerja) = ?");
    params.push(unitKerja);
  }

  if (area) {
    conditions.push("TRIM(area_penempatan) = ?");
    params.push(area);
  }

  if (status !== NonFrontingStatusFilter.All) {
    conditions.push("status = ?");
    params.push(status);
  }

  if (search) {
    conditions.push("(nama LIKE ? OR nik LIKE ?)");
    params.push(`%${search}%`, `%${search}%`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const [rows] = await pool.query<NonFrontingQueryRow[]>(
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
    params,
  );

  const data: AdminNonFrontingEmployee[] = await Promise.all(
    rows.map(async (row) => ({
      id: Number(row.id),
      id_mitra: row.id_mitra === null ? null : Number(row.id_mitra),
      nama: String(row.nama ?? ""),
      nik: String(row.nik ?? ""),
      unit_kerja: String(row.unit_kerja ?? ""),
      jenis_kelamin: String(row.jenis_kelamin ?? ""),
      area_penempatan: String(row.area_penempatan ?? ""),
      alamat_area_penempatan: String(row.alamat_area_penempatan ?? ""),
      status_pernikahan: String(row.status_pernikahan ?? ""),
      golongan_darah: row.golongan_darah ? String(row.golongan_darah) : null,
      masa_kerja: String(row.masa_kerja ?? ""),
      tanggal_mulai_kerja: row.tanggal_mulai_kerja ? String(row.tanggal_mulai_kerja) : null,
      masa_kontrak: row.masa_kontrak ? String(row.masa_kontrak) : null,
      jabatan: String(row.jabatan ?? ""),
      domisili: String(row.domisili ?? ""),
      email: String(row.email ?? ""),
      tempat_lahir: String(row.tempat_lahir ?? ""),
      tanggal_lahir: row.tanggal_lahir ? String(row.tanggal_lahir) : null,
      no_whatsapp: String(row.no_whatsapp ?? ""),
      pas_foto: row.pas_foto ? String(row.pas_foto) : null,
      pas_foto_url: await resolveUploadUrl(row.pas_foto, "non-fronting/pas_foto"),
      surat_tugas: row.surat_tugas ? String(row.surat_tugas) : null,
      surat_tugas_url: await resolveUploadUrl(row.surat_tugas, "non-fronting/surat_tugas"),
      username: String(row.username ?? ""),
      supervisor: row.supervisor ? String(row.supervisor) : null,
      tag_lokasi: row.tag_lokasi ? String(row.tag_lokasi) : null,
      last_login_at: row.last_login_at ? String(row.last_login_at) : null,
      status: String(row.status ?? NonFrontingStatusFilter.Active),
      created_at: row.created_at ? String(row.created_at) : null,
    })),
  );

  return { units, data };
}

export function buildAdminNonFrontingWorkbook(employees: readonly AdminNonFrontingEmployee[]): Uint8Array {
  const formatted =
    employees.length > 0
      ? employees.map((employee, index) => ({
          No: index + 1,
          NIK: employee.nik,
          Nama: employee.nama,
          "Unit Kerja": employee.unit_kerja || "-",
          Jabatan: employee.jabatan || "-",
          "Area Penempatan": employee.area_penempatan || "-",
          "Alamat Penempatan": employee.alamat_area_penempatan || "-",
          Supervisor: employee.supervisor || "-",
          "Jenis Kelamin": employee.jenis_kelamin || "-",
          "No. WhatsApp": employee.no_whatsapp || "-",
          Email: employee.email || "-",
          Domisili: employee.domisili || "-",
          "Tanggal Mulai Kerja": employee.tanggal_mulai_kerja || "-",
          "Masa Kerja": employee.masa_kerja || "-",
          "Masa Kontrak": employee.masa_kontrak || "-",
          Status: employee.status,
        }))
      : [{ Info: "Tidak ada data pegawai non-fronting untuk filter yang dipilih." }];

  const worksheet = XLSX.utils.json_to_sheet(formatted);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Pegawai Non-Fronting");

  const raw: unknown = XLSX.write(workbook, { bookType: "xlsx", type: "buffer" });

  if (!(raw instanceof Uint8Array)) {
    throw new Error("Workbook serializer did not return binary bytes");
  }

  return new Uint8Array(raw);
}
