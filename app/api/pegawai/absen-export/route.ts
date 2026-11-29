// app/api/pegawai/absen-export/route.ts
import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { pool } from "@/lib/db";

interface AbsensiColumnMap {
  nikCol: string;
  dateCol: string;
  nameCol: string | null;
  inCol: string | null;
  outCol: string | null;
  typeCol: string | null;
  timeCol: string | null;
  statusCol: string | null;
  ketCol: string | null;
}

let cachedAbsensiCols: AbsensiColumnMap | null = null;

async function getAbsensiColumnMap(): Promise<AbsensiColumnMap> {
  if (cachedAbsensiCols) return cachedAbsensiCols;

  const [cols] = await pool.query<RowDataPacket[]>("SHOW COLUMNS FROM absensi");
  const fieldMap = new Map<string, string>();
  for (const col of cols) {
    const rawName = String(col.Field);
    fieldMap.set(rawName.toLowerCase(), rawName);
  }

  const pick = (candidates: string[]): string | null => {
    for (const c of candidates) {
      const found = fieldMap.get(c.toLowerCase());
      if (found) return found;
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

// Helper ekspansi rentang tanggal YYYY-MM-DD dalam batas bulan terpilih
function expandDatesInMonth(
  startStr: string,
  endStr: string,
  monthFirstStr: string,
  monthLastStr: string
): string[] {
  const effectiveStart = startStr < monthFirstStr ? monthFirstStr : startStr;
  const effectiveEnd = endStr > monthLastStr ? monthLastStr : endStr;

  const dates: string[] = [];
  const [sy, sm, sd] = effectiveStart.split("-").map(Number);
  const [ey, em, ed] = effectiveEnd.split("-").map(Number);

  const current = new Date(Date.UTC(sy, sm - 1, sd));
  const end = new Date(Date.UTC(ey, em - 1, ed));

  while (current <= end) {
    dates.push(current.toISOString().slice(0, 10));
    current.setUTCDate(current.getUTCDate() + 1);
  }
  return dates;
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const bulan = (searchParams.get("bulan") || "").trim(); // Format: YYYY-MM
    const supervisor = (
      searchParams.get("supervisor") ||
      searchParams.get("leader") ||
      ""
    ).trim();

    if (!/^\d{4}-\d{2}$/.test(bulan)) {
      return NextResponse.json(
        { success: false, message: "Format bulan tidak valid (wajib YYYY-MM)." },
        { status: 400 }
      );
    }

    const [yearStr, monthStr] = bulan.split("-");
    const year = Number(yearStr);
    const month = Number(monthStr);
    const lastDayNum = new Date(Date.UTC(year, month, 0)).getUTCDate();

    const firstDayOfMonth = `${bulan}-01`;
    const lastDayOfMonth = `${bulan}-${String(lastDayNum).padStart(2, "0")}`;

    const spvFilterSql = supervisor ? " AND dnf.supervisor = ? " : "";
    const spvParams = supervisor ? [supervisor] : [];

    // Deteksi otomatis kolom aktual pada tabel absensi
    const cols = await getAbsensiColumnMap();

    const nameSelect = cols.nameCol
      ? `COALESCE(NULLIF(dnf.nama, ''), NULLIF(a.\`${cols.nameCol}\`, ''), '-') AS nama`
      : `COALESCE(NULLIF(dnf.nama, ''), '-') AS nama`;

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

    // 1. Ambil data absensi harian & JOIN ke data_non_fronting berdasarkan NIK
    const [absenRows] = await pool.query<RowDataPacket[]>(
      `SELECT 
        TRIM(a.\`${cols.nikCol}\`) AS nik,
        ${nameSelect},
        COALESCE(NULLIF(dnf.unit_kerja, ''), '-') AS unit_kerja,
        COALESCE(NULLIF(dnf.jabatan, ''), '-') AS jabatan,
        COALESCE(NULLIF(dnf.area_penempatan, ''), '-') AS area_penempatan,
        COALESCE(NULLIF(dnf.alamat_area_penempatan, ''), '-') AS lokasi_penempatan,
        COALESCE(NULLIF(dnf.supervisor, ''), '-') AS supervisor,
        DATE_FORMAT(a.\`${cols.dateCol}\`, '%Y-%m-%d') AS tanggal,
        ${jamMasukSelect},
        ${jamKeluarSelect},
        ${statusSelect},
        ${ketSelect}
      FROM absensi a
      LEFT JOIN data_non_fronting dnf 
        ON TRIM(a.\`${cols.nikCol}\`) COLLATE utf8mb4_general_ci = TRIM(dnf.nik) COLLATE utf8mb4_general_ci
      WHERE a.\`${cols.dateCol}\` >= ? 
        AND a.\`${cols.dateCol}\` < DATE_ADD(?, INTERVAL 1 DAY)
      ${spvFilterSql}
      ORDER BY a.\`${cols.dateCol}\` ASC, nama ASC`,
      [firstDayOfMonth, lastDayOfMonth, ...spvParams]
    );

    // 2. Ambil data pengajuan_izin & JOIN ke data_non_fronting berdasarkan NIK
    const [izinRows] = await pool.query<RowDataPacket[]>(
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
      ${spvFilterSql}
      ORDER BY pi.tanggal_mulai ASC, nama ASC`,
      [lastDayOfMonth, firstDayOfMonth, ...spvParams]
    );

    // Gabungkan log absensi per nik|tanggal
    const dailyMap = new Map<string, Record<string, any>>();

    const approvedIzinByKey = new Map<string, RowDataPacket>();
    for (const izin of izinRows) {
      if (String(izin.status).toUpperCase() === "DISETUJUI") {
        const coveredDates = expandDatesInMonth(
          String(izin.tanggal_mulai),
          String(izin.tanggal_selesai),
          firstDayOfMonth,
          lastDayOfMonth
        );
        for (const tgl of coveredDates) {
          approvedIzinByKey.set(`${izin.nik}|${tgl}`, izin);
        }
      }
    }

    for (const row of absenRows) {
      const key = `${row.nik}|${row.tanggal}`;
      const izinMatch = approvedIzinByKey.get(key);

      if (!dailyMap.has(key)) {
        dailyMap.set(key, {
          Tanggal: row.tanggal,
          NIK: row.nik,
          "Nama Pegawai": row.nama,
          "Unit Kerja": row.unit_kerja,
          Jabatan: row.jabatan,
          "Area Penempatan": row.area_penempatan,
          "Lokasi Penempatan": row.lokasi_penempatan,
          Supervisor: row.supervisor,
          "Jam Masuk": row.jam_masuk,
          "Jam Keluar": row.jam_keluar,
          Status: izinMatch
            ? `${row.status_kehadiran} (${izinMatch.jenis_izin} Disetujui)`
            : row.status_kehadiran,
          Keterangan: izinMatch
            ? `${row.keterangan ? row.keterangan + " | " : ""}Izin: ${izinMatch.alasan}`
            : row.keterangan || "-",
          "Disetujui Oleh": izinMatch ? izinMatch.approved_by : "-",
          "Bukti Izin": izinMatch ? izinMatch.file_bukti : "-",
        });
      } else {
        const existing = dailyMap.get(key)!;
        if (existing["Jam Masuk"] === "-" && row.jam_masuk !== "-") {
          existing["Jam Masuk"] = row.jam_masuk;
        }
        if (row.jam_keluar !== "-") {
          existing["Jam Keluar"] = row.jam_keluar;
        }
      }
    }

    // Tambahkan tanggal pengajuan_izin berstatus DISETUJUI yang belum ada di tabel absensi
    for (const izin of izinRows) {
      if (String(izin.status).toUpperCase() !== "DISETUJUI") continue;

      const coveredDates = expandDatesInMonth(
        String(izin.tanggal_mulai),
        String(izin.tanggal_selesai),
        firstDayOfMonth,
        lastDayOfMonth
      );

      for (const tgl of coveredDates) {
        const key = `${izin.nik}|${tgl}`;
        if (!dailyMap.has(key)) {
          dailyMap.set(key, {
            Tanggal: tgl,
            NIK: izin.nik,
            "Nama Pegawai": izin.nama,
            "Unit Kerja": izin.unit_kerja,
            Jabatan: izin.jabatan,
            "Area Penempatan": izin.area_penempatan,
            "Lokasi Penempatan": izin.lokasi_penempatan,
            Supervisor: izin.supervisor,
            "Jam Masuk": "-",
            "Jam Keluar": "-",
            Status: String(izin.jenis_izin).toUpperCase(),
            Keterangan: izin.alasan,
            "Disetujui Oleh": izin.approved_by,
            "Bukti Izin": izin.file_bukti || "-",
          });
        }
      }
    }

    const rekapHarian = Array.from(dailyMap.values()).sort((a, b) => {
      if (a.Tanggal !== b.Tanggal) return a.Tanggal.localeCompare(b.Tanggal);
      return String(a["Nama Pegawai"]).localeCompare(String(b["Nama Pegawai"]));
    });

    // 3. Sheet 2: Daftar Lengkap pengajuan_izin
    const daftarIzinFormatted = izinRows.map((izin, idx) => {
      const hariDiBulanIni = expandDatesInMonth(
        String(izin.tanggal_mulai),
        String(izin.tanggal_selesai),
        firstDayOfMonth,
        lastDayOfMonth
      ).length;

      return {
        No: idx + 1,
        NIK: izin.nik,
        "Nama Pegawai": izin.nama,
        "Unit Kerja": izin.unit_kerja,
        "Area Penempatan": izin.area_penempatan,
        "Lokasi Penempatan": izin.lokasi_penempatan,
        Supervisor: izin.supervisor,
        "Jenis Izin": izin.jenis_izin,
        "Tanggal Mulai": izin.tanggal_mulai,
        "Tanggal Selesai": izin.tanggal_selesai,
        "Hari di Bulan Ini": hariDiBulanIni,
        "Total Hari Pengajuan": izin.total_hari_pengajuan,
        Status: izin.status,
        Alasan: izin.alasan,
        "Catatan SPV": izin.catatan_spv,
        "Disetujui Oleh": izin.approved_by,
        "File Bukti": izin.file_bukti || "-",
        "Waktu Pengajuan": izin.waktu_pengajuan,
      };
    });

    // 4. Sheet 3: Ringkasan Per Pegawai Non-Fronting
    const summaryMap = new Map<string, Record<string, any>>();
    for (const item of rekapHarian) {
      const nik = String(item.NIK);
      if (!summaryMap.has(nik)) {
        summaryMap.set(nik, {
          NIK: nik,
          "Nama Pegawai": item["Nama Pegawai"],
          "Unit Kerja": item["Unit Kerja"],
          "Area Penempatan": item["Area Penempatan"],
          "Lokasi Penempatan": item["Lokasi Penempatan"],
          Supervisor: item.Supervisor,
          "Total Hadir": 0,
          "Total Sakit": 0,
          "Total Izin": 0,
          "Total Cuti": 0,
          "Total Tercatat": 0,
        });
      }
      const rec = summaryMap.get(nik)!;
      const st = String(item.Status).toUpperCase();
      if (st.includes("SAKIT")) rec["Total Sakit"] += 1;
      else if (st.includes("CUTI")) rec["Total Cuti"] += 1;
      else if (st.includes("IZIN")) rec["Total Izin"] += 1;
      else rec["Total Hadir"] += 1;

      rec["Total Tercatat"] += 1;
    }

    const ringkasanPegawai = Array.from(summaryMap.values()).sort((a, b) =>
      String(a["Nama Pegawai"]).localeCompare(String(b["Nama Pegawai"]))
    );

    return NextResponse.json({
      success: true,
      data: rekapHarian,
      izinList: daftarIzinFormatted,
      ringkasan: ringkasanPegawai,
    });
  } catch (error) {
    console.error("Error GET /api/pegawai/absen-export:", error);
    return NextResponse.json(
      { success: false, message: "Gagal mengambil rekap absensi & izin." },
      { status: 500 }
    );
  }
}