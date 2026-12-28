import path from 'node:path';
import bcrypt from 'bcryptjs';
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { NextResponse } from 'next/server';

import { pool } from '@/lib/db';
import { parsePositiveInt } from '@/lib/spvMitra';
import { cleanupStoredUploads, storeFileUpload } from '@/lib/uploads';

type StoredUpload = Awaited<ReturnType<typeof storeFileUpload>>;

interface NonFrontingRow extends RowDataPacket {
  id: number;
  username: string;
  password: string;
  pas_foto: string | null;
  surat_tugas: string | null;
  jabatan: string | null;
}

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function sanitizeDoubleExtension(fileRef: string | null | undefined): string {
  if (!fileRef || String(fileRef).trim() === '') return '';

  return String(fileRef)
    .trim()
    .replace(/(\.[a-zA-Z0-9]+)\1$/i, '$1');
}

function readTextField(formData: FormData, key: string): string {
  const value = formData.get(key);

  return typeof value === 'string' ? value.trim() : '';
}

function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_PATTERN.test(value)) return false;

  const parsed = new Date(`${value}T00:00:00Z`);

  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export async function updateNonFrontingAccount(request: Request): Promise<NextResponse> {
  let formData: FormData;

  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { success: false, message: 'Format data formulir tidak valid.' },
      { status: 400 },
    );
  }

  const employeeId = parsePositiveInt(readTextField(formData, 'id'));

  if (!employeeId) {
    return NextResponse.json(
      { success: false, message: 'Data pegawai tidak valid.' },
      { status: 400 },
    );
  }

  const nama = readTextField(formData, 'nama');
  const nik = readTextField(formData, 'nik');
  const unitKerja = readTextField(formData, 'unit_kerja');
  const jenisKelamin = readTextField(formData, 'jenis_kelamin');
  const areaPenempatan = readTextField(formData, 'area_penempatan');
  const alamatAreaPenempatan = readTextField(formData, 'alamat_area_penempatan');
  const statusPernikahan = readTextField(formData, 'status_pernikahan');
  const golonganDarah = readTextField(formData, 'golongan_darah');
  const masaKerja = readTextField(formData, 'masa_kerja');
  const tanggalMulaiKerjaRaw = readTextField(formData, 'tanggal_mulai_kerja');
  const masaKontrak = readTextField(formData, 'masa_kontrak');
  const rawJabatan = readTextField(formData, 'jabatan').toUpperCase();
  const domisili = readTextField(formData, 'domisili');
  const email = readTextField(formData, 'email');
  const tempatLahir = readTextField(formData, 'tempat_lahir');
  const tanggalLahir = readTextField(formData, 'tanggal_lahir');
  const noWhatsapp = readTextField(formData, 'no_whatsapp');
  const supervisorInput = readTextField(formData, 'supervisor');
  const plainPassword = readTextField(formData, 'password');
  const rawMitraId = readTextField(formData, 'id_mitra');

  const isSupervisorRole = rawJabatan === 'SPV' || rawJabatan === 'SUPERVISOR';
  const isEmployeeRole = rawJabatan === 'PEGAWAI';

  if (!isSupervisorRole && !isEmployeeRole) {
    return NextResponse.json(
      { success: false, message: 'Jabatan harus dipilih antara Pegawai atau Supervisor.' },
      { status: 400 },
    );
  }

  const missingRequiredField =
    !nama ||
    !nik ||
    !jenisKelamin ||
    !areaPenempatan ||
    !alamatAreaPenempatan ||
    !statusPernikahan ||
    !masaKerja ||
    !domisili ||
    !email ||
    !tempatLahir ||
    !tanggalLahir ||
    !noWhatsapp ||
    (isEmployeeRole && !unitKerja);

  if (missingRequiredField) {
    return NextResponse.json(
      { success: false, message: 'Lengkapi semua kolom wajib terlebih dahulu.' },
      { status: 400 },
    );
  }

  if (isEmployeeRole && !supervisorInput) {
    return NextResponse.json(
      { success: false, message: 'Supervisor wajib dipilih untuk pegawai.' },
      { status: 400 },
    );
  }

  if (!isValidIsoDate(tanggalLahir)) {
    return NextResponse.json(
      { success: false, message: 'Tanggal lahir tidak valid.' },
      { status: 400 },
    );
  }

  if (tanggalMulaiKerjaRaw && !isValidIsoDate(tanggalMulaiKerjaRaw)) {
    return NextResponse.json(
      { success: false, message: 'Tanggal mulai kerja tidak valid.' },
      { status: 400 },
    );
  }

  if (plainPassword && plainPassword.length < 6) {
    return NextResponse.json(
      { success: false, message: 'Password baru minimal 6 karakter.' },
      { status: 400 },
    );
  }

  let mitraId: number | null = null;

  if (rawMitraId) {
    mitraId = parsePositiveInt(rawMitraId);

    if (!mitraId) {
      return NextResponse.json(
        { success: false, message: 'Pilihan mitra tidak valid.' },
        { status: 400 },
      );
    }
  }

  const pasFoto = formData.get('pas_foto');
  const suratTugas = formData.get('surat_tugas');

  let connection: PoolConnection | null = null;
  let transactionStarted = false;
  let committed = false;
  const uploads: StoredUpload[] = [];

  try {
    connection = await pool.getConnection();

    const [existingRows] = await connection.query<NonFrontingRow[]>(
      'SELECT id, username, password, pas_foto, surat_tugas, jabatan FROM data_non_fronting WHERE id = ? LIMIT 1',
      [employeeId],
    );

    const currentData = existingRows[0];

    if (!currentData) {
      return NextResponse.json(
        { success: false, message: 'Data pegawai tidak ditemukan.' },
        { status: 404 },
      );
    }

    if (mitraId !== null) {
      const [mitraRows] = await connection.query<RowDataPacket[]>(
        'SELECT id FROM mitra WHERE id = ? LIMIT 1',
        [mitraId],
      );

      if (mitraRows.length === 0) {
        return NextResponse.json(
          { success: false, message: 'Mitra yang dipilih tidak ditemukan.' },
          { status: 400 },
        );
      }
    }

    let finalSupervisor: string | null = null;

    if (isEmployeeRole) {
      const [spvRows] = await connection.query<RowDataPacket[]>(
        `SELECT username
         FROM data_non_fronting
         WHERE UPPER(TRIM(COALESCE(jabatan, ''))) IN ('SUPERVISOR', 'SPV')
           AND (
             LOWER(TRIM(COALESCE(username, ''))) = LOWER(TRIM(?))
             OR LOWER(TRIM(COALESCE(nama, ''))) = LOWER(TRIM(?))
             OR CAST(id AS CHAR) = ?
           )
         LIMIT 1`,
        [supervisorInput, supervisorInput, supervisorInput],
      );

      finalSupervisor = spvRows[0]?.username ? String(spvRows[0].username) : supervisorInput;
    }

    let fotoName = sanitizeDoubleExtension(currentData.pas_foto);

    if (pasFoto instanceof File && pasFoto.size > 0) {
      const cleanFileName = path.parse(pasFoto.name).name.replace(/\s+/g, '_');
      const stored = await storeFileUpload({
        file: pasFoto,
        folder: 'pas_foto',
        localFileName: `FOTO_${Date.now()}_${nik}_${cleanFileName}`,
      });

      uploads.push(stored);
      fotoName = sanitizeDoubleExtension(stored.reference);
    }

    let stName = sanitizeDoubleExtension(currentData.surat_tugas);

    if (suratTugas instanceof File && suratTugas.size > 0) {
      const cleanStName = path.parse(suratTugas.name).name.replace(/\s+/g, '_');
      const stored = await storeFileUpload({
        file: suratTugas,
        folder: 'surat_tugas',
        localFileName: `ST_${Date.now()}_${nik}_${cleanStName}`,
        resourceType: 'raw',
      });

      uploads.push(stored);
      stName = sanitizeDoubleExtension(stored.reference);
    }

    const hashedPassword = plainPassword
      ? await bcrypt.hash(plainPassword, 10)
      : currentData.password;
    const storedJabatan = isSupervisorRole ? 'SUPERVISOR' : 'PEGAWAI';
    const loginRole = isSupervisorRole ? 'supervisor' : 'pegawai';
    const insertJabatan = isSupervisorRole ? 'supervisor' : 'non-fronting';

    await connection.beginTransaction();
    transactionStarted = true;

    await connection.query(
      'UPDATE users SET password = ?, jabatan = ?, role = ? WHERE username = ?',
      [hashedPassword, insertJabatan, loginRole, currentData.username],
    );

    await connection.query(
      `UPDATE data_non_fronting SET
        nama = ?, nik = ?, unit_kerja = ?, jenis_kelamin = ?, area_penempatan = ?,
        alamat_area_penempatan = ?, status_pernikahan = ?, golongan_darah = ?,
        masa_kerja = ?, tanggal_mulai_kerja = ?, masa_kontrak = ?, jabatan = ?,
        domisili = ?, email = ?, tempat_lahir = ?, tanggal_lahir = ?, no_whatsapp = ?,
        pas_foto = ?, surat_tugas = ?, password = ?, supervisor = ?, id_mitra = ?
       WHERE id = ?`,
      [
        nama,
        nik,
        unitKerja,
        jenisKelamin,
        areaPenempatan,
        alamatAreaPenempatan,
        statusPernikahan,
        golonganDarah,
        masaKerja,
        tanggalMulaiKerjaRaw || null,
        masaKontrak,
        storedJabatan,
        domisili,
        email,
        tempatLahir,
        tanggalLahir,
        noWhatsapp,
        fotoName,
        stName,
        hashedPassword,
        finalSupervisor,
        mitraId,
        employeeId,
      ],
    );

    await connection.commit();
    committed = true;

    return NextResponse.json({
      success: true,
      message: `Data pegawai ${nama} berhasil diperbarui.`,
    });
  } catch (error) {
    let rolledBack = !transactionStarted;

    if (connection && transactionStarted && !committed) {
      try {
        await connection.rollback();
        rolledBack = true;
      } catch (rollbackError) {
        console.error('Error rollback update non-fronting:', rollbackError);
      }
    }

    if (!committed && rolledBack) {
      await cleanupStoredUploads(uploads);
    }

    console.error('Error update non-fronting mobile:', error);
    return NextResponse.json(
      { success: false, message: 'Data pegawai gagal diperbarui.' },
      { status: 500 },
    );
  } finally {
    if (connection) connection.release();
  }
}
