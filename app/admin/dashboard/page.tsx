import AdminDashboardClient from '../AdminDashboardClient';
import { pool } from '@/lib/db';
import { RowDataPacket } from 'mysql2';
import { getServerSession } from 'next-auth/next';
import { authOptions } from "@/lib/auth";

export const dynamic = "force-dynamic";

interface UnitKerjaRow extends RowDataPacket {
  unit_kerja: string;
  total: number | string;
}

interface MitraRow extends RowDataPacket {
  nama_mitra: string;
}

export default async function AdminPage() {
  try {
    // 1. Ambil Sesi Login Aktif
    const session = await getServerSession(authOptions);
    let loggedInJabatan = 'admin';

    // 2. Query jabatan user berdasarkan username yang login
    if (session?.user?.name) {
      const [userRows] = await pool.query<RowDataPacket[]>(
        'SELECT jabatan FROM users WHERE username = ? LIMIT 1',
        [session.user.name]
      );

      if (userRows.length > 0) {
        loggedInJabatan = userRows[0].jabatan;
      }
    }

    // 3. Daftar Kanwil
    const [rowsWilayah] = await pool.query<RowDataPacket[]>(
      'SELECT DISTINCT kanwil FROM master_wilayah'
    );
    const areaList = rowsWilayah.map((r) => String(r.kanwil));

    // 4. Jumlah Pegawai Fronting
    const [rowsFronting] = await pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) as total FROM master_pegawai WHERE jenis_pegawai = 'fronting' AND LOWER(nik) NOT LIKE '%test%'"
    );
    const frontingCount = Number(rowsFronting[0]?.total) || 0;

    // 5. Jumlah Pegawai Non-Fronting Aktif per Unit Kerja Terkini di myTLM
    const [unitKerjaRows] = await pool.query<UnitKerjaRow[]>(
      `SELECT 
        TRIM(unit_kerja) AS unit_kerja,
        CAST(SUM(CASE WHEN status = 'AKTIF' THEN 1 ELSE 0 END) AS UNSIGNED) AS total
      FROM data_non_fronting
      WHERE TRIM(COALESCE(unit_kerja, '')) <> ''
      GROUP BY TRIM(unit_kerja)
      ORDER BY unit_kerja ASC`
    );

    const unitKerjaList = unitKerjaRows.map((row) => ({
      unit_kerja: String(row.unit_kerja),
      total: Number(row.total) || 0,
    }));

    // 6. Daftar Nama Mitra Aktif dari Tabel mitra
    const [rowsMitra] = await pool.query<MitraRow[]>(
      `SELECT DISTINCT TRIM(nama_mitra) AS nama_mitra
       FROM mitra
       WHERE status = 'ACTIVE' AND TRIM(COALESCE(nama_mitra, '')) <> ''
       ORDER BY nama_mitra ASC`
    );

    const mitraList = rowsMitra.map((r) => String(r.nama_mitra));

    // 7. Data Leader
    const [rowsLeader] = await pool.query<RowDataPacket[]>(
      'SELECT id, nama_leader, kanwil, area, penempatan FROM data_leader'
    );

    const dataLeaders = rowsLeader.map((r) => ({
      id: Number(r.id),
      nama_leader: String(r.nama_leader),
      kanwil: r.kanwil,
      area: r.area,
      penempatan: r.penempatan,
    }));

    // 8. Master Jabatan
    const [rowsJabatan] = await pool.query<RowDataPacket[]>(
      'SELECT id, jabatan FROM master_jabatan'
    );
    const dataJabatan = rowsJabatan.map((r) => String(r.jabatan));

    // 9. Daftar Pegawai untuk Dropdown Tujuan Pesan
    const [rowsPegawai] = await pool.query<RowDataPacket[]>(
      'SELECT nama, nik FROM master_pegawai'
    );
    const listPegawai = rowsPegawai.map((r) => ({
      nama: String(r.nama),
      nik: String(r.nik),
    }));

    // 10. Master Wilayah untuk Cascading Dropdown
    const [rowsMasterWilayah] = await pool.query<RowDataPacket[]>(
      'SELECT kanwil, area, penempatan FROM master_wilayah WHERE kanwil IS NOT NULL AND area IS NOT NULL AND penempatan IS NOT NULL'
    );

    const masterWilayah = rowsMasterWilayah.map((r) => ({
      kanwil: String(r.kanwil),
      area: String(r.area),
      penempatan: String(r.penempatan),
    }));

    return (
      <AdminDashboardClient
        areaList={areaList}
        frontingCount={frontingCount}
        dataLeaders={dataLeaders}
        masterWilayah={masterWilayah}
        dataJabatan={dataJabatan}
        listPegawai={listPegawai}
        loggedInJabatan={loggedInJabatan}
        unitKerjaList={unitKerjaList}
        mitraList={mitraList}
      />
    );
  } catch (error) {
    console.error("DATABASE ERROR:", error);
    return (
      <div className="flex justify-center items-center h-screen bg-gray-50">
        <div className="bg-red-50 p-6 rounded-lg border border-red-200 shadow-sm text-center">
          <h2 className="text-red-700 font-bold mb-2 text-lg">Gagal Terhubung ke Database</h2>
          <p className="text-red-600 text-sm">Periksa console/terminal untuk detail error.</p>
        </div>
      </div>
    );
  }
}