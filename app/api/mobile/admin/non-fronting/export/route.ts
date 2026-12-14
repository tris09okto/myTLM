import { NextResponse } from "next/server";

import {
  buildAdminNonFrontingWorkbook,
  getAdminNonFrontingDirectory,
  NonFrontingStatusFilter,
  parseNonFrontingStatusFilter,
} from "@/lib/mobile/admin/non-fronting-query";
import { getMobilePrincipal } from "@/lib/mobile/auth/service";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const principal = await getMobilePrincipal(request);

  if (!principal || principal.role !== "admin") {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const unitKerja = (searchParams.get("unit_kerja") ?? "").trim();
  const area = (searchParams.get("area") ?? "").trim();
  const search = (searchParams.get("search") ?? "").trim();
  const status = parseNonFrontingStatusFilter(searchParams.get("status"));

  const hasInvalidQuery =
    status === null || unitKerja.length > 128 || area.length > 128 || search.length > 128;

  if (hasInvalidQuery) {
    return NextResponse.json({ message: "Invalid filter parameters" }, { status: 400 });
  }

  try {
    const directory = await getAdminNonFrontingDirectory({
      unitKerja,
      area,
      status,
      search,
    });
    const bytes = buildAdminNonFrontingWorkbook(directory.data);
    const isAllUnits =
      !unitKerja || unitKerja.toUpperCase() === NonFrontingStatusFilter.All;
    const safeName = isAllUnits
      ? "Semua_Unit_Kerja"
      : unitKerja.replace(/[^a-zA-Z0-9_-]/g, "_");
    const filename = `Data_Pegawai_${safeName}.xlsx`;

    return new Response(new Uint8Array(bytes), {
      headers: {
        "Cache-Control": "no-store",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      },
    });
  } catch {
    return NextResponse.json(
      { message: "Unable to export non-fronting employees" },
      { status: 500 },
    );
  }
}
