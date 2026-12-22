"use client";

import { useState, useEffect, useRef, FormEvent } from "react";

interface MitraOption {
  id_mitra: number;
  nama_mitra: string;
}

interface StokMitraItem {
  id: number;
  id_mitra: number;
  nama_mitra: string;
  nama_barang: string;
  jumlah_stok: number;
  updated_at?: string;
}

const ITEMS_PER_PAGE = 10;

export default function ListStokMitraSection() {
  // Daftar mitra hasil assignment bawahan SPV
  const [mitraOptions, setMitraOptions] = useState<MitraOption[]>([]);
  const [isLoadingMitra, setIsLoadingMitra] = useState(false);

  // Searchable dropdown filter
  const [mitraSearchInput, setMitraSearchInput] = useState("");
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [selectedMitraId, setSelectedMitraId] = useState<number | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Status tampilan awal ("Selamat datang di tampilan list stok mitra")
  const [hasSearched, setHasSearched] = useState(false);
  const [activeMitraId, setActiveMitraId] = useState<number | null>(null);

  // Data tabel stok mitra
  const [stokList, setStokList] = useState<StokMitraItem[]>([]);
  const [isLoadingStok, setIsLoadingStok] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);

  // Banner pesan
  const [feedbackMsg, setFeedbackMsg] = useState<{
    type: "" | "success" | "error";
    text: string;
  }>({ type: "", text: "" });

  // Modal Tambah / Edit
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingItem, setEditingItem] = useState<StokMitraItem | null>(null);
  const [formMitraId, setFormMitraId] = useState<string>("");
  const [formNamaBarang, setFormNamaBarang] = useState("");
  const [formJumlahStok, setFormJumlahStok] = useState("");
  const [isSubmittingForm, setIsSubmittingForm] = useState(false);
  const [formMsg, setFormMsg] = useState<{
    type: "" | "success" | "error";
    text: string;
  }>({ type: "", text: "" });

  // Modal Konfirmasi Hapus
  const [deletingItem, setDeletingItem] = useState<StokMitraItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Ambil daftar mitra yang di-assign ke bawahan SPV
  const fetchMitraOptions = async () => {
    setIsLoadingMitra(true);
    try {
      const res = await fetch("/api/spv/mitra-bawahan");
      const result = await res.json();
      if (res.ok && result.success) {
        setMitraOptions(result.data || []);
      } else {
        setFeedbackMsg({
          type: "error",
          text: result.message || "Gagal memuat daftar mitra bawahan.",
        });
      }
    } catch (error) {
      console.error("Gagal memuat mitra bawahan:", error);
      setFeedbackMsg({
        type: "error",
        text: "Terjadi kesalahan jaringan saat memuat daftar mitra.",
      });
    } finally {
      setIsLoadingMitra(false);
    }
  };

  useEffect(() => {
    fetchMitraOptions();
  }, []);

  // Tutup dropdown saat klik di luar area
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filteredMitraOptions = mitraOptions.filter((m) =>
    m.nama_mitra.toLowerCase().includes(mitraSearchInput.trim().toLowerCase())
  );

  // Ambil data stok untuk mitra terpilih
  const fetchStokByMitra = async (idMitra: number, resetPage = true) => {
    setIsLoadingStok(true);
    setFeedbackMsg({ type: "", text: "" });
    try {
      const res = await fetch(
        `/api/spv/stok-mitra?id_mitra=${encodeURIComponent(String(idMitra))}`
      );
      const result = await res.json();
      if (res.ok && result.success) {
        setStokList(result.data || []);
        setActiveMitraId(idMitra);
        setHasSearched(true);
        if (resetPage) setCurrentPage(1);
      } else {
        setStokList([]);
        setFeedbackMsg({
          type: "error",
          text: result.message || "Gagal memuat stok mitra.",
        });
      }
    } catch (error) {
      console.error("Gagal memuat stok mitra:", error);
      setFeedbackMsg({
        type: "error",
        text: "Terjadi kesalahan jaringan saat mengambil data stok.",
      });
    } finally {
      setIsLoadingStok(false);
    }
  };

  const handleSelectMitraOption = (mitra: MitraOption) => {
    setSelectedMitraId(mitra.id_mitra);
    setMitraSearchInput(mitra.nama_mitra);
    setIsDropdownOpen(false);
    setFeedbackMsg({ type: "", text: "" });
  };

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    setIsDropdownOpen(false);

    let targetId = selectedMitraId;

    // Jika user mengetik nama persis tanpa mengklik opsi dropdown
    if (!targetId && mitraSearchInput.trim()) {
      const exactMatch = mitraOptions.find(
        (m) =>
          m.nama_mitra.trim().toLowerCase() ===
          mitraSearchInput.trim().toLowerCase()
      );
      if (exactMatch) {
        targetId = exactMatch.id_mitra;
        setSelectedMitraId(exactMatch.id_mitra);
        setMitraSearchInput(exactMatch.nama_mitra);
      }
    }

    if (!targetId) {
      setFeedbackMsg({
        type: "error",
        text: "Silakan pilih nama mitra dari daftar dropdown terlebih dahulu.",
      });
      return;
    }

    fetchStokByMitra(targetId, true);
  };

  // Buka modal Add
  const handleOpenAddModal = () => {
    setEditingItem(null);
    setFormMitraId(
      activeMitraId
        ? String(activeMitraId)
        : selectedMitraId
        ? String(selectedMitraId)
        : mitraOptions[0]
        ? String(mitraOptions[0].id_mitra)
        : ""
    );
    setFormNamaBarang("");
    setFormJumlahStok("");
    setFormMsg({ type: "", text: "" });
    setShowFormModal(true);
  };

  // Buka modal Edit
  const handleOpenEditModal = (item: StokMitraItem) => {
    setEditingItem(item);
    setFormMitraId(String(item.id_mitra));
    setFormNamaBarang(item.nama_barang);
    setFormJumlahStok(String(item.jumlah_stok));
    setFormMsg({ type: "", text: "" });
    setShowFormModal(true);
  };

  // Submit Add / Edit
  const handleSubmitForm = async (e: FormEvent) => {
    e.preventDefault();
    setFormMsg({ type: "", text: "" });

    const idMitraNum = Number(formMitraId);
    const stokNum = Number(formJumlahStok);

    if (!idMitraNum) {
      setFormMsg({ type: "error", text: "Silakan pilih mitra terlebih dahulu." });
      return;
    }
    if (!formNamaBarang.trim()) {
      setFormMsg({ type: "error", text: "Nama barang wajib diisi." });
      return;
    }
    if (
      formJumlahStok.trim() === "" ||
      !Number.isInteger(stokNum) ||
      stokNum < 0
    ) {
      setFormMsg({
        type: "error",
        text: "Jumlah stok harus berupa bilangan bulat minimal 0.",
      });
      return;
    }

    setIsSubmittingForm(true);
    try {
      const url = editingItem
        ? `/api/spv/stok-mitra/${editingItem.id}`
        : "/api/spv/stok-mitra";
      const method = editingItem ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id_mitra: idMitraNum,
          nama_barang: formNamaBarang.trim(),
          jumlah_stok: stokNum,
        }),
      });

      const result = await res.json();
      if (res.ok && result.success) {
        const matchedMitra = mitraOptions.find(
          (m) => m.id_mitra === idMitraNum
        );
        if (matchedMitra) {
          setSelectedMitraId(matchedMitra.id_mitra);
          setMitraSearchInput(matchedMitra.nama_mitra);
        }

        setShowFormModal(false);
        await fetchStokByMitra(idMitraNum, !editingItem);
        setFeedbackMsg({
          type: "success",
          text:
            result.message ||
            (editingItem
              ? "Data stok berhasil diperbarui."
              : "Data stok berhasil ditambahkan."),
        });
      } else {
        setFormMsg({
          type: "error",
          text: result.message || "Gagal menyimpan data stok.",
        });
      }
    } catch (error) {
      console.error("Gagal menyimpan stok mitra:", error);
      setFormMsg({
        type: "error",
        text: "Terjadi kesalahan jaringan saat menyimpan data.",
      });
    } finally {
      setIsSubmittingForm(false);
    }
  };

  // Konfirmasi Hapus
  const handleConfirmDelete = async () => {
    if (!deletingItem) return;

    setIsDeleting(true);
    try {
      const res = await fetch(`/api/spv/stok-mitra/${deletingItem.id}`, {
        method: "DELETE",
      });
      const result = await res.json();

      if (res.ok && result.success) {
        setDeletingItem(null);
        const updatedList = stokList.filter((s) => s.id !== deletingItem.id);
        setStokList(updatedList);

        const maxPageAfterDelete = Math.max(
          1,
          Math.ceil(updatedList.length / ITEMS_PER_PAGE)
        );
        if (currentPage > maxPageAfterDelete) {
          setCurrentPage(maxPageAfterDelete);
        }

        setFeedbackMsg({
          type: "success",
          text: result.message || "Data stok mitra berhasil dihapus.",
        });
      } else {
        setFeedbackMsg({
          type: "error",
          text: result.message || "Gagal menghapus data stok.",
        });
        setDeletingItem(null);
      }
    } catch (error) {
      console.error("Gagal menghapus stok mitra:", error);
      setFeedbackMsg({
        type: "error",
        text: "Terjadi kesalahan jaringan saat menghapus data.",
      });
      setDeletingItem(null);
    } finally {
      setIsDeleting(false);
    }
  };

  // Pagination logic
  const totalPages = Math.max(1, Math.ceil(stokList.length / ITEMS_PER_PAGE));
  const indexOfLast = currentPage * ITEMS_PER_PAGE;
  const indexOfFirst = indexOfLast - ITEMS_PER_PAGE;
  const currentRows = stokList.slice(indexOfFirst, indexOfLast);

  const activeMitraName =
    mitraOptions.find((m) => m.id_mitra === activeMitraId)?.nama_mitra || "";

  const getPageNumbers = () => {
    const pages: number[] = [];
    let startPage = Math.max(1, currentPage - 2);
    let endPage = Math.min(totalPages, currentPage + 2);
    if (currentPage <= 3) endPage = Math.min(5, totalPages);
    else if (currentPage >= totalPages - 2)
      startPage = Math.max(1, totalPages - 4);
    for (let i = startPage; i <= endPage; i++) pages.push(i);
    return pages;
  };

  return (
    <div className="space-y-6">
      {/* PANEL HEADER & FILTER SEARCHABLE MITRA */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-gray-100 pb-4">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-gray-800 flex items-center gap-2">
              📦 List Stok Mitra
            </h2>
            <p className="text-xs text-gray-500 mt-1">
              Cari mitra yang di-assign kepada bawahan Anda untuk melihat,
              menambah, mengubah, atau menghapus data stok barang.
            </p>
          </div>

          <button
            type="button"
            onClick={handleOpenAddModal}
            disabled={mitraOptions.length === 0}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-green-600 hover:bg-green-700 text-white text-xs sm:text-sm font-bold px-5 py-2.5 rounded-lg shadow-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
          >
            ➕ Add Stok Mitra
          </button>
        </div>

        {/* BARIS DROPDOWN SEARCHABLE + TOMBOL SEARCH */}
        <form
          onSubmit={handleSearch}
          className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
        >
          <div className="relative flex-1" ref={dropdownRef}>
            <div className="relative flex items-center">
              <input
                type="text"
                value={mitraSearchInput}
                onFocus={() => setIsDropdownOpen(true)}
                onChange={(e) => {
                  setMitraSearchInput(e.target.value);
                  setSelectedMitraId(null);
                  setIsDropdownOpen(true);
                }}
                placeholder={
                  isLoadingMitra
                    ? "Memuat daftar mitra bawahan..."
                    : "Cari / pilih nama mitra bawahan..."
                }
                disabled={isLoadingMitra}
                className="w-full border border-gray-300 rounded-lg py-2.5 pl-3.5 pr-16 text-base md:text-sm text-gray-900 placeholder:text-gray-400 bg-gray-50 focus:bg-white focus:ring-2 focus:ring-green-500 outline-none transition-colors"
                aria-label="Cari Nama Mitra"
              />

              {mitraSearchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setMitraSearchInput("");
                    setSelectedMitraId(null);
                    setIsDropdownOpen(true);
                  }}
                  className="absolute right-9 text-gray-400 hover:text-gray-700 text-sm px-1"
                  title="Hapus pilihan"
                >
                  ✕
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsDropdownOpen((prev) => !prev)}
                className="absolute right-2.5 text-gray-500 hover:text-gray-800 px-1"
                aria-label="Buka daftar mitra"
              >
                <svg
                  className={`w-4 h-4 transition-transform ${
                    isDropdownOpen ? "rotate-180" : ""
                  }`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M19 9l-7 7-7-7"
                  />
                </svg>
              </button>
            </div>

            {isDropdownOpen && (
              <div className="absolute left-0 right-0 mt-1.5 bg-white border border-gray-200 rounded-xl shadow-lg z-30 max-h-60 overflow-y-auto divide-y divide-gray-100">
                {isLoadingMitra ? (
                  <div className="p-3.5 text-xs text-gray-500 text-center">
                    Memuat data mitra...
                  </div>
                ) : filteredMitraOptions.length > 0 ? (
                  filteredMitraOptions.map((mitra) => {
                    const isSelected = selectedMitraId === mitra.id_mitra;
                    return (
                      <button
                        key={mitra.id_mitra}
                        type="button"
                        onClick={() => handleSelectMitraOption(mitra)}
                        className={`w-full text-left px-4 py-2.5 text-sm transition-colors flex items-center justify-between ${
                          isSelected
                            ? "bg-green-50 text-green-800 font-bold"
                            : "text-gray-800 hover:bg-gray-50"
                        }`}
                      >
                        <span className="truncate">{mitra.nama_mitra}</span>
                        {isSelected && (
                          <span className="text-green-600 text-xs font-bold ml-2 shrink-0">
                            ✓
                          </span>
                        )}
                      </button>
                    );
                  })
                ) : (
                  <div className="p-3.5 text-xs text-gray-500 text-center">
                    {mitraOptions.length === 0
                      ? "Belum ada mitra yang di-assign ke bawahan Anda."
                      : "Nama mitra tidak ditemukan."}
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={isLoadingStok || isLoadingMitra}
            className="w-full sm:w-auto bg-gray-900 hover:bg-gray-800 text-white font-bold px-6 py-2.5 rounded-lg text-sm shadow-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
          >
            {isLoadingStok ? "Mencari..." : "🔍 Search"}
          </button>
        </form>

        {feedbackMsg.text && (
          <div
            className={`p-3.5 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-between gap-2 ${
              feedbackMsg.type === "success"
                ? "bg-green-50 text-green-700 border border-green-200"
                : "bg-red-50 text-red-700 border border-red-200"
            }`}
          >
            <span>
              {feedbackMsg.type === "success" ? "✅" : "⚠️"}{" "}
              {feedbackMsg.text}
            </span>
            <button
              type="button"
              onClick={() => setFeedbackMsg({ type: "", text: "" })}
              className="text-xs opacity-70 hover:opacity-100 px-1"
            >
              ✕
            </button>
          </div>
        )}
      </div>

      {/* TAMPILAN AWAL (SEBELUM SEARCH) vs TABEL STOK MITRA */}
      {!hasSearched ? (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-10 sm:p-16 text-center">
          <div className="max-w-md mx-auto space-y-3">
            <span className="text-4xl sm:text-5xl block">📦</span>
            <h3 className="text-lg sm:text-xl font-bold text-gray-800">
              Selamat datang di tampilan list stok mitra
            </h3>
            <p className="text-xs sm:text-sm text-gray-500 leading-relaxed">
              Pilih nama mitra yang di-assign ke bawahan Anda pada kolom
              pencarian di atas, lalu klik <b>Search</b> untuk menampilkan
              daftar stok barang.
            </p>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
          <div className="bg-gray-900 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              📋 Data Stok: {activeMitraName || "Mitra Terpilih"}
            </h3>
            <span className="text-xs text-gray-300 font-medium">
              Total: <b>{stokList.length}</b> jenis barang
            </span>
          </div>

          <div className="w-full overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 text-gray-700 border-b border-gray-200 text-xs uppercase tracking-wider whitespace-nowrap">
                  <th className="px-4 sm:px-6 py-3.5 sm:py-4 font-bold">No</th>
                  <th className="px-4 sm:px-6 py-3.5 sm:py-4 font-bold">
                    Nama Mitra
                  </th>
                  <th className="px-4 sm:px-6 py-3.5 sm:py-4 font-bold">
                    Nama Barang
                  </th>
                  <th className="px-4 sm:px-6 py-3.5 sm:py-4 font-bold text-right">
                    Jmlh Stok
                  </th>
                  <th className="px-4 sm:px-6 py-3.5 sm:py-4 font-bold text-center">
                    Aksi
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-gray-800 whitespace-nowrap">
                {isLoadingStok ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-6 py-10 text-center text-gray-500 animate-pulse text-sm"
                    >
                      Memuat data stok mitra...
                    </td>
                  </tr>
                ) : currentRows.length > 0 ? (
                  currentRows.map((item, idx) => (
                    <tr
                      key={item.id}
                      className="hover:bg-green-50/50 transition-colors"
                    >
                      <td className="px-4 sm:px-6 py-3.5 sm:py-4 text-sm text-gray-500">
                        {indexOfFirst + idx + 1}
                      </td>
                      <td className="px-4 sm:px-6 py-3.5 sm:py-4 text-sm font-semibold text-gray-900">
                        {item.nama_mitra}
                      </td>
                      <td className="px-4 sm:px-6 py-3.5 sm:py-4 text-sm font-medium text-gray-800">
                        {item.nama_barang}
                      </td>
                      <td className="px-4 sm:px-6 py-3.5 sm:py-4 text-sm text-right font-mono font-bold text-green-700">
                        {item.jumlah_stok.toLocaleString("id-ID")}
                      </td>
                      <td className="px-4 sm:px-6 py-3.5 sm:py-4 text-center">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenEditModal(item)}
                            className="bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg shadow-xs transition-colors"
                          >
                            ✏️ Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingItem(item)}
                            className="bg-red-600 hover:bg-red-700 text-white text-xs font-bold px-3 py-1.5 rounded-lg shadow-xs transition-colors"
                          >
                            🗑️ Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-6 py-10 text-center text-gray-500 text-sm whitespace-normal"
                    >
                      Belum ada data stok barang untuk mitra ini. Klik tombol{" "}
                      <b>Add Stok Mitra</b> untuk menambahkan.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex flex-col sm:flex-row justify-between items-center px-3 sm:px-4 py-3 bg-gray-50 border-t border-gray-200 gap-3">
              <span className="text-xs text-gray-500">
                Menampilkan halaman <b>{currentPage}</b> dari{" "}
                <b>{totalPages}</b>
              </span>
              <div className="flex flex-wrap items-center justify-center gap-1">
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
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
                      currentPage === num
                        ? "bg-green-600 text-white border-green-600"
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
                  disabled={currentPage === totalPages}
                  className="px-2.5 sm:px-3 py-1.5 bg-white border border-gray-300 rounded text-xs font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-50"
                >
                  Next &rarr;
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODAL TAMBAH / EDIT STOK MITRA */}
      {showFormModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full overflow-hidden flex flex-col max-h-[90dvh]">
            <div className="bg-gray-900 text-white p-4 sm:p-5 flex justify-between items-center shrink-0">
              <h3 className="text-base sm:text-lg font-bold">
                {editingItem ? "✏️ Edit Stok Mitra" : "➕ Tambah Stok Mitra"}
              </h3>
              <button
                type="button"
                onClick={() => setShowFormModal(false)}
                className="text-gray-400 hover:text-white text-xl font-bold px-1"
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={handleSubmitForm}
              className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1"
            >
              {formMsg.text && (
                <div
                  className={`p-3 rounded-lg text-xs font-semibold ${
                    formMsg.type === "error"
                      ? "bg-red-50 text-red-700 border border-red-200"
                      : "bg-green-50 text-green-700 border border-green-200"
                  }`}
                >
                  ⚠️ {formMsg.text}
                </div>
              )}

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                  Nama Mitra <span className="text-red-500">*</span>
                </label>
                <select
                  required
                  value={formMitraId}
                  onChange={(e) => setFormMitraId(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg p-2.5 text-base md:text-sm text-gray-900 bg-gray-50 focus:bg-white focus:ring-2 focus:ring-green-500 outline-none"
                >
                  <option value="">-- Pilih Mitra --</option>
                  {mitraOptions.map((m) => (
                    <option key={m.id_mitra} value={String(m.id_mitra)}>
                      {m.nama_mitra}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                  Nama Barang <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formNamaBarang}
                  onChange={(e) => setFormNamaBarang(e.target.value)}
                  placeholder="Contoh: Kabel Fiber Optik"
                  className="w-full border border-gray-300 rounded-lg p-2.5 text-base md:text-sm text-gray-900 placeholder:text-gray-400 bg-gray-50 focus:bg-white focus:ring-2 focus:ring-green-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                  Jumlah Stok <span className="text-red-500">*</span>
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  step={1}
                  value={formJumlahStok}
                  onChange={(e) => setFormJumlahStok(e.target.value)}
                  placeholder="0"
                  className="w-full border border-gray-300 rounded-lg p-2.5 text-base md:text-sm text-gray-900 placeholder:text-gray-400 bg-gray-50 focus:bg-white focus:ring-2 focus:ring-green-500 outline-none"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setShowFormModal(false)}
                  className="w-full sm:w-auto px-4 py-2.5 text-xs font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingForm}
                  className="w-full sm:w-auto px-6 py-2.5 text-xs font-bold text-white bg-green-600 hover:bg-green-700 rounded-lg shadow-sm disabled:opacity-50"
                >
                  {isSubmittingForm
                    ? "Menyimpan..."
                    : editingItem
                    ? "Simpan Perubahan"
                    : "Tambah Stok"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL KONFIRMASI HAPUS */}
      {deletingItem && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-sm w-full overflow-hidden">
            <div className="bg-red-600 text-white p-4 flex justify-between items-center">
              <h3 className="text-base font-bold">🗑️ Konfirmasi Hapus</h3>
              <button
                type="button"
                onClick={() => setDeletingItem(null)}
                className="text-white/80 hover:text-white text-lg font-bold px-1"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-4 text-sm text-gray-700">
              <p>
                Apakah Anda yakin ingin menghapus stok{" "}
                <b>{deletingItem.nama_barang}</b> milik mitra{" "}
                <b>{deletingItem.nama_mitra}</b>?
              </p>
              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeletingItem(null)}
                  disabled={isDeleting}
                  className="w-full sm:w-auto px-4 py-2 text-xs font-bold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  disabled={isDeleting}
                  className="w-full sm:w-auto px-4 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-lg disabled:opacity-50"
                >
                  {isDeleting ? "Menghapus..." : "Ya, Hapus"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}