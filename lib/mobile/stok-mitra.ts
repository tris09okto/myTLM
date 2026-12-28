import type { RowDataPacket } from 'mysql2';

import { pool } from '@/lib/db';

export const LOW_STOCK_THRESHOLD = 10;

export enum StockCondition {
  All = 'ALL',
  Available = 'TERSEDIA',
  Low = 'MENIPIS',
  Empty = 'HABIS',
}

export interface MitraStockItem {
  id: number;
  id_mitra: number;
  kode_mitra?: string;
  nama_mitra?: string;
  nama_barang: string;
  jumlah_stok: number;
  updated_by: string | null;
  updated_at: string | null;
}

export interface MitraStockStats {
  totalJenisBarang: number;
  totalUnitStok: number;
  totalStokHabis: number;
  lastUpdatedAt: string | null;
}

export interface MitraSummaryItem {
  id: number;
  kode_mitra: string;
  nama_mitra: string;
  status: string;
  total_jenis_barang: number;
  total_unit_stok: number;
  total_stok_habis: number;
  total_stok_menipis: number;
  last_updated_at: string | null;
}

export interface GuestStockItem {
  id: number;
  id_mitra: number;
  kode_mitra: string;
  nama_mitra: string;
  status_mitra: string;
  nama_barang: string;
  jumlah_stok: number;
  updated_by: string | null;
  updated_at: string | null;
}

export interface GuestStockStats {
  totalMitra: number;
  totalMitraDenganStok: number;
  totalJenisBarang: number;
  totalUnitStok: number;
  totalStokMenipis: number;
  totalStokHabis: number;
  lastUpdatedAt: string | null;
}

export type MitraStockLookupResult =
  | { kind: 'not_found' }
  | { kind: 'inactive' }
  | {
      kind: 'ok';
      mitra: {
        id: number;
        kode_mitra: string;
        nama_mitra: string;
        alamat_mitra: string;
      };
      stats: MitraStockStats;
      data: MitraStockItem[];
    };

export type GuestStockLookupResult =
  | { kind: 'not_found' }
  | {
      kind: 'ok';
      lowStockThreshold: number;
      selectedMitra: MitraSummaryItem | null;
      stats: GuestStockStats;
      mitraSummary: MitraSummaryItem[];
      filteredCount: number;
      data: GuestStockItem[];
    };

const VALID_CONDITIONS = new Set<string>(Object.values(StockCondition));

export function toIsoStringSafe(value: unknown): string | null {
  if (!value) return null;

  const dateObj = value instanceof Date ? value : new Date(String(value));

  if (Number.isNaN(dateObj.getTime())) return null;

  return dateObj.toISOString();
}

export function escapeLikePattern(value: string): string {
  return value.replace(/([!%_])/g, '!$1');
}

export function normalizeStockItemName(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ');
}

export function parseStockCondition(raw: string | null): StockCondition | null {
  const normalized = (raw ?? StockCondition.All).trim().toUpperCase();

  if (!VALID_CONDITIONS.has(normalized)) return null;

  switch (normalized) {
    case StockCondition.All:
      return StockCondition.All;
    case StockCondition.Available:
      return StockCondition.Available;
    case StockCondition.Low:
      return StockCondition.Low;
    case StockCondition.Empty:
      return StockCondition.Empty;
    default:
      return null;
  }
}

export function buildMitraStockStats(items: readonly MitraStockItem[]): MitraStockStats {
  const totalJenisBarang = items.length;
  const totalUnitStok = items.reduce((sum, item) => sum + item.jumlah_stok, 0);
  const totalStokHabis = items.filter((item) => item.jumlah_stok === 0).length;
  const lastUpdatedAt = items.reduce<string | null>((latest, item) => {
    if (!item.updated_at) return latest;

    if (!latest || item.updated_at > latest) return item.updated_at;

    return latest;
  }, null);

  return {
    totalJenisBarang,
    totalUnitStok,
    totalStokHabis,
    lastUpdatedAt,
  };
}

export async function getMitraStockById(mitraId: number): Promise<{
  stokList: MitraStockItem[];
  stokStats: MitraStockStats;
}> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
        sm.id,
        sm.id_mitra,
        m.kode_mitra,
        m.nama_mitra,
        sm.nama_barang,
        sm.jumlah_stok,
        sm.updated_by,
        sm.updated_at
     FROM stok_mitra sm
     INNER JOIN mitra m
       ON m.id = sm.id_mitra
     WHERE sm.id_mitra = ?
     ORDER BY sm.nama_barang ASC`,
    [mitraId],
  );

  const stokList: MitraStockItem[] = rows.map((row) => ({
    id: Number(row.id),
    id_mitra: Number(row.id_mitra),
    kode_mitra: String(row.kode_mitra),
    nama_mitra: String(row.nama_mitra),
    nama_barang: String(row.nama_barang),
    jumlah_stok: Number(row.jumlah_stok),
    updated_by: row.updated_by ? String(row.updated_by) : null,
    updated_at: toIsoStringSafe(row.updated_at),
  }));

  return {
    stokList,
    stokStats: buildMitraStockStats(stokList),
  };
}

export async function getMitraStockByUsername(username: string): Promise<MitraStockLookupResult> {
  const [mitraRows] = await pool.query<RowDataPacket[]>(
    `SELECT id, kode_mitra, nama_mitra, alamat_mitra, status
     FROM mitra
     WHERE LOWER(TRIM(username)) = LOWER(TRIM(?))
     LIMIT 1`,
    [username],
  );

  const mitra = mitraRows[0];

  if (!mitra) return { kind: 'not_found' };

  const isActive = String(mitra.status ?? '').trim().toUpperCase() === 'ACTIVE';

  if (!isActive) return { kind: 'inactive' };

  const mitraId = Number(mitra.id);
  const { stokList, stokStats } = await getMitraStockById(mitraId);

  return {
    kind: 'ok',
    mitra: {
      id: mitraId,
      kode_mitra: String(mitra.kode_mitra),
      nama_mitra: String(mitra.nama_mitra),
      alamat_mitra: String(mitra.alamat_mitra),
    },
    stats: stokStats,
    data: stokList,
  };
}

export async function getGuestStockOverview({
  idMitra,
  search,
  kondisi,
}: {
  idMitra: number | null;
  search: string;
  kondisi: StockCondition;
}): Promise<GuestStockLookupResult> {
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
    [LOW_STOCK_THRESHOLD],
  );

  const mitraSummary: MitraSummaryItem[] = summaryRows.map((row) => ({
    id: Number(row.id),
    kode_mitra: String(row.kode_mitra),
    nama_mitra: String(row.nama_mitra),
    status: String(row.status ?? 'ACTIVE'),
    total_jenis_barang: Number(row.total_jenis_barang ?? 0),
    total_unit_stok: Number(row.total_unit_stok ?? 0),
    total_stok_habis: Number(row.total_stok_habis ?? 0),
    total_stok_menipis: Number(row.total_stok_menipis ?? 0),
    last_updated_at: toIsoStringSafe(row.last_updated_at),
  }));

  const selectedMitra =
    idMitra === null ? null : (mitraSummary.find((item) => item.id === idMitra) ?? null);

  if (idMitra !== null && !selectedMitra) {
    return { kind: 'not_found' };
  }

  const whereClauses: string[] = [];
  const params: (string | number)[] = [];

  if (idMitra !== null) {
    whereClauses.push('sm.id_mitra = ?');
    params.push(idMitra);
  }

  const trimmedSearch = search.trim();

  if (trimmedSearch) {
    const likeTerm = `%${escapeLikePattern(trimmedSearch)}%`;

    whereClauses.push(
      `(sm.nama_barang LIKE ? ESCAPE '!'
        OR m.nama_mitra LIKE ? ESCAPE '!'
        OR m.kode_mitra LIKE ? ESCAPE '!'
        OR COALESCE(sm.updated_by, '') LIKE ? ESCAPE '!')`,
    );
    params.push(likeTerm, likeTerm, likeTerm, likeTerm);
  }

  if (kondisi === StockCondition.Empty) {
    whereClauses.push('sm.jumlah_stok = 0');
  } else if (kondisi === StockCondition.Low) {
    whereClauses.push('sm.jumlah_stok > 0 AND sm.jumlah_stok <= ?');
    params.push(LOW_STOCK_THRESHOLD);
  } else if (kondisi === StockCondition.Available) {
    whereClauses.push('sm.jumlah_stok > ?');
    params.push(LOW_STOCK_THRESHOLD);
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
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
    params,
  );

  const data: GuestStockItem[] = itemRows.map((row) => ({
    id: Number(row.id),
    id_mitra: Number(row.id_mitra),
    kode_mitra: String(row.kode_mitra),
    nama_mitra: String(row.nama_mitra),
    status_mitra: String(row.status_mitra ?? 'ACTIVE'),
    nama_barang: String(row.nama_barang),
    jumlah_stok: Number(row.jumlah_stok ?? 0),
    updated_by: row.updated_by ? String(row.updated_by) : null,
    updated_at: toIsoStringSafe(row.updated_at),
  }));

  const scopedSummary = selectedMitra ? [selectedMitra] : mitraSummary;
  const stats: GuestStockStats = {
    totalMitra: scopedSummary.length,
    totalMitraDenganStok: scopedSummary.filter((item) => item.total_jenis_barang > 0).length,
    totalJenisBarang: scopedSummary.reduce((sum, item) => sum + item.total_jenis_barang, 0),
    totalUnitStok: scopedSummary.reduce((sum, item) => sum + item.total_unit_stok, 0),
    totalStokMenipis: scopedSummary.reduce((sum, item) => sum + item.total_stok_menipis, 0),
    totalStokHabis: scopedSummary.reduce((sum, item) => sum + item.total_stok_habis, 0),
    lastUpdatedAt: scopedSummary.reduce<string | null>((latest, item) => {
      if (!item.last_updated_at) return latest;

      return !latest || item.last_updated_at > latest ? item.last_updated_at : latest;
    }, null),
  };

  return {
    kind: 'ok',
    lowStockThreshold: LOW_STOCK_THRESHOLD,
    selectedMitra,
    stats,
    mitraSummary,
    filteredCount: data.length,
    data,
  };
}
