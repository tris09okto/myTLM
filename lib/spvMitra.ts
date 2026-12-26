// src/lib/spvMitra.ts
import type { RowDataPacket } from "mysql2";
import type { Session } from "next-auth";
import {pool} from "@/lib/db"; // sesuaikan path koneksi mysql2/promise

export interface AuthorizedMitra {
  id_mitra: number;
  kode_mitra: string;
  nama_mitra: string;
  alamat_mitra: string;
  status_mitra: "ACTIVE" | "INACTIVE";
}

export interface AuthorizedMitraOptions {
  /** Default true: hanya izinkan mitra berstatus ACTIVE di tabel `mitra` */
  onlyActiveMitra?: boolean;
  /** Filter spesifik satu id_mitra (untuk otorisasi GET/POST/PUT/DELETE) */
  targetMitraId?: number;
}

export const INT32_MAX = 2_147_483_647;

export function extractSessionIdentifiers(session: Session | null): {
  identifiers: string[];
  actor: string;
} {
  const user = session?.user as
    | { name?: string | null; username?: string | null }
    | undefined;
  const username = user?.username?.trim() || "";
  const name = user?.name?.trim() || "";

  const identifiers = Array.from(new Set([username, name].filter(Boolean)));
  const actor = username || name;

  return { identifiers, actor };
}

function buildSupervisorKeys(values: (string | null | undefined)[]): string[] {
  const keys = new Set<string>();
  for (const val of values) {
    if (!val) continue;
    const base = val.trim().toLowerCase().replace(/\s+/g, " ");
    if (!base) continue;
    keys.add(base);
    keys.add(base.replace(/_/g, " "));
    keys.add(base.replace(/ /g, "_"));
  }
  return Array.from(keys);
}

/**
 * Mengambil daftar mitra unik yang di-assign ke bawahan AKTIF milik SPV terkait.
 * Menormalisasi kolom `supervisor` di `data_non_fronting` (username vs nama, spasi vs underscore).
 */
export async function getAuthorizedMitrasBySpv(
  identifiers: (string | null | undefined)[],
  searchQuery = "",
  options: AuthorizedMitraOptions = {}
): Promise<AuthorizedMitra[]> {
  const { onlyActiveMitra = true, targetMitraId } = options;

  const initialKeys = buildSupervisorKeys(identifiers);
  if (initialKeys.length === 0) return [];

  // 1. Cek profil SPV di data_non_fronting (hanya role SUPERVISOR agar tidak tertukar dengan pegawai bernama sama)
  const spvPlaceholders = initialKeys.map(() => "?").join(", ");
  const [spvRows] = await pool.query<RowDataPacket[]>(
    `SELECT username, nama, status
     FROM data_non_fronting
     WHERE UPPER(TRIM(COALESCE(jabatan, ''))) IN ('SUPERVISOR', 'SPV')
       AND (
         LOWER(TRIM(COALESCE(username, ''))) IN (${spvPlaceholders})
         OR LOWER(TRIM(COALESCE(nama, ''))) IN (${spvPlaceholders})
       )
     LIMIT 5`,
    [...initialKeys, ...initialKeys]
  );

  // Jika akun SPV tercatat di data_non_fronting dan seluruh record-nya NON-AKTIF, tolak akses
  if (spvRows.length > 0) {
    const activeSpvRows = spvRows.filter(
      (r) => String(r.status || "").toUpperCase() === "AKTIF"
    );
    if (activeSpvRows.length === 0) return [];

    // Perluas kunci dengan kombinasi username & nama dari record SPV yang aktif
    const expandedKeys = buildSupervisorKeys([
      ...identifiers,
      ...activeSpvRows.flatMap((r) => [r.username, r.nama]),
    ]);
    return queryMitrasBySupervisorKeys(
      expandedKeys,
      searchQuery,
      onlyActiveMitra,
      targetMitraId
    );
  }

  // Fallback jika data master SPV disimpan di tabel terpisah (bukan di data_non_fronting)
  return queryMitrasBySupervisorKeys(
    initialKeys,
    searchQuery,
    onlyActiveMitra,
    targetMitraId
  );
}

async function queryMitrasBySupervisorKeys(
  supervisorKeys: string[],
  searchQuery: string,
  onlyActiveMitra: boolean,
  targetMitraId?: number
): Promise<AuthorizedMitra[]> {
  if (supervisorKeys.length === 0) return [];

  const keyPlaceholders = supervisorKeys.map(() => "?").join(", ");
  const params: (string | number)[] = [...supervisorKeys];
  const conditions: string[] = [
    "dnf.id_mitra IS NOT NULL",
    "dnf.status = 'AKTIF'",
    "UPPER(TRIM(COALESCE(dnf.jabatan, ''))) NOT IN ('SUPERVISOR', 'SPV')",
    `LOWER(TRIM(COALESCE(dnf.supervisor, ''))) IN (${keyPlaceholders})`,
  ];

  if (onlyActiveMitra) {
    conditions.push("m.status = 'ACTIVE'");
  }

  if (targetMitraId !== undefined) {
    conditions.push("m.id = ?");
    params.push(targetMitraId);
  }

  const trimmedSearch = searchQuery.trim();
  if (trimmedSearch) {
    conditions.push("(m.nama_mitra LIKE ? OR m.kode_mitra LIKE ?)");
    const like = `%${trimmedSearch}%`;
    params.push(like, like);
  }

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT DISTINCT
        m.id AS id_mitra,
        m.kode_mitra,
        m.nama_mitra,
        m.alamat_mitra,
        m.status AS status_mitra
     FROM data_non_fronting dnf
     INNER JOIN mitra m
       ON m.id = dnf.id_mitra
     WHERE ${conditions.join("\n       AND ")}
     ORDER BY m.nama_mitra ASC, m.kode_mitra ASC`,
    params
  );

  return rows.map((row) => ({
    id_mitra: Number(row.id_mitra),
    kode_mitra: String(row.kode_mitra),
    nama_mitra: String(row.nama_mitra),
    alamat_mitra: String(row.alamat_mitra),
    status_mitra: row.status_mitra as "ACTIVE" | "INACTIVE",
  }));
}

export async function getAuthorizedMitraById(
  identifiers: (string | null | undefined)[],
  idMitra: number,
  options: Omit<AuthorizedMitraOptions, "targetMitraId"> = {}
): Promise<AuthorizedMitra | null> {
  const rows = await getAuthorizedMitrasBySpv(identifiers, "", {
    ...options,
    targetMitraId: idMitra,
  });
  return rows[0] ?? null;
}

export function parsePositiveInt(raw: unknown): number | null {
  if (raw === null || raw === undefined || typeof raw === "boolean") return null;
  const str = String(raw).trim();
  if (!str) return null;
  const num = Number(str);
  if (!Number.isInteger(num) || num <= 0 || num > INT32_MAX) return null;
  return num;
}

export function parseNonNegativeInt(raw: unknown): number | null {
  if (raw === null || raw === undefined || typeof raw === "boolean") return null;
  const str = String(raw).trim();
  if (!str) return null;
  const num = Number(str);
  if (!Number.isInteger(num) || num < 0 || num > INT32_MAX) return null;
  return num;
}