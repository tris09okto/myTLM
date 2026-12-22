import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route"; // sesuaikan path
import {
  extractSessionIdentifiers,
  getAuthorizedMitrasBySpv,
} from "@/lib/spvMitra";

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const { identifiers } = extractSessionIdentifiers(session);

    if (identifiers.length === 0) {
      return NextResponse.json(
        { success: false, message: "Unauthorized" },
        { status: 401 }
      );
    }

    const q = req.nextUrl.searchParams.get("q") || "";
    const data = await getAuthorizedMitrasBySpv(identifiers, q, {
      onlyActiveMitra: true,
    });

    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error("Error GET /api/spv/mitra-bawahan:", error);
    return NextResponse.json(
      { success: false, message: "Gagal memuat daftar mitra bawahan." },
      { status: 500 }
    );
  }
}