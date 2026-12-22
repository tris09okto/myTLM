import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import type { RowDataPacket } from "mysql2";
import { authOptions } from "@/lib/auth"; // atau "@/app/api/auth/[...nextauth]/route"
import {pool} from "@/lib/db"; // sesuaikan path koneksi mysql2/promise

export const dynamic = "force-dynamic";

interface MitraSessionUser {
  id?: number | string | null;
  id_mitra?: number | string | null;
  kode_mitra?: string | null;
  email?: string | null;
  username?: string | null;
  name?: string | null;
  role?: string | null;
}

interface DirectMitraCandidates {
  idMitra: number | null;
  kodeMitra: string;
  email: string;
  textIdentifiers: string[];
}

const USERS_COL_CACHE_TTL_MS = 60_000;
let cachedUsersCols: { cols: Set<string>; expiresAt: number } | null = null;

function parsePositiveInt(raw: unknown): number | null {
  if (raw === null || raw === undefined || typeof raw === "boolean") return null;
  const str = String(raw).trim();
  if (!str) return null;
  const num = Number(str);
  if (!Number.isInteger(num) || num <= 0 || num > 2_147_483_647) return null;
  return num;
}

function uniqueNonEmpty(values: (string | null | undefined)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    const trimmed = String(v || "").trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(trimmed);
    }
  }
  return out;
}

function normalizeMitraName(value: string): string {
  return value.trim().toLowerCase().replace(/_/g, " ").replace(/\s+/g, " ");
}

async function getUsersTableColumns(): Promise<Set<string>> {
  const now = Date.now();
  if (cachedUsersCols && cachedUsersCols.expiresAt > now) {
    return cachedUsersCols.cols;
  }

  try {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT COLUMN_NAME
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'users'`
    );
    const cols = new Set(
      rows.map((r) => String(r.COLUMN_NAME || "").toLowerCase()).filter(Boolean)
    );
    if (cols.size > 0) {
      cachedUsersCols = { cols, expiresAt: now + USERS_COL_CACHE_TTL_MS };
    }
    return cols;
  } catch (err) {
    console.warn("[stok-mitra] Gagal membaca skema tabel users:", err);
    return new Set();
  }
}

async function findMitraDirect(
  candidates: DirectMitraCandidates
): Promise<RowDataPacket | null> {
  // 1. Berdasarkan id_mitra -> mitra.id
  if (candidates.idMitra) {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT id, kode_mitra, nama_mitra, alamat_mitra, status
       FROM mitra
       WHERE id = ?
       LIMIT 1`,
      [candidates.idMitra]
    );
    if (rows.length > 0) return rows[0];
  }

  // 2. Berdasarkan kode_mitra
  if (candidates.kodeMitra) {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT id, kode_mitra, nama_mitra, alamat_mitra, status
       FROM mitra
       WHERE LOWER(TRIM(kode_mitra)) = LOWER(TRIM(?))
       LIMIT 1`,
      [candidates.kodeMitra]
    );
    if (rows.length > 0) return rows[0];
  }

  // 3. Berdasarkan email
  if (candidates.email) {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT id, kode_mitra, nama_mitra, alamat_mitra, status
       FROM mitra
       WHERE LOWER(TRIM(email)) = LOWER(TRIM(?))
       LIMIT 1`,
      [candidates.email]
    );
    if (rows.length > 0) return rows[0];
  }

  // 4. Berdasarkan username / name (exact match ter-normalisasi: spasi vs underscore)
  for (const term of candidates.textIdentifiers) {
    const lower = term.trim().toLowerCase();
    const normalizedName = normalizeMitraName(term);

    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT id, kode_mitra, nama_mitra, alamat_mitra, status
       FROM mitra
       WHERE LOWER(TRIM(kode_mitra)) = ?
          OR LOWER(TRIM(email)) = ?
          OR LOWER(TRIM(REPLACE(nama_mitra, '_', ' '))) = ?
       LIMIT 1`,
      [lower, lower, normalizedName]
    );
    if (rows.length > 0) return rows[0];
  }

  return null;
}

async function findMitraViaUsersTable(
  user: MitraSessionUser,
  colSet: Set<string>
): Promise<RowDataPacket | null> {
  if (colSet.size === 0) return null;

  const allowedSelectCols = [
    "id_mitra",
    "kode_mitra",
    "email",
    "username",
    "nama",
    "name",
    "role",
  ].filter((c) => colSet.has(c));

  const linkCols = allowedSelectCols.filter((c) =>
    ["id_mitra", "kode_mitra", "email", "nama", "name"].includes(c)
  );
  if (linkCols.length === 0) return null;

  const whereParts: string[] = [];
  const params: string[] = [];

  const usernameTerms = uniqueNonEmpty([user.username, user.name]);
  const emailTerms = uniqueNonEmpty([
    user.email,
    user.username && user.username.includes("@") ? user.username : "",
  ]);

  if (colSet.has("username")) {
    for (const u of usernameTerms) {
      whereParts.push("LOWER(TRIM(username)) = LOWER(TRIM(?))");
      params.push(u);
    }
  }

  if (colSet.has("email")) {
    for (const e of emailTerms) {
      whereParts.push("LOWER(TRIM(email)) = LOWER(TRIM(?))");
      params.push(e);
    }
  }

  if (whereParts.length === 0) return null;

  // Batasi ke role mitra jika kolom role tersedia agar tidak tertukar akun lain
  const roleGuard = colSet.has("role")
    ? "AND LOWER(TRIM(COALESCE(role, ''))) = 'mitra'"
    : "";

  const [userRows] = await pool.query<RowDataPacket[]>(
    `SELECT ${allowedSelectCols.join(", ")}
     FROM users
     WHERE (${whereParts.join(" OR ")})
       ${roleGuard}
     LIMIT 1`,
    params
  );

  if (userRows.length === 0) return null;

  const row = userRows[0];
  return findMitraDirect({
    idMitra: parsePositiveInt(row.id_mitra),
    kodeMitra: String(row.kode_mitra || "").trim(),
    email: String(row.email || "").trim(),
    textIdentifiers: uniqueNonEmpty([row.username, row.nama, row.name]),
  });
}

async function resolveMitraFromSession(user: MitraSessionUser) {
  // Tahap 1: Cari langsung di tabel mitra dari field session
  const directMatch = await findMitraDirect({
    idMitra: parsePositiveInt(user.id_mitra),
    kodeMitra: String(user.kode_mitra || "").trim(),
    email: String(user.email || "").trim(),
    textIdentifiers: uniqueNonEmpty([user.username, user.name]),
  });
  if (directMatch) return directMatch;

  // Tahap 2: Fallback via tabel users -> tabel mitra (menyamai pola /api/mitra/dashboard)
  const usersCols = await getUsersTableColumns();
  const viaUsers = await findMitraViaUsersTable(user, usersCols);
  if (viaUsers) return viaUsers;

  // Log diagnostik (tanpa password/token) bila kedua tahap tidak menemukan baris
  console.warn("[stok-mitra] Mitra tidak ditemukan untuk session:", {
    hasIdMitra: user.id_mitra !== undefined && user.id_mitra !== null,
    kode_mitra: user.kode_mitra ?? null,
    email: user.email ?? null,
    username: user.username ?? null,
    name: user.name ?? null,
    role: user.role ?? null,
    usersColumns: Array.from(usersCols),
  });

  return null;
}

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    const user = session?.user as MitraSessionUser | undefined;

    if (!user) {
      return NextResponse.json(
        { success: false, message: "Unauthorized. Silakan login kembali." },
        { status: 401 }
      );
    }

    if (user.role && String(user.role).trim().toLowerCase() !== "mitra") {
      return NextResponse.json(
        { success: false, message: "Akses khusus akun Mitra." },
        { status: 403 }
      );
    }

    const mitra = await resolveMitraFromSession(user);
    if (!mitra) {
      return NextResponse.json(
        { success: false, message: "Data mitra tidak ditemukan untuk akun ini." },
        { status: 404 }
      );
    }

    if (String(mitra.status || "").toUpperCase() !== "ACTIVE") {
      return NextResponse.json(
        { success: false, message: "Status akun mitra tidak aktif." },
        { status: 403 }
      );
    }

    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT
          sm.id,
          sm.id_mitra,
          sm.nama_barang,
          sm.jumlah_stok,
          sm.updated_by,
          sm.updated_at
       FROM stok_mitra sm
       WHERE sm.id_mitra = ?
       ORDER BY sm.nama_barang ASC`,
      [Number(mitra.id)]
    );

    const data = rows.map((r) => ({
      id: Number(r.id),
      id_mitra: Number(r.id_mitra),
      nama_barang: String(r.nama_barang),
      jumlah_stok: Number(r.jumlah_stok),
      updated_by: r.updated_by ? String(r.updated_by) : null,
      updated_at: r.updated_at ?? null,
    }));

    const totalJenisBarang = data.length;
    const totalUnitStok = data.reduce((sum, item) => sum + item.jumlah_stok, 0);
    const totalStokHabis = data.filter((item) => item.jumlah_stok === 0).length;
    const lastUpdatedAt = data.reduce<string | null>((latest, item) => {
      if (!item.updated_at) return latest;
      const iso = new Date(item.updated_at).toISOString();
      if (!latest || iso > latest) return iso;
      return latest;
    }, null);

    return NextResponse.json({
      success: true,
      mitra: {
        id: Number(mitra.id),
        kode_mitra: String(mitra.kode_mitra),
        nama_mitra: String(mitra.nama_mitra),
        alamat_mitra: String(mitra.alamat_mitra),
      },
      stats: {
        totalJenisBarang,
        totalUnitStok,
        totalStokHabis,
        lastUpdatedAt,
      },
      data,
    });
  } catch (error) {
    console.error("Error GET /api/mitra/stok-mitra:", error);
    return NextResponse.json(
      { success: false, message: "Gagal memuat data stok barang mitra." },
      { status: 500 }
    );
  }
}