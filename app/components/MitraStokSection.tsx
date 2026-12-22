"use client";

import { useState, FormEvent } from "react";

export interface StokItem {
  id: number;
  id_mitra: number;
  kode_mitra?: string;
  nama_mitra?: string;
  nama_barang: string;
  jumlah_stok: number;
  updated_by: string | null;
  updated_at: string | null;
}

export interface StokStats {
  totalJenisBarang: number;
  totalUnitStok: number;
  totalStokHabis: number;
  lastUpdatedAt: string | null;
}

interface MitraStokSectionProps {
  stokList: StokItem[];
  stats: StokStats;
  kodeMitra?: string;
  namaMitra?: string;
  isLoading?: boolean;
  onRefresh: () => void;
}

const ITEMS_PER_PAGE = 10;
const LOW_STOCK_THRESHOLD = 10;

function formatTanggalWaktuJakarta(value: string | null): string {
  if (!value) return "-";
  const dateObj = new Date(value);
  if (Number.isNaN(dateObj.getTime())) return value;

  return (
    new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(dateObj) + " WIB"
  );
}

function escapeCsvCell(value: string | number): string {
  const raw = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function KondisiStokBadge({ jumlah }: { jumlah: number }) {
  if (jumlah === 0) {
    return (
      <span className="inline-flex items-center justify-center px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap bg-rose-50 text-rose-700 border border-rose-200">
        Habis
      </span>
    );
  }
  if (jumlah <= LOW_STOCK_THRESHOLD) {
    return (
      <span className="inline-flex items-center justify-center px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap bg-amber-50 text-amber-700 border border-amber-200">
        Menipis
      </span>
    );
  }
  return (
    <span className="inline-flex items-center justify-center px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap bg-emerald-50 text-emerald-700 border border-emerald-200">
      Tersedia
    </span>
  );
}

export default function MitraStokSection({
  stokList,
  stats,
  kodeMitra = "-",
  namaMitra = "Mitra Anda",
  isLoading = false,
  onRefresh,
}: MitraStokSectionProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [filterKondisi, setFilterKondisi] = useState<
    "ALL" | "TERSEDIA" | "MENIPIS" | "HABIS"
  >("ALL");
  const [currentPage, setCurrentPage] = useState(1);

  const handleRefresh = (e: FormEvent) => {
    e.preventDefault();
    onRefresh();
  };

  const filteredList = stokList.filter((item) => {
    const kw = searchTerm.trim().toLowerCase();
    const matchSearch =
      !kw ||
      item.nama_barang.toLowerCase().includes(kw) ||
      String(item.updated_by || "").toLowerCase().includes(kw);

    let matchKondisi = true;
    if (filterKondisi === "HABIS") matchKondisi = item.jumlah_stok === 0;
    else if (filterKondisi === "MENIPIS")
      matchKondisi =
        item.jumlah_stok > 0 && item.jumlah_stok <= LOW_STOCK_THRESHOLD;
    else if (filterKondisi === "TERSEDIA")
      matchKondisi = item.jumlah_stok > LOW_STOCK_THRESHOLD;

    return matchSearch && matchKondisi;
  });

  const totalPages = Math.max(
    1,
    Math.ceil(filteredList.length / ITEMS_PER_PAGE)
  );
  const safePage = Math.min(currentPage, totalPages);
  const indexOfLast = safePage * ITEMS_PER_PAGE;
  const indexOfFirst = indexOfLast - ITEMS_PER_PAGE;
  const currentRows = filteredList.slice(indexOfFirst, indexOfLast);

  const exportToExcel = () => {
    if (filteredList.length === 0) {
      alert("Tidak ada data stok barang untuk diexport.");
      return;
    }

    const todayStr = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

    const headers = [
      "No",
      "Kode Mitra",
      "Nama Mitra",
      "Nama Barang",
      "Jumlah Stok",
      "Kondisi",
      "Diperbarui Oleh",
      "Terakhir Diperbarui",
    ];

    const rows = filteredList.map((item, idx) => {
      const kondisi =
        item.jumlah_stok === 0
          ? "Habis"
          : item.jumlah_stok <= LOW_STOCK_THRESHOLD
          ? "Menipis"
          : "Tersedia";

      return [
        String(idx + 1),
        escapeCsvCell(item.kode_mitra || kodeMitra),
        escapeCsvCell(item.nama_mitra || namaMitra),
        escapeCsvCell(item.nama_barang),
        String(item.jumlah_stok),
        escapeCsvCell(kondisi),
        escapeCsvCell(item.updated_by || "-"),
        escapeCsvCell(formatTanggalWaktuJakarta(item.updated_at)),
      ].join(",");
    });

    const csvContent = [headers.join(","), ...rows].join("\n");
    const blob = new Blob(["\ufeff" + csvContent], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `Stok_Mitra_${kodeMitra}_${todayStr}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
        <div className="bg-white p-4 sm:p-5 rounded-xl border border-gray-200 shadow-sm text-center">
          <h3 className="text-[11px] sm:text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">
            Total Jenis Barang
          </h3>
          <h4 className="text-xl sm:text-2xl font-black text-slate-800">
            {stats.totalJenisBarang.toLocaleString("id-ID")}{" "}
            <span className="text-xs font-semibold text-gray-400">Item</span>
          </h4>
        </div>

        <div className="p-4 sm:p-5 rounded-xl border border-emerald-200 shadow-sm text-center bg-emerald-50/40">
          <h3 className="text-[11px] sm:text-xs font-bold text-emerald-700 uppercase tracking-wider mb-1">
            Total Unit Stok
          </h3>
          <h4 className="text-xl sm:text-2xl font-black text-emerald-600">
            {stats.totalUnitStok.toLocaleString("id-ID")}{" "}
            <span className="text-xs font-semibold text-gray-500">Unit</span>
          </h4>
        </div>

        <div className="p-4 sm:p-5 rounded-xl border border-rose-200 shadow-sm text-center bg-rose-50/40">
          <h3 className="text-[11px] sm:text-xs font-bold text-rose-700 uppercase tracking-wider mb-1">
            Stok Habis (0)
          </h3>
          <h4 className="text-xl sm:text-2xl font-black text-rose-600">
            {stats.totalStokHabis.toLocaleString("id-ID")}{" "}
            <span className="text-xs font-semibold text-gray-500">Item</span>
          </h4>
        </div>

        <div className="p-4 sm:p-5 rounded-xl border border-blue-200 shadow-sm text-center bg-blue-50/40 flex flex-col justify-center">
          <h3 className="text-[11px] sm:text-xs font-bold text-blue-700 uppercase tracking-wider mb-1">
            Terakhir Diperbarui
          </h3>
          <p className="text-xs sm:text-sm font-bold text-blue-800 leading-snug">
            {formatTanggalWaktuJakarta(stats.lastUpdatedAt)}
          </p>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="bg-slate-900 p-4 sm:p-5 flex flex-col xl:flex-row justify-between items-stretch xl:items-center gap-4">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              📦 Daftar Stok Barang Mitra
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Data stok untuk <b className="text-blue-400">{namaMitra}</b>
              {kodeMitra && kodeMitra !== "-" ? ` (${kodeMitra})` : ""}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row flex-wrap gap-2 w-full xl:w-auto items-stretch sm:items-center">
            <select
              value={filterKondisi}
              onChange={(e) => {
                setFilterKondisi(
                  e.target.value as "ALL" | "TERSEDIA" | "MENIPIS" | "HABIS"
                );
                setCurrentPage(1);
              }}
              className="w-full sm:w-auto bg-slate-800 text-white text-base md:text-sm rounded-lg px-3 py-2 outline-none border border-slate-700 focus:border-blue-500"
            >
              <option value="ALL">Semua Kondisi</option>
              <option value="TERSEDIA">
                Tersedia (&gt; {LOW_STOCK_THRESHOLD})
              </option>
              <option value="MENIPIS">
                Menipis (1 - {LOW_STOCK_THRESHOLD})
              </option>
              <option value="HABIS">Habis (0)</option>
            </select>

            <input
              type="text"
              placeholder="Cari nama barang..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full sm:w-56 px-3 py-2 rounded-lg text-base md:text-sm bg-slate-800 text-white placeholder:text-slate-400 outline-none border border-slate-700 focus:border-blue-500"
            />

            <div className="flex gap-2 w-full sm:w-auto">
              <button
                onClick={handleRefresh}
                disabled={isLoading}
                type="button"
                className="flex-1 sm:flex-initial justify-center bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold px-3.5 py-2 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
              >
                {isLoading ? "Memuat..." : "Refresh"}
              </button>

              <button
                onClick={exportToExcel}
                type="button"
                className="flex-1 sm:flex-initial justify-center bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold px-4 py-2 rounded-lg transition-colors inline-flex items-center gap-1.5 shadow-sm whitespace-nowrap"
              >
                📥 Export Excel
              </button>
            </div>
          </div>
        </div>

        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 text-gray-700 border-b border-gray-200 text-xs uppercase tracking-wider whitespace-nowrap">
                <th className="px-4 sm:px-6 py-3.5 sm:py-4 font-bold">No</th>
                <th className="px-4 sm:px-6 py-3.5 sm:py-4 font-bold">
                  Nama Barang
                </th>
                <th className="px-4 sm:px-6 py-3.5 sm:py-4 font-bold text-right">
                  Jumlah Stok
                </th>
                <th className="px-4 sm:px-6 py-3.5 sm:py-4 font-bold text-center">
                  Kondisi
                </th>
                <th className="px-4 sm:px-6 py-3.5 sm:py-4 font-bold">
                  Diperbarui Oleh
                </th>
                <th className="px-4 sm:px-6 py-3.5 sm:py-4 font-bold">
                  Terakhir Diperbarui
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-gray-800 whitespace-nowrap">
              {isLoading ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-6 py-10 text-center text-gray-500 animate-pulse text-sm"
                  >
                    Memuat data stok barang mitra...
                  </td>
                </tr>
              ) : currentRows.length > 0 ? (
                currentRows.map((item, idx) => (
                  <tr
                    key={item.id}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="px-4 sm:px-6 py-3.5 sm:py-4 text-sm text-gray-500">
                      {indexOfFirst + idx + 1}
                    </td>
                    <td className="px-4 sm:px-6 py-3.5 sm:py-4 text-sm font-bold text-gray-900">
                      {item.nama_barang}
                    </td>
                    <td className="px-4 sm:px-6 py-3.5 sm:py-4 text-sm text-right font-mono font-bold text-slate-900">
                      {item.jumlah_stok.toLocaleString("id-ID")}
                    </td>
                    <td className="px-4 sm:px-6 py-3.5 sm:py-4 text-center">
                      <KondisiStokBadge jumlah={item.jumlah_stok} />
                    </td>
                    <td className="px-4 sm:px-6 py-3.5 sm:py-4 text-sm text-gray-600">
                      {item.updated_by || "-"}
                    </td>
                    <td className="px-4 sm:px-6 py-3.5 sm:py-4 text-xs font-medium text-gray-600">
                      {formatTanggalWaktuJakarta(item.updated_at)}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={6}
                    className="px-6 py-12 text-center text-gray-500 text-sm whitespace-normal"
                  >
                    <span className="text-3xl block mb-2">📦</span>
                    {stokList.length === 0
                      ? "Belum ada data stok barang untuk mitra ini."
                      : "Tidak ada barang yang sesuai dengan pencarian atau filter kondisi."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex flex-col sm:flex-row justify-between items-center px-3 sm:px-4 py-3 bg-gray-50 border-t border-gray-200 gap-3">
            <span className="text-xs text-gray-500">
              Menampilkan halaman <b>{safePage}</b> dari <b>{totalPages}</b>
            </span>
            <div className="flex flex-wrap items-center justify-center gap-1">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safePage === 1}
                className="px-2.5 sm:px-3 py-1.5 bg-white border border-gray-300 rounded text-xs font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-50"
              >
                &larr; Prev
              </button>
              <button
                type="button"
                onClick={() =>
                  setCurrentPage((p) => Math.min(totalPages, p + 1))
                }
                disabled={safePage === totalPages}
                className="px-2.5 sm:px-3 py-1.5 bg-white border border-gray-300 rounded text-xs font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-50"
              >
                Next &rarr;
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}