import type { RowDataPacket } from "mysql2";
import * as XLSX from "xlsx";

import { pool } from "@/lib/db";
import { resolveUploadUrl } from "@/lib/mobile/attachment-path";

export enum LeaveApprovalStatus {
  Pending = "PENDING",
  Approved = "DISETUJUI",
  Rejected = "DITOLAK",
}

interface AbsensiColumnMap {
  nikCol: string;
  dateCol: string;
  nameCol: string | null;
  unitCol: string | null;
  spvCol: string | null;
  inCol: string | null;
  outCol: string | null;
  typeCol: string | null;
  timeCol: string | null;
  statusCol: string | null;
  ketCol: string | null;
}

interface AbsenQueryRow extends RowDataPacket {
  nik: string;
  nama: string;
  unit_kerja: string;
  jabatan: string;
  area_penempatan: string;
  lokasi_penempatan: string;
  supervisor: string;
  tanggal: string;
  jam_masuk: string;
  jam_keluar: string;
  status_kehadiran: string;
  keterangan: string;
}

interface IzinQueryRow extends RowDataPacket {
  id: number;
  nik: string;
  nama: string;
  unit_kerja: string;
  jabatan: string;
  area_penempatan: string;
  lokasi_penempatan: string;
  supervisor: string;
  jenis_izin: string;
  tanggal_mulai: string;
  tanggal_selesai: string;
  total_hari_pengajuan: number;
  alasan: string;
  status: string;
  catatan_spv: string;
  approved_by: string;
  file_bukti: string;
  waktu_pengajuan: string;
}

interface ResolvedIzinRow {
  row: IzinQueryRow;
  fileBuktiUrl: string | null;
}

export interface AdminAttendanceDailyRow {
  tanggal: string;
  nik: string;
  nama: string;
  unit_kerja: string;
  jabatan: string;
  area_penempatan: string;
  lokasi_penempatan: string;
  supervisor: string;
  waktu_masuk: string;
  waktu_keluar: string;
  status: string;
  keterangan: string;
  disetujui_oleh: string;
  bukti_izin: string;
  bukti_izin_url: string | null;
}

export interface AdminAttendanceLeaveRow {
  id: number;
  no: number;
  nik: string;
  nama: string;
  unit_kerja: string;
  area_penempatan: string;
  lokasi_penempatan: string;
  supervisor: string;
  jenis_izin: string;
  tanggal_mulai: string;
  tanggal_selesai: string;
  hari_di_bulan_ini: number;
  total_hari_pengajuan: number;
  status: string;
  alasan: string;
  catatan_spv: string;
  disetujui_oleh: string;
  file_bukti: string;
  file_bukti_url: string | null;
  waktu_pengajuan: string;
}

export interface AdminAttendanceSummaryRow {
  nik: string;
  nama: string;
  unit_kerja: string;
  area_penempatan: string;
  lokasi_penempatan: string;
  supervisor: string;
  total_hadir: number;
  total_sakit: number;
  total_izin: number;
  total_cuti: number;
  total_tercatat: number;
}

export interface AdminAttendanceReport {
  attendance: AdminAttendanceDailyRow[];
  leaveRequests: AdminAttendanceLeaveRow[];
  summary: AdminAttendanceSummaryRow[];
}

interface DateRangeInMonthInput {
  startDate: string;
  endDate: string;
  monthFirstDate: string;
  monthLastDate: string;
}

let cachedAbsensiCols: AbsensiColumnMap | null = null;

async function getAbsensiColumnMap(): Promise<AbsensiColumnMap> {
  if (cachedAbsensiCols) {
    return cachedAbsensiCols;
  }

  const [cols] = await pool.query<RowDataPacket[]>("SHOW COLUMNS FROM absensi");
  const fieldMap = new Map<string, string>();

  for (const col of cols) {
    const rawName = String(col.Field);
    fieldMap.set(rawName.toLowerCase(), rawName);
  }

  const pick = (candidates: readonly string[]): string | null => {
    for (const candidate of candidates) {
      const found = fieldMap.get(candidate.toLowerCase());

      if (found) {
        return found;
      }
    }

    return null;
  };

  cachedAbsensiCols = {
    nikCol: pick(["nik", "nik_pegawai", "no_nik", "nip"]) || "nik",
    dateCol:
      pick([
        "tanggal",
        "tgl",
        "tgl_absen",
        "tanggal_absen",
        "date",
        "waktu_absen",
        "created_at",
      ]) || "tanggal",
    nameCol: pick(["nama", "nama_pegawai"]),
    unitCol: pick(["unit_kerja"]),
    spvCol: pick(["nama_supervisor", "supervisor"]),
    inCol: pick([
      "jam_masuk",
      "waktu_masuk",
      "jam_in",
      "waktu_in",
      "check_in",
      "checkin",
      "masuk",
      "jam_datang",
      "waktu_datang",
    ]),
    outCol: pick([
      "jam_keluar",
      "waktu_keluar",
      "jam_pulang",
      "waktu_pulang",
      "jam_out",
      "waktu_out",
      "check_out",
      "checkout",
      "keluar",
      "pulang",
    ]),
    typeCol: pick([
      "jenis_absen",
      "tipe_absen",
      "jenis",
      "tipe",
      "kategori",
      "mode",
    ]),
    timeCol: pick(["jam", "waktu", "time"]),
    statusCol: pick(["status", "status_absen", "status_kehadiran", "kehadiran"]),
    ketCol: pick(["keterangan", "catatan", "notes", "alasan", "lokasi", "alamat"]),
  };

  return cachedAbsensiCols;
}

function expandDatesInMonth({
  startDate,
  endDate,
  monthFirstDate,
  monthLastDate,
}: DateRangeInMonthInput): string[] {
  const effectiveStart = startDate < monthFirstDate ? monthFirstDate : startDate;
  const effectiveEnd = endDate > monthLastDate ? monthLastDate : endDate;

  if (effectiveStart > effectiveEnd) {
    return [];
  }

  const dates: string[] = [];
  const [startYear, startMonth, startDay] = effectiveStart.split("-").map(Number);
  const [endYear, endMonth, endDay] = effectiveEnd.split("-").map(Number);

  const current = new Date(Date.UTC(startYear, startMonth - 1, startDay));
  const end = new Date(Date.UTC(endYear, endMonth - 1, endDay));

  while (current <= end) {
    dates.push(current.toISOString().slice(0, 10));
    current.setUTCDate(current.getUTCDate() + 1);
  }

  return dates;
}

function buildAbsensiSelectClauses(cols: AbsensiColumnMap) {
  const nameSelect = cols.nameCol
    ? `COALESCE(NULLIF(dnf.nama, ''), NULLIF(a.\`${cols.nameCol}\`, ''), '-') AS nama`
    : `COALESCE(NULLIF(dnf.nama, ''), '-') AS nama`;

  const unitSelect = cols.unitCol
    ? `COALESCE(NULLIF(dnf.unit_kerja, ''), NULLIF(a.\`${cols.unitCol}\`, ''), '-') AS unit_kerja`
    : `COALESCE(NULLIF(dnf.unit_kerja, ''), '-') AS unit_kerja`;

  const supervisorSelect = cols.spvCol
    ? `COALESCE(NULLIF(dnf.supervisor, ''), NULLIF(a.\`${cols.spvCol}\`, ''), '-') AS supervisor`
    : `COALESCE(NULLIF(dnf.supervisor, ''), '-') AS supervisor`;

  let jamMasukSelect = `'-' AS jam_masuk`;
  let jamKeluarSelect = `'-' AS jam_keluar`;

  if (cols.inCol || cols.outCol) {
    if (cols.inCol) {
      jamMasukSelect = `COALESCE(NULLIF(CAST(a.\`${cols.inCol}\` AS CHAR), ''), '-') AS jam_masuk`;
    }

    if (cols.outCol) {
      jamKeluarSelect = `COALESCE(NULLIF(CAST(a.\`${cols.outCol}\` AS CHAR), ''), '-') AS jam_keluar`;
    }
  } else if (cols.typeCol) {
    const sourceTime = cols.timeCol
      ? `CAST(a.\`${cols.timeCol}\` AS CHAR)`
      : `DATE_FORMAT(a.\`${cols.dateCol}\`, '%H:%i:%s')`;

    jamMasukSelect = `CASE
      WHEN UPPER(COALESCE(a.\`${cols.typeCol}\`, '')) REGEXP 'MASUK|IN|DATANG'
      THEN COALESCE(${sourceTime}, '-')
      ELSE '-'
    END AS jam_masuk`;

    jamKeluarSelect = `CASE
      WHEN UPPER(COALESCE(a.\`${cols.typeCol}\`, '')) REGEXP 'PULANG|KELUAR|OUT'
      THEN COALESCE(${sourceTime}, '-')
      ELSE '-'
    END AS jam_keluar`;
  }

  const statusSelect = cols.statusCol
    ? `COALESCE(NULLIF(a.\`${cols.statusCol}\`, ''), 'HADIR') AS status_kehadiran`
    : cols.typeCol
      ? `COALESCE(NULLIF(a.\`${cols.typeCol}\`, ''), 'HADIR') AS status_kehadiran`
      : `'HADIR' AS status_kehadiran`;

  const ketSelect = cols.ketCol
    ? `COALESCE(a.\`${cols.ketCol}\`, '') AS keterangan`
    : `'' AS keterangan`;

  return {
    nameSelect,
    unitSelect,
    supervisorSelect,
    jamMasukSelect,
    jamKeluarSelect,
    statusSelect,
    ketSelect,
  };
}

export async function getAdminAttendanceReport(month: string): Promise<AdminAttendanceReport> {
  const [yearStr, monthStr] = month.split("-");
  const year = Number(yearStr);
  const monthNumber = Number(monthStr);
  const lastDayNum = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();

  const firstDayOfMonth = `${month}-01`;
  const lastDayOfMonth = `${month}-${String(lastDayNum).padStart(2, "0")}`;

  const cols = await getAbsensiColumnMap();
  const select = buildAbsensiSelectClauses(cols);

  const [absenRows] = await pool.query<AbsenQueryRow[]>(
    `SELECT
      TRIM(a.\`${cols.nikCol}\`) AS nik,
      ${select.nameSelect},
      ${select.unitSelect},
      COALESCE(NULLIF(dnf.jabatan, ''), '-') AS jabatan,
      COALESCE(NULLIF(dnf.area_penempatan, ''), '-') AS area_penempatan,
      COALESCE(NULLIF(dnf.alamat_area_penempatan, ''), '-') AS lokasi_penempatan,
      ${select.supervisorSelect},
      DATE_FORMAT(a.\`${cols.dateCol}\`, '%Y-%m-%d') AS tanggal,
      ${select.jamMasukSelect},
      ${select.jamKeluarSelect},
      ${select.statusSelect},
      ${select.ketSelect}
    FROM absensi a
    LEFT JOIN data_non_fronting dnf
      ON TRIM(a.\`${cols.nikCol}\`) COLLATE utf8mb4_general_ci = TRIM(dnf.nik) COLLATE utf8mb4_general_ci
    WHERE a.\`${cols.dateCol}\` >= ?
      AND a.\`${cols.dateCol}\` < DATE_ADD(?, INTERVAL 1 DAY)
    ORDER BY a.\`${cols.dateCol}\` ASC, nama ASC`,
    [firstDayOfMonth, lastDayOfMonth],
  );

  const [izinRows] = await pool.query<IzinQueryRow[]>(
    `SELECT
      pi.id,
      TRIM(pi.nik) AS nik,
      COALESCE(NULLIF(dnf.nama, ''), '-') AS nama,
      COALESCE(NULLIF(dnf.unit_kerja, ''), '-') AS unit_kerja,
      COALESCE(NULLIF(dnf.jabatan, ''), '-') AS jabatan,
      COALESCE(NULLIF(dnf.area_penempatan, ''), '-') AS area_penempatan,
      COALESCE(NULLIF(dnf.alamat_area_penempatan, ''), '-') AS lokasi_penempatan,
      COALESCE(NULLIF(dnf.supervisor, ''), '-') AS supervisor,
      pi.jenis_izin,
      DATE_FORMAT(pi.tanggal_mulai, '%Y-%m-%d') AS tanggal_mulai,
      DATE_FORMAT(pi.tanggal_selesai, '%Y-%m-%d') AS tanggal_selesai,
      DATEDIFF(pi.tanggal_selesai, pi.tanggal_mulai) + 1 AS total_hari_pengajuan,
      COALESCE(pi.alasan, '-') AS alasan,
      pi.status,
      COALESCE(pi.catatan_spv, '-') AS catatan_spv,
      COALESCE(pi.approved_by, '-') AS approved_by,
      COALESCE(pi.file_bukti, '') AS file_bukti,
      DATE_FORMAT(pi.created_at, '%Y-%m-%d %H:%i:%s') AS waktu_pengajuan
    FROM pengajuan_izin pi
    LEFT JOIN data_non_fronting dnf
      ON TRIM(pi.nik) COLLATE utf8mb4_general_ci = TRIM(dnf.nik) COLLATE utf8mb4_general_ci
    WHERE pi.tanggal_mulai <= ?
      AND pi.tanggal_selesai >= ?
    ORDER BY pi.tanggal_mulai ASC, nama ASC`,
    [lastDayOfMonth, firstDayOfMonth],
  );

  const resolvedIzinRows: ResolvedIzinRow[] = await Promise.all(
    izinRows.map(async (row) => ({
      row,
      fileBuktiUrl: await resolveUploadUrl(row.file_bukti, "pegawai/izin_pegawai"),
    })),
  );

  const approvedIzinByKey = new Map<string, ResolvedIzinRow>();

  for (const entry of resolvedIzinRows) {
    const isApproved = String(entry.row.status).toUpperCase() === LeaveApprovalStatus.Approved;

    if (!isApproved) {
      continue;
    }

    const coveredDates = expandDatesInMonth({
      startDate: String(entry.row.tanggal_mulai),
      endDate: String(entry.row.tanggal_selesai),
      monthFirstDate: firstDayOfMonth,
      monthLastDate: lastDayOfMonth,
    });

    for (const dateStr of coveredDates) {
      approvedIzinByKey.set(`${entry.row.nik}|${dateStr}`, entry);
    }
  }

  const dailyMap = new Map<string, AdminAttendanceDailyRow>();

  for (const row of absenRows) {
    const key = `${row.nik}|${row.tanggal}`;
    const izinMatch = approvedIzinByKey.get(key);
    const existing = dailyMap.get(key);

    if (!existing) {
      dailyMap.set(key, {
        tanggal: String(row.tanggal),
        nik: String(row.nik),
        nama: String(row.nama),
        unit_kerja: String(row.unit_kerja),
        jabatan: String(row.jabatan),
        area_penempatan: String(row.area_penempatan),
        lokasi_penempatan: String(row.lokasi_penempatan),
        supervisor: String(row.supervisor),
        waktu_masuk: String(row.jam_masuk),
        waktu_keluar: String(row.jam_keluar),
        status: izinMatch
          ? `${row.status_kehadiran} (${izinMatch.row.jenis_izin} Disetujui)`
          : String(row.status_kehadiran),
        keterangan: izinMatch
          ? `${row.keterangan ? `${row.keterangan} | ` : ""}Izin: ${izinMatch.row.alasan}`
          : row.keterangan || "-",
        disetujui_oleh: izinMatch ? String(izinMatch.row.approved_by) : "-",
        bukti_izin: izinMatch ? izinMatch.row.file_bukti || "-" : "-",
        bukti_izin_url: izinMatch ? izinMatch.fileBuktiUrl : null,
      });
    } else {
      if (existing.waktu_masuk === "-" && row.jam_masuk !== "-") {
        existing.waktu_masuk = String(row.jam_masuk);
      }

      if (row.jam_keluar !== "-") {
        existing.waktu_keluar = String(row.jam_keluar);
      }
    }
  }

  for (const entry of resolvedIzinRows) {
    const isApproved = String(entry.row.status).toUpperCase() === LeaveApprovalStatus.Approved;

    if (!isApproved) {
      continue;
    }

    const coveredDates = expandDatesInMonth({
      startDate: String(entry.row.tanggal_mulai),
      endDate: String(entry.row.tanggal_selesai),
      monthFirstDate: firstDayOfMonth,
      monthLastDate: lastDayOfMonth,
    });

    for (const dateStr of coveredDates) {
      const key = `${entry.row.nik}|${dateStr}`;

      if (!dailyMap.has(key)) {
        dailyMap.set(key, {
          tanggal: dateStr,
          nik: String(entry.row.nik),
          nama: String(entry.row.nama),
          unit_kerja: String(entry.row.unit_kerja),
          jabatan: String(entry.row.jabatan),
          area_penempatan: String(entry.row.area_penempatan),
          lokasi_penempatan: String(entry.row.lokasi_penempatan),
          supervisor: String(entry.row.supervisor),
          waktu_masuk: "-",
          waktu_keluar: "-",
          status: String(entry.row.jenis_izin).toUpperCase(),
          keterangan: String(entry.row.alasan),
          disetujui_oleh: String(entry.row.approved_by),
          bukti_izin: entry.row.file_bukti || "-",
          bukti_izin_url: entry.fileBuktiUrl,
        });
      }
    }
  }

  const attendance = Array.from(dailyMap.values()).sort((a, b) => {
    if (a.tanggal !== b.tanggal) {
      return a.tanggal.localeCompare(b.tanggal);
    }

    return a.nama.localeCompare(b.nama);
  });

  const leaveRequests: AdminAttendanceLeaveRow[] = resolvedIzinRows.map((entry, index) => {
    const hariDiBulanIni = expandDatesInMonth({
      startDate: String(entry.row.tanggal_mulai),
      endDate: String(entry.row.tanggal_selesai),
      monthFirstDate: firstDayOfMonth,
      monthLastDate: lastDayOfMonth,
    }).length;

    return {
      id: Number(entry.row.id),
      no: index + 1,
      nik: String(entry.row.nik),
      nama: String(entry.row.nama),
      unit_kerja: String(entry.row.unit_kerja),
      area_penempatan: String(entry.row.area_penempatan),
      lokasi_penempatan: String(entry.row.lokasi_penempatan),
      supervisor: String(entry.row.supervisor),
      jenis_izin: String(entry.row.jenis_izin),
      tanggal_mulai: String(entry.row.tanggal_mulai),
      tanggal_selesai: String(entry.row.tanggal_selesai),
      hari_di_bulan_ini: hariDiBulanIni,
      total_hari_pengajuan: Number(entry.row.total_hari_pengajuan) || 0,
      status: String(entry.row.status).toUpperCase(),
      alasan: String(entry.row.alasan),
      catatan_spv: String(entry.row.catatan_spv),
      disetujui_oleh: String(entry.row.approved_by),
      file_bukti: entry.row.file_bukti || "-",
      file_bukti_url: entry.fileBuktiUrl,
      waktu_pengajuan: String(entry.row.waktu_pengajuan),
    };
  });

  const summaryMap = new Map<string, AdminAttendanceSummaryRow>();

  for (const item of attendance) {
    let record = summaryMap.get(item.nik);

    if (!record) {
      record = {
        nik: item.nik,
        nama: item.nama,
        unit_kerja: item.unit_kerja,
        area_penempatan: item.area_penempatan,
        lokasi_penempatan: item.lokasi_penempatan,
        supervisor: item.supervisor,
        total_hadir: 0,
        total_sakit: 0,
        total_izin: 0,
        total_cuti: 0,
        total_tercatat: 0,
      };
      summaryMap.set(item.nik, record);
    }

    const statusUpper = item.status.toUpperCase();

    if (statusUpper.includes("SAKIT")) {
      record.total_sakit += 1;
    } else if (statusUpper.includes("CUTI")) {
      record.total_cuti += 1;
    } else if (statusUpper.includes("IZIN")) {
      record.total_izin += 1;
    } else {
      record.total_hadir += 1;
    }

    record.total_tercatat += 1;
  }

  const summary = Array.from(summaryMap.values()).sort((a, b) => a.nama.localeCompare(b.nama));

  return { attendance, leaveRequests, summary };
}

export function buildAdminAttendanceWorkbook(report: AdminAttendanceReport): Uint8Array {
  const workbook = XLSX.utils.book_new();

  const dailySheetRows =
    report.attendance.length > 0
      ? report.attendance.map((item) => ({
          Tanggal: item.tanggal,
          NIK: item.nik,
          "Nama Pegawai": item.nama,
          "Unit Kerja": item.unit_kerja,
          Jabatan: item.jabatan,
          "Area Penempatan": item.area_penempatan,
          "Lokasi Penempatan": item.lokasi_penempatan,
          Supervisor: item.supervisor,
          "Jam Masuk": item.waktu_masuk,
          "Jam Keluar": item.waktu_keluar,
          Status: item.status,
          Keterangan: item.keterangan,
          "Disetujui Oleh": item.disetujui_oleh,
          "Bukti Izin": item.bukti_izin,
        }))
      : [{ Info: "Tidak ada log absensi harian pada bulan ini." }];

  const wsHarian = XLSX.utils.json_to_sheet(dailySheetRows);
  XLSX.utils.book_append_sheet(workbook, wsHarian, "Rekap Absensi Harian");

  const leaveSheetRows =
    report.leaveRequests.length > 0
      ? report.leaveRequests.map((item) => ({
          No: item.no,
          NIK: item.nik,
          "Nama Pegawai": item.nama,
          "Unit Kerja": item.unit_kerja,
          "Area Penempatan": item.area_penempatan,
          "Lokasi Penempatan": item.lokasi_penempatan,
          Supervisor: item.supervisor,
          "Jenis Izin": item.jenis_izin,
          "Tanggal Mulai": item.tanggal_mulai,
          "Tanggal Selesai": item.tanggal_selesai,
          "Hari di Bulan Ini": item.hari_di_bulan_ini,
          "Total Hari Pengajuan": item.total_hari_pengajuan,
          Status: item.status,
          Alasan: item.alasan,
          "Catatan SPV": item.catatan_spv,
          "Disetujui Oleh": item.disetujui_oleh,
          "File Bukti": item.file_bukti,
          "Waktu Pengajuan": item.waktu_pengajuan,
        }))
      : [{ Info: "Tidak ada pengajuan izin pada bulan ini." }];

  const wsIzin = XLSX.utils.json_to_sheet(leaveSheetRows);
  XLSX.utils.book_append_sheet(workbook, wsIzin, "Data Pengajuan Izin");

  if (report.summary.length > 0) {
    const summarySheetRows = report.summary.map((item) => ({
      NIK: item.nik,
      "Nama Pegawai": item.nama,
      "Unit Kerja": item.unit_kerja,
      "Area Penempatan": item.area_penempatan,
      "Lokasi Penempatan": item.lokasi_penempatan,
      Supervisor: item.supervisor,
      "Total Hadir": item.total_hadir,
      "Total Sakit": item.total_sakit,
      "Total Izin": item.total_izin,
      "Total Cuti": item.total_cuti,
      "Total Tercatat": item.total_tercatat,
    }));

    const wsRingkasan = XLSX.utils.json_to_sheet(summarySheetRows);
    XLSX.utils.book_append_sheet(workbook, wsRingkasan, "Ringkasan Pegawai");
  }

  const raw: unknown = XLSX.write(workbook, { bookType: "xlsx", type: "buffer" });

  if (!(raw instanceof Uint8Array)) {
    throw new Error("Workbook serializer did not return binary bytes");
  }

  return new Uint8Array(raw);
}
