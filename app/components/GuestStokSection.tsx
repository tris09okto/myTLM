"use client";

import { useState, useEffect, useCallback, FormEvent } from "react";

interface GuestStokItem {
  id: number;
  id_mitra: number;
  kode_mitra: string;
  nama_mitra: string;
  status_mitra: string;
  nama_barang: string;
  jumlah_stok: number;
  updated_by: string | null;
  updated_at: string | null;
}

interface MitraStokSummary {
  id: number;
  kode_mitra: string;
  nama_mitra: string;
  status: string;
  total_jenis_barang: number;
  total_unit_stok: number;
  total_stok_habis: number;
  total_stok_menipis: number;
  last_updated_at: string | null;
}

interface GuestStokStats {
  totalMitra: number;
  totalMitraDenganStok: number;
  totalJenisBarang: number;
  totalUnitStok: number;
  totalStokMenipis: number;
  totalStokHabis: number;
  lastUpdatedAt: string | null;
}

interface GuestStokSectionProps {
  selectedMitraId: string;
  onSelectedMitraChange: (mitraId: string) => void;
  refreshTrigger?: number;
}

const ITEMS_PER_PAGE = 10;
const DEFAULT_LOW_STOCK_THRESHOLD = 10;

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

function KondisiStokBadge({
  jumlah,
  threshold,
}: {
  jumlah: number;
  threshold: number;
}) {
  if (jumlah === 0) {
    return (
      <span className="inline-flex items-center justify-center px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap bg-rose-50 text-rose-700 border border-rose-200">
        Habis
      </span>
    );
  }
  if (jumlah <= threshold) {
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

export default function GuestStokSection({
  selectedMitraId,
  onSelectedMitraChange,
  refreshTrigger = 0,
}: GuestStokSectionProps) {
  const [viewMode, setViewMode] = useState<"detail" | "ringkasan">("detail");
  const [items, setItems] = useState<GuestStokItem[]>([]);
  const [mitraSummary, setMitraSummary] = useState<MitraStokSummary[]>([]);
  const [lowStockThreshold, setLowStockThreshold] = useState(
    DEFAULT_LOW_STOCK_THRESHOLD
  );
  const [stats, setStats] = useState<GuestStokStats>({
    totalMitra: 0,
    totalMitraDenganStok: 0,
    totalJenisBarang: 0,
    totalUnitStok: 0,
    totalStokMenipis: 0,
    totalStokHabis: 0,
    lastUpdatedAt: null,
  });

  const [searchTerm, setSearchTerm] = useState("");
  const [filterKondisi, setFilterKondisi] = useState<
    "ALL" | "TERSEDIA" | "MENIPIS" | "HABIS"
  >("ALL");
  const [currentPage, setCurrentPage] = useState(1);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchStokGuest = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setError(null);

      try {
        const params = new URLSearchParams();
        if (selectedMitraId && selectedMitraId !== "ALL") {
          params.set("id_mitra", selectedMitraId);
        }

        const qs = params.toString();
        const url = `/api/guest/stok-mitra${qs ? `?${qs}` : ""}`;
        const res = await fetch(url, { cache: "no-store", signal });

        const contentType = res.headers.get("content-type") || "";
        const isJson = contentType.includes("application/json");
        const result = isJson ? await res.json() : null;

        if (!res.ok || !result?.success) {
          const message =
            result?.message ||
            result?.error ||
            (!isJson ? await res.text() : "") ||
            `Gagal memuat stok (HTTP ${res.status})`;
          throw new Error(message);
        }

        setItems(result.data || []);
        setMitraSummary(result.mitraSummary || []);
        if (typeof result.lowStockThreshold === "number") {
          setLowStockThreshold(result.lowStockThreshold);
        }
        setStats(
          result.stats || {
            totalMitra: 0,
            totalMitraDenganStok: 0,
            totalJenisBarang: 0,
            totalUnitStok: 0,
            totalStokMenipis: 0,
            totalStokHabis: 0,
            lastUpdatedAt: null,
          }
        );
      } catch (err: unknown) {
        if (err instanceof Error && err.name === "AbortError") return;
        setError(
          err instanceof Error
            ? err.message
            : "Terjadi kesalahan saat memuat stok mitra."
        );
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [selectedMitraId]
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchStokGuest(controller.signal);
    return () => controller.abort();
  }, [fetchStokGuest, refreshTrigger]);

  // Reset halaman ketika pilihan mitra berubah dari luar (misal klik "Lihat Stok" di Daftar Mitra)
  useEffect(() => {
    setCurrentPage(1);
    if (selectedMitraId && selectedMitraId !== "ALL") {
      setViewMode("detail");
    }
  }, [selectedMitraId]);

  const handleRefresh = (e: FormEvent) => {
    e.preventDefault();
    fetchStokGuest();
  };

  const kw = searchTerm.trim().toLowerCase();

  const filteredItems = items.filter((item) => {
    const matchSearch =
      !kw ||
      item.nama_barang.toLowerCase().includes(kw) ||
      item.nama_mitra.toLowerCase().includes(kw) ||
      item.kode_mitra.toLowerCase().includes(kw) ||
      String(item.updated_by || "").toLowerCase().includes(kw);

    let matchKondisi = true;
    if (filterKondisi === "HABIS") matchKondisi = item.jumlah_stok === 0;
    else if (filterKondisi === "MENIPIS")
      matchKondisi =
        item.jumlah_stok > 0 && item.jumlah_stok <= lowStockThreshold;
    else if (filterKondisi === "TERSEDIA")
      matchKondisi = item.jumlah_stok > lowStockThreshold;

    return matchSearch && matchKondisi;
  });

  const filteredSummary = mitraSummary.filter((m) => {
    if (selectedMitraId && selectedMitraId !== "ALL") {
      if (String(m.id) !== selectedMitraId) return false;
    }
    if (!kw) return true;
    return (
      m.nama_mitra.toLowerCase().includes(kw) ||
      m.kode_mitra.toLowerCase().includes(kw)
    );
  });

  const activeRowsLength =
    viewMode === "detail" ? filteredItems.length : filteredSummary.length;
  const totalPages = Math.max(1, Math.ceil(activeRowsLength / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const indexOfLast = safePage * ITEMS_PER_PAGE;
  const indexOfFirst = indexOfLast - ITEMS_PER_PAGE;

  const currentItems = filteredItems.slice(indexOfFirst, indexOfLast);
  const currentSummary = filteredSummary.slice(indexOfFirst, indexOfLast);

  const selectedMitraObj =
    selectedMitraId && selectedMitraId !== "ALL"
      ? mitraSummary.find((m) => String(m.id) === selectedMitraId) ?? null
      : null;

  const exportToExcel = () => {
    const todayStr = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

    const scopeSlug = selectedMitraObj
      ? selectedMitraObj.kode_mitra
      : "Semua_Mitra";

    let csvContent = "";
    let filename = "";

    if (viewMode === "ringkasan") {
      if (filteredSummary.length === 0) {
        alert("Tidak ada data ringkasan mitra untuk diexport.");
        return;
      }
      const headers = [
        "No",
        "Kode Mitra",
        "Nama Mitra",
        "Status",
        "Total Jenis Barang",
        "Total Unit Stok",
        "Stok Menipis",
        "Stok Habis",
        "Terakhir Diperbarui",
      ];
      const rows = filteredSummary.map((m, idx) =>
        [
          String(idx + 1),
          escapeCsvCell(m.kode_mitra),
          escapeCsvCell(m.nama_mitra),
          escapeCsvCell(m.status),
          String(m.total_jenis_barang),
          String(m.total_unit_stok),
          String(m.total_stok_menipis),
          String(m.total_stok_habis),
          escapeCsvCell(formatTanggalWaktuJakarta(m.last_updated_at)),
        ].join(",")
      );
      csvContent = [headers.join(","), ...rows].join("\n");
      filename = `Ringkasan_Stok_${scopeSlug}_${todayStr}.csv`;
    } else {
      if (filteredItems.length === 0) {
        alert("Tidak ada data stok barang untuk diexport.");
        return;
      }
      const headers = [
        "No",
        "Kode Mitra",
        "Nama Mitra",
        "Status Mitra",
        "Nama Barang",
        "Jumlah Stok",
        "Kondisi",
        "Diperbarui Oleh",
        "Terakhir Diperbarui",
      ];
      const rows = filteredItems.map((item, idx) => {
        const kondisi =
          item.jumlah_stok === 0
            ? "Habis"
            : item.jumlah_stok <= lowStockThreshold
            ? "Menipis"
            : "Tersedia";

        return [
          String(idx + 1),
          escapeCsvCell(item.kode_mitra),
          escapeCsvCell(item.nama_mitra),
          escapeCsvCell(item.status_mitra),
          escapeCsvCell(item.nama_barang),
          String(item.jumlah_stok),
          escapeCsvCell(kondisi),
          escapeCsvCell(item.updated_by || "-"),
          escapeCsvCell(formatTanggalWaktuJakarta(item.updated_at)),
        ].join(",");
      });
      csvContent = [headers.join(","), ...rows].join("\n");
      filename = `Detail_Stok_${scopeSlug}_${todayStr}.csv`;
    }

    const blob = new Blob(["\ufeff" + csvContent], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const getPageNumbers = () => {
    const pages: number[] = [];
    let startPage = Math.max(1, safePage - 2);
    let endPage = Math.min(totalPages, safePage + 2);
    if (safePage <= 3) endPage = Math.min(5, totalPages);
    else if (safePage >= totalPages - 2)
      startPage = Math.max(1, totalPages - 4);
    for (let i = startPage; i <= endPage; i++) pages.push(i);
    return pages;
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 sm:px-6 sm:py-4 rounded-xl text-xs sm:text-sm font-semibold flex justify-between items-center gap-3">
          <span>⚠️ {error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-red-700 font-bold hover:text-red-900 shrink-0"
          >
            ✕
          </button>
        </div>
      )}

      {/* SUMMARY CARDS */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
        <div className="bg-white p-4 sm:p-5 rounded-xl border border-gray-200 shadow-sm text-center">
          <h3 className="text-[11px] sm:text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">
            {selectedMitraObj ? "Total Jenis Barang" : "Mitra Punya Stok"}
          </h3>
          <h4 className="text-xl sm:text-2xl font-black text-slate-800">
            {selectedMitraObj ? (
              <>
                {stats.totalJenisBarang.toLocaleString("id-ID")}{" "}
                <span className="text-xs font-semibold text-gray-400">Item</span>
              </>
            ) : (
              <>
                {stats.totalMitraDenganStok.toLocaleString("id-ID")}{" "}
                <span className="text-xs font-semibold text-gray-400">
                  / {stats.totalMitra.toLocaleString("id-ID")}
                </span>
              </>
            )}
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

        <div className="p-4 sm:p-5 rounded-xl border border-amber-200 shadow-sm text-center bg-amber-50/40">
          <h3 className="text-[11px] sm:text-xs font-bold text-amber-700 uppercase tracking-wider mb-1">
            Stok Menipis (1-{lowStockThreshold})
          </h3>
          <h4 className="text-xl sm:text-2xl font-black text-amber-600">
            {stats.totalStokMenipis.toLocaleString("id-ID")}{" "}
            <span className="text-xs font-semibold text-gray-500">Item</span>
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
      </div>

      {/* PANEL UTAMA */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="bg-slate-900 p-4 sm:p-5 space-y-4">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                📦 Stok Barang per Mitra
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {selectedMitraObj ? (
                  <>
                    Menampilkan stok untuk{" "}
                    <b className="text-blue-400">
                      {selectedMitraObj.nama_mitra}
                    </b>{" "}
                    ({selectedMitraObj.kode_mitra})
                  </>
                ) : (
                  <>
                    Menampilkan seluruh mitra ({stats.totalMitra} mitra) ·
                    Update terakhir:{" "}
                    <span className="text-slate-300 font-semibold">
                      {formatTanggalWaktuJakarta(stats.lastUpdatedAt)}
                    </span>
                  </>
                )}
              </p>
            </div>

            {/* Toggle Mode Tampilan */}
            <div className="inline-flex rounded-lg bg-slate-800 p-1 border border-slate-700">
              <button
                type="button"
                onClick={() => {
                  setViewMode("detail");
                  setCurrentPage(1);
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                  viewMode === "detail"
                    ? "bg-blue-600 text-white"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                Detail Barang
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewMode("ringkasan");
                  setCurrentPage(1);
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                  viewMode === "ringkasan"
                    ? "bg-blue-600 text-white"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                Ringkasan Mitra
              </button>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="flex flex-col sm:flex-row flex-wrap gap-2 items-stretch sm:items-center">
            <select
              value={selectedMitraId || "ALL"}
              onChange={(e) => {
                onSelectedMitraChange(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full sm:w-64 bg-slate-800 text-white text-base md:text-sm rounded-lg px-3 py-2 outline-none border border-slate-700 focus:border-blue-500"
            >
              <option value="ALL">Semua Mitra ({mitraSummary.length})</option>
              {mitraSummary.map((m) => (
                <option key={m.id} value={String(m.id)}>
                  {m.kode_mitra} - {m.nama_mitra} ({m.total_jenis_barang} item)
                </option>
              ))}
            </select>

            {viewMode === "detail" && (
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
                  Tersedia (&gt; {lowStockThreshold})
                </option>
                <option value="MENIPIS">
                  Menipis (1 - {lowStockThreshold})
                </option>
                <option value="HABIS">Habis (0)</option>
              </select>
            )}

            <input
              type="text"
              placeholder={
                viewMode === "detail"
                  ? "Cari barang / mitra..."
                  : "Cari kode / nama mitra..."
              }
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full sm:flex-1 sm:min-w-[180px] px-3 py-2 rounded-lg text-base md:text-sm bg-slate-800 text-white placeholder:text-slate-400 outline-none border border-slate-700 focus:border-blue-500"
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

        {/* TABEL DATA */}
        <div className="w-full overflow-x-auto">
          {viewMode === "detail" ? (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 text-gray-700 border-b border-gray-200 text-xs uppercase tracking-wider whitespace-nowrap">
                  <th className="px-4 sm:px-6 py-3.5 font-bold">No</th>
                  <th className="px-4 sm:px-6 py-3.5 font-bold">Mitra</th>
                  <th className="px-4 sm:px-6 py-3.5 font-bold">Nama Barang</th>
                  <th className="px-4 sm:px-6 py-3.5 font-bold text-right">
                    Jumlah Stok
                  </th>
                  <th className="px-4 sm:px-6 py-3.5 font-bold text-center">
                    Kondisi
                  </th>
                  <th className="px-4 sm:px-6 py-3.5 font-bold">
                    Diperbarui Oleh
                  </th>
                  <th className="px-4 sm:px-6 py-3.5 font-bold">
                    Terakhir Diperbarui
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-gray-800 whitespace-nowrap">
                {isLoading ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-6 py-10 text-center text-gray-500 animate-pulse text-sm"
                    >
                      Memuat data stok barang mitra...
                    </td>
                  </tr>
                ) : currentItems.length > 0 ? (
                  currentItems.map((item, idx) => (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="px-4 sm:px-6 py-3.5 text-sm text-gray-500">
                        {indexOfFirst + idx + 1}
                      </td>
                      <td className="px-4 sm:px-6 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">
                            {item.nama_mitra}
                          </span>
                          {item.status_mitra.toUpperCase() !== "ACTIVE" && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-gray-200 text-gray-600">
                              {item.status_mitra}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-gray-500 font-mono">
                          {item.kode_mitra}
                        </div>
                      </td>
                      <td className="px-4 sm:px-6 py-3.5 text-sm font-semibold text-gray-900">
                        {item.nama_barang}
                      </td>
                      <td className="px-4 sm:px-6 py-3.5 text-sm text-right font-mono font-bold text-slate-900">
                        {item.jumlah_stok.toLocaleString("id-ID")}
                      </td>
                      <td className="px-4 sm:px-6 py-3.5 text-center">
                        <KondisiStokBadge
                          jumlah={item.jumlah_stok}
                          threshold={lowStockThreshold}
                        />
                      </td>
                      <td className="px-4 sm:px-6 py-3.5 text-sm text-gray-600">
                        {item.updated_by || "-"}
                      </td>
                      <td className="px-4 sm:px-6 py-3.5 text-xs font-medium text-gray-600">
                        {formatTanggalWaktuJakarta(item.updated_at)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-6 py-12 text-center text-gray-500 text-sm whitespace-normal"
                    >
                      <span className="text-3xl block mb-2">📦</span>
                      {items.length === 0
                        ? selectedMitraObj
                          ? `Belum ada data stok barang untuk ${selectedMitraObj.nama_mitra}.`
                          : "Belum ada data stok barang yang diinput."
                        : "Tidak ada barang yang sesuai dengan pencarian atau filter kondisi."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 text-gray-700 border-b border-gray-200 text-xs uppercase tracking-wider whitespace-nowrap">
                  <th className="px-4 sm:px-6 py-3.5 font-bold">No</th>
                  <th className="px-4 sm:px-6 py-3.5 font-bold">Mitra</th>
                  <th className="px-4 sm:px-6 py-3.5 font-bold text-center">
                    Status
                  </th>
                  <th className="px-4 sm:px-6 py-3.5 font-bold text-right">
                    Jenis Barang
                  </th>
                  <th className="px-4 sm:px-6 py-3.5 font-bold text-right">
                    Total Unit
                  </th>
                  <th className="px-4 sm:px-6 py-3.5 font-bold text-right">
                    Menipis
                  </th>
                  <th className="px-4 sm:px-6 py-3.5 font-bold text-right">
                    Habis
                  </th>
                  <th className="px-4 sm:px-6 py-3.5 font-bold">
                    Update Terakhir
                  </th>
                  <th className="px-4 sm:px-6 py-3.5 font-bold text-center">
                    Aksi
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-gray-800 whitespace-nowrap">
                {isLoading ? (
                  <tr>
                    <td
                      colSpan={9}
                      className="px-6 py-10 text-center text-gray-500 animate-pulse text-sm"
                    >
                      Memuat ringkasan stok per mitra...
                    </td>
                  </tr>
                ) : currentSummary.length > 0 ? (
                  currentSummary.map((m, idx) => (
                    <tr
                      key={m.id}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="px-4 sm:px-6 py-3.5 text-sm text-gray-500">
                        {indexOfFirst + idx + 1}
                      </td>
                      <td className="px-4 sm:px-6 py-3.5">
                        <div className="text-sm font-bold text-slate-900">
                          {m.nama_mitra}
                        </div>
                        <div className="text-xs text-gray-500 font-mono">
                          {m.kode_mitra}
                        </div>
                      </td>
                      <td className="px-4 sm:px-6 py-3.5 text-center">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                            m.status.toUpperCase() === "ACTIVE"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-gray-100 text-gray-600 border-gray-300"
                          }`}
                        >
                          {m.status}
                        </span>
                      </td>
                      <td className="px-4 sm:px-6 py-3.5 text-sm text-right font-mono font-semibold text-slate-800">
                        {m.total_jenis_barang.toLocaleString("id-ID")}
                      </td>
                      <td className="px-4 sm:px-6 py-3.5 text-sm text-right font-mono font-bold text-emerald-700">
                        {m.total_unit_stok.toLocaleString("id-ID")}
                      </td>
                      <td className="px-4 sm:px-6 py-3.5 text-sm text-right font-mono font-semibold text-amber-600">
                        {m.total_stok_menipis.toLocaleString("id-ID")}
                      </td>
                      <td className="px-4 sm:px-6 py-3.5 text-sm text-right font-mono font-semibold text-rose-600">
                        {m.total_stok_habis.toLocaleString("id-ID")}
                      </td>
                      <td className="px-4 sm:px-6 py-3.5 text-xs text-gray-600">
                        {formatTanggalWaktuJakarta(m.last_updated_at)}
                      </td>
                      <td className="px-4 sm:px-6 py-3.5 text-center">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectedMitraChange(String(m.id));
                            setViewMode("detail");
                            setCurrentPage(1);
                          }}
                          className="text-xs font-bold text-blue-600 hover:text-blue-800 hover:underline whitespace-nowrap"
                        >
                          Lihat Detail &rarr;
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td
                      colSpan={9}
                      className="px-6 py-12 text-center text-gray-500 text-sm"
                    >
                      Tidak ada mitra yang sesuai dengan pencarian.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>

        {/* PAGINASI */}
        {totalPages > 1 && (
          <div className="flex flex-col sm:flex-row justify-between items-center px-3 sm:px-4 py-3 bg-gray-50 border-t border-gray-200 gap-3">
            <span className="text-xs text-gray-500">
              Menampilkan halaman <b>{safePage}</b> dari <b>{totalPages}</b> (
              {activeRowsLength.toLocaleString("id-ID")} baris)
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
              {getPageNumbers().map((num) => (
                <button
                  type="button"
                  key={num}
                  onClick={() => setCurrentPage(num)}
                  className={`px-2.5 sm:px-3 py-1.5 border rounded text-xs font-semibold ${
                    safePage === num
                      ? "bg-blue-600 text-white border-blue-600"
                      : "bg-white text-gray-700 border-gray-300 hover:bg-gray-100"
                  }`}
                >
                  {num}
                </button>
              ))}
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