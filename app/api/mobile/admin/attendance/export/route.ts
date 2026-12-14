import { NextResponse } from "next/server";

import {
  buildAdminAttendanceWorkbook,
  getAdminAttendanceReport,
} from "@/lib/mobile/admin/attendance-query";
import { getMobilePrincipal } from "@/lib/mobile/auth/service";

export const runtime = "nodejs";

const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;

export async function GET(request: Request) {
  const principal = await getMobilePrincipal(request);
  const isAuthorizedHrd =
    principal !== null &&
    principal.role === "admin" &&
    principal.jabatan.toLowerCase() === "hrd";

  if (!isAuthorizedHrd) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const month = new URL(request.url).searchParams.get("month") ?? "";

  if (!monthPattern.test(month)) {
    return NextResponse.json({ message: "Invalid month" }, { status: 400 });
  }

  try {
    const report = await getAdminAttendanceReport(month);
    const bytes = buildAdminAttendanceWorkbook(report);
    const filename = `Rekap_Absensi_dan_Izin_${month}.xlsx`;

    return new Response(new Uint8Array(bytes), {
      headers: {
        "Cache-Control": "no-store",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      },
    });
  } catch {
    return NextResponse.json({ message: "Unable to export attendance" }, { status: 500 });
  }
}
