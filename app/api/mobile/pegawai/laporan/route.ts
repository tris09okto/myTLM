import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";

import { pool } from "@/lib/db";
import { getMobilePrincipal } from "@/lib/mobile/auth/service";
import { cleanupStoredUploads, storeFileUpload, type StoredUpload } from "@/lib/uploads";

export const runtime = "nodejs";

enum ReportTarget {
  LeaderAndSuperAdmin = "leader_superadmin",
  Leader = "leader",
  SuperAdmin = "super_admin",
  AdminMoSpv = "admin_mo_spv",
}

const VALID_REPORT_TARGETS = new Set<string>(Object.values(ReportTarget));

interface EmployeeRow extends RowDataPacket {
  nik: string;
  nama: string;
  leader?: string | null;
  supervisor?: string | null;
}

interface UsernameRow extends RowDataPacket {
  username: string | null;
}

export async function POST(request: Request) {
  const principal = await getMobilePrincipal(request);

  if (!principal || principal.role !== "pegawai") {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const form = await request.formData();
  const pesan = form.get("pesan");
  const rawTarget = form.get("target");
  const photo = form.get("foto");

  const hasValidMessage =
    typeof pesan === "string" && Boolean(pesan.trim()) && pesan.length <= 5000;
  const hasValidTarget =
    rawTarget === null ||
    (typeof rawTarget === "string" &&
      (rawTarget.trim() === "" || VALID_REPORT_TARGETS.has(rawTarget.trim())));
  const hasValidPhoto =
    photo === null ||
    (photo instanceof File && photo.type.startsWith("image/") && photo.size <= 5_000_000);

  if (!hasValidMessage || !hasValidTarget || !hasValidPhoto) {
    return NextResponse.json({ message: "Laporan tidak valid" }, { status: 400 });
  }

  const trimmedMessage = pesan.trim();
  let upload: StoredUpload | undefined;
  let connection: PoolConnection | undefined;
  let transactionStarted = false;
  let committed = false;

  try {
    const [fronting] = await pool.query<EmployeeRow[]>(
      "SELECT nik, nama, leader FROM master_pegawai WHERE username = ? LIMIT 1",
      [principal.username],
    );

    let nonFronting: EmployeeRow[] = [];

    if (!fronting.length) {
      [nonFronting] = await pool.query<EmployeeRow[]>(
        "SELECT nik, nama, supervisor FROM data_non_fronting WHERE username = ? LIMIT 1",
        [principal.username],
      );
    }

    const employee = fronting[0] ?? nonFronting[0];

    if (!employee) {
      return NextResponse.json({ message: "Profil pegawai tidak ditemukan" }, { status: 404 });
    }

    const isFronting = fronting.length > 0;
    const leaderName = (employee.leader ?? "").trim();
    let supervisorUsername: string | undefined;

    if (!isFronting && employee.supervisor) {
      const [supervisors] = await pool.query<UsernameRow[]>(
        "SELECT username FROM data_non_fronting WHERE nama = ? OR username = ? LIMIT 1",
        [employee.supervisor, employee.supervisor],
      );
      supervisorUsername = supervisors[0]?.username?.trim() || undefined;
    }

    let fileName: string | null = null;

    if (photo instanceof File && photo.size > 0) {
      const extension =
        photo.type === "image/png" ? ".png" : photo.type === "image/webp" ? ".webp" : ".jpg";
      upload = await storeFileUpload({
        file: photo,
        folder: isFronting ? "qna" : "non-fronting",
        localFileName: `${randomUUID()}${extension}`,
        resourceType: "image",
      });
      fileName = upload.reference;
    }

    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    if (isFronting) {
      const reportTitle = `Aduan untuk Leader ${leaderName} dari ${employee.nama} (${employee.nik})`;
      const reportCategory = "Laporan & Aduan Pegawai";
      const reportDescription = `Pertanyaan :\n${trimmedMessage}\n\nJawaban :\n[Menunggu balasan dari Leader / Super Admin]`;
      const notificationType = "Laporan & Aduan Pegawai";
      const notificationContent = `Laporan/Aduan baru dari ${employee.nama} (${employee.nik})${
        leaderName ? ` | Leader: ${leaderName}` : ""
      }\n\n${trimmedMessage}`;

      await connection.query(
        "INSERT INTO qna_materi (judul, kategori, deskripsi, file_name) VALUES (?, ?, ?, ?)",
        [reportTitle, reportCategory, reportDescription, fileName ?? ""],
      );

      let leaderUsername = "";

      if (leaderName) {
        const [leaderRows] = await connection.query<UsernameRow[]>(
          `SELECT username
           FROM data_leader
           WHERE LOWER(TRIM(nama_leader)) = LOWER(TRIM(?))
           ORDER BY (username IS NOT NULL AND TRIM(username) != '') DESC, id DESC
           LIMIT 1`,
          [leaderName],
        );

        leaderUsername = leaderRows[0]?.username?.trim() ?? "";
      }

      const leaderRecipient = leaderUsername || leaderName;

      if (leaderRecipient) {
        await connection.query(
          `INSERT INTO pesan_notifikasi
           (pengirim_role, penerima_nik, tipe_pesan, konten, file_lampiran, is_read, created_at)
           VALUES ('Pegawai', ?, ?, ?, ?, 0, NOW())`,
          [leaderRecipient, notificationType, notificationContent, fileName],
        );
      }

      await connection.query(
        `INSERT INTO pesan_notifikasi
         (pengirim_role, penerima_nik, tipe_pesan, konten, file_lampiran, is_read, created_at)
         VALUES ('Pegawai', 'SUPERADMIN', ?, ?, ?, 0, NOW())`,
        [notificationType, notificationContent, fileName],
      );
    } else {
      await connection.query(
        "INSERT INTO laporan_aduan (nik, nama, target, pesan, foto, created_at) VALUES (?, ?, ?, ?, ?, NOW())",
        [employee.nik, employee.nama, ReportTarget.AdminMoSpv, trimmedMessage, fileName],
      );

      if (supervisorUsername) {
        await connection.query(
          `INSERT INTO pesan_notifikasi
           (pengirim_role, penerima_nik, tipe_pesan, konten, file_lampiran, is_read, created_at)
           VALUES (?, ?, 'Laporan Pegawai', ?, ?, 0, NOW())`,
          [
            employee.nik,
            supervisorUsername,
            `[Laporan Pegawai] Dari: ${employee.nama} (${employee.nik}). Pesan: "${trimmedMessage}"`,
            fileName,
          ],
        );
      }

      await connection.query(
        `INSERT INTO pesan_notifikasi
         (pengirim_role, penerima_nik, tipe_pesan, konten, file_lampiran, is_read, created_at)
         VALUES (?, 'MO', 'Laporan Pegawai', ?, ?, 0, NOW())`,
        [
          employee.nik,
          `[Laporan Baru] Dari Pegawai: ${employee.nama} (${employee.nik}). Pesan: "${trimmedMessage}"`,
          fileName,
        ],
      );
    }

    await connection.commit();
    committed = true;

    return NextResponse.json({
      success: true,
      message: isFronting
        ? "Laporan berhasil dikirim dan notifikasi telah diteruskan ke Leader & Super Admin."
        : "Laporan berhasil dikirim.",
    });
  } catch (error) {
    let rolledBack = !transactionStarted;

    if (connection && transactionStarted && !committed) {
      try {
        await connection.rollback();
        rolledBack = true;
      } catch (rollbackError) {
        console.error("Unable to roll back report transaction", rollbackError);
      }
    }

    if (!committed && rolledBack && upload) {
      await cleanupStoredUploads([upload]);
    }

    console.error("Unable to submit mobile report", error);
    return NextResponse.json({ message: "Laporan gagal dikirim" }, { status: 500 });
  } finally {
    connection?.release();
  }
}
