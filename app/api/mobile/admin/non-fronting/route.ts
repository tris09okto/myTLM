import { NextResponse } from "next/server";

import {
  getAdminNonFrontingDirectory,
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

    return NextResponse.json(directory);
  } catch {
    return NextResponse.json(
      { message: "Unable to load non-fronting employees" },
      { status: 500 },
    );
  }
}
