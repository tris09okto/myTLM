import { NextResponse } from "next/server";

import { getAdminAttendanceReport } from "@/lib/mobile/admin/attendance-query";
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
    return NextResponse.json(report);
  } catch {
    return NextResponse.json({ message: "Unable to load attendance" }, { status: 500 });
  }
}
