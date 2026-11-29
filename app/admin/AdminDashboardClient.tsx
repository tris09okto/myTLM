'use client'

import { useState, useEffect, useRef } from 'react';
import { signOut } from 'next-auth/react';
import * as XLSX from "xlsx";

// --- INTERFACES ---
export interface DataLeader {
  id: number;
  nama_leader: string;
  kanwil: string;
  area: string;
  penempatan: string;
}

export interface MasterPegawai {
  id: number;
  nama: string;
  nik: string;
  kanwil: string;
  area: string;
  penempatan: string;
  leader: string;
  email: string;
  nowa: string;
  jenis_pegawai: string;
  estimasi?: number | string;
}

export interface MasterWilayahItem {
  kanwil: string;
  area: string;
  penempatan: string;
}

export interface PegawaiSingkat {
  nama: string;
  nik: string;
}

// Interface untuk Kotak Masuk Umum (Direktur / HRD / MO)
export interface PesanMasuk {
  id: number;
  pengirim_role: string;
  penerima_nik: string;
  tipe_pesan: string;
  konten: string;
  file_lampiran?: string;
  file_sanggahan?: string;
  tanggapan_direktur?: string;
  created_at: string;
  is_read: number;
}

// Interface untuk Jumlah Non-Fronting (opsional / kompatibilitas)
export interface NonFrontingCounts {
  obCs: number;
  security: number;
  driver: number;
  teknisi: number;
  gondola: number;
}

// Interface Daftar Unit Kerja Dinamis (dari tabel data_non_fronting)
export interface UnitKerjaItem {
  unit_kerja: string;
  total: number;
}

// Interface Data Lengkap Pegawai Non-Fronting
export interface NonFrontingPegawai {
  id: number;
  id_mitra: number | null;
  nama: string;
  nik: string;
  unit_kerja: string;
  jenis_kelamin: string;
  area_penempatan: string;
  alamat_area_penempatan: string;
  status_pernikahan: string;
  golongan_darah: string | null;
  masa_kerja: string;
  tanggal_mulai_kerja: string | null;
  masa_kontrak: string | null;
  jabatan: string;
  domisili: string;
  email: string;
  tempat_lahir: string;
  tanggal_lahir: string;
  no_whatsapp: string;
  pas_foto: string;
  surat_tugas: string;
  username: string;
  supervisor: string | null;
  tag_lokasi: string | null;
  last_login_at: string | null;
  status: 'AKTIF' | 'NON-AKTIF';
  created_at: string;
}

export interface AdminDashboardProps {
  areaList: string[];
  frontingCount: number;
  dataLeaders: DataLeader[];
  masterWilayah: MasterWilayahItem[];
  dataJabatan: string[];
  listPegawai: PegawaiSingkat[];
  loggedInJabatan: string;
  nonFrontingCounts?: NonFrontingCounts;
  unitKerjaList?: UnitKerjaItem[];
  mitraList?: string[];
}

type ActiveViewType =
  | 'dashboard'
  | 'search-leader'
  | 'search-fronting'
  | 'search-kanwil-garapan'
  | 'non-fronting'
  | 'pesan'
  | 'kotak-masuk'
  | 'rekap-absen';

const AnimatedNumber = ({ endValue }: { endValue: number }) => {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let start = 0;
    const duration = 1500;
    const increment = endValue / (duration / 16);
    const timer = setInterval(() => {
      start += increment;
      if (start >= endValue) {
        setCount(endValue);
        clearInterval(timer);
      } else {
        setCount(Math.floor(start));
      }
    }, 16);
    return () => clearInterval(timer);
  }, [endValue]);
  return <span>{count}</span>;
};

export default function AdminDashboardClient({ 
  areaList = [], 
  frontingCount = 0, 
  dataLeaders = [],
  masterWilayah = [],
  dataJabatan = [],
  listPegawai = [],
  loggedInJabatan = 'admin',
  unitKerjaList = [],
  mitraList = []
}: AdminDashboardProps) {
  const [userRole, setUserRole] = useState(loggedInJabatan);

  useEffect(() => {
    setUserRole(loggedInJabatan);
  }, [loggedInJabatan]);

  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);

  const [activeView, setActiveView] = useState<ActiveViewType>('dashboard');

  // Tutup dropdown saat klik di luar header
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) {
        setOpenDropdown(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // State Pencarian Leader
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLeader, setSelectedLeader] = useState<DataLeader | null>(null);
  const [frontingResults, setFrontingResults] = useState<MasterPegawai[] | null>(null);
  const [showAutocomplete, setShowAutocomplete] = useState(false);
  
  // State Multi-Filter Fronting
  const [searchKanwil, setSearchKanwil] = useState('');
  const [searchArea, setSearchArea] = useState('');
  const [searchPenempatan, setSearchPenempatan] = useState('');
  const [multiFilterResults, setMultiFilterResults] = useState<MasterPegawai[] | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // Sub-Menu Kanwil Garapan
  const [selectedKanwilGarapan, setSelectedKanwilGarapan] = useState('');
  const [leaderResults, setLeaderResults] = useState<DataLeader[] | null>(null);

  // --- STATE MENU & STATISTIK PEGAWAI NON-FRONTING PER UNIT KERJA TERKINI ---
  const [unitsNonFronting, setUnitsNonFronting] = useState<UnitKerjaItem[]>(unitKerjaList);
  const [isLoadingUnits, setIsLoadingUnits] = useState<boolean>(unitKerjaList.length === 0);
  const [selectedUnitKerja, setSelectedUnitKerja] = useState<string>('ALL');
  const [filterAreaNf, setFilterAreaNf] = useState<string>('');
  const [filterStatusNf, setFilterStatusNf] = useState<string>('AKTIF');
  const [searchNfQuery, setSearchNfQuery] = useState<string>('');
  const [nonFrontingResults, setNonFrontingResults] = useState<NonFrontingPegawai[]>([]);
  const [isLoadingNf, setIsLoadingNf] = useState<boolean>(false);
  const [selectedDetailNf, setSelectedDetailNf] = useState<NonFrontingPegawai | null>(null);

  useEffect(() => {
    if (unitKerjaList.length > 0) {
      setUnitsNonFronting(unitKerjaList);
      setIsLoadingUnits(false);
    }
  }, [unitKerjaList]);

  // Sinkronkan daftar unit_kerja & jumlah pegawainya dari tabel data_non_fronting
  useEffect(() => {
    const loadUnits = async () => {
      try {
        const res = await fetch('/api/get-non-fronting?mode=units');
        const json = await res.json();
        if (json.success && Array.isArray(json.units)) {
          setUnitsNonFronting(json.units);
        }
      } catch (error) {
        console.error('Gagal memuat daftar unit kerja:', error);
      } finally {
        setIsLoadingUnits(false);
      }
    };
    loadUnits();
  }, []);

  const fetchNonFrontingByUnit = async (
    unitParam: string,
    areaParam = filterAreaNf,
    statusParam = filterStatusNf,
    searchParam = searchNfQuery
  ) => {
    setIsLoadingNf(true);
    try {
      const params = new URLSearchParams();
      if (unitParam && unitParam !== 'ALL') params.append('unit_kerja', unitParam);
      if (areaParam.trim()) params.append('area', areaParam.trim());
      if (statusParam && statusParam !== 'ALL') params.append('status', statusParam);
      if (searchParam.trim()) params.append('search', searchParam.trim());

      const res = await fetch(`/api/get-non-fronting?${params.toString()}`);
      const json = await res.json();
      if (json.success) {
        setNonFrontingResults(json.data || []);
        if (Array.isArray(json.units)) {
          setUnitsNonFronting(json.units);
        }
      }
    } catch (error) {
      console.error('Gagal mengambil data pegawai non-fronting:', error);
      alert('Terjadi kesalahan saat memuat data unit kerja.');
    } finally {
      setIsLoadingNf(false);
    }
  };

  const handleSelectUnitKerjaMenu = (unitName: string) => {
    setSelectedUnitKerja(unitName);
    setFilterAreaNf('');
    setFilterStatusNf('AKTIF');
    setSearchNfQuery('');
    setSelectedDetailNf(null);
    setActiveView('non-fronting');
    setOpenDropdown(null);
    setIsMobileMenuOpen(false);
    fetchNonFrontingByUnit(unitName, '', 'AKTIF', '');
  };

  const handleExportNonFrontingExcel = () => {
    if (nonFrontingResults.length === 0) return;

    const formatted = nonFrontingResults.map((p, idx) => ({
      No: idx + 1,
      NIK: p.nik,
      Nama: p.nama,
      'Unit Kerja': p.unit_kerja || '-',
      Jabatan: p.jabatan,
      'Area Penempatan': p.area_penempatan,
      'Alamat Penempatan': p.alamat_area_penempatan,
      Supervisor: p.supervisor || '-',
      'Jenis Kelamin': p.jenis_kelamin,
      'No. WhatsApp': p.no_whatsapp,
      Email: p.email,
      Domisili: p.domisili,
      'Tanggal Mulai Kerja': p.tanggal_mulai_kerja || '-',
      'Masa Kerja': p.masa_kerja,
      'Masa Kontrak': p.masa_kontrak || '-',
      Status: p.status,
    }));

    const ws = XLSX.utils.json_to_sheet(formatted);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Pegawai Non-Fronting');
    const safeName =
      selectedUnitKerja === 'ALL'
        ? 'Semua_Unit_Kerja'
        : selectedUnitKerja.replace(/[^a-zA-Z0-9_-]/g, '_');
    XLSX.writeFile(wb, `Data_Pegawai_${safeName}.xlsx`);
  };

  // --- STATE UNTUK MENU PESAN ---
  const [pesanTujuan, setPesanTujuan] = useState('');
  const [pesanTipe, setPesanTipe] = useState('Pesan Umum');
  const [pesanKonten, setPesanKonten] = useState('');
  const [pesanLampiran, setPesanLampiran] = useState<File | null>(null);
  const [isSending, setIsSending] = useState(false);

  // Ref untuk mengontrol elemen file input kirim pesan & balas pesan
  const fileKirimPesanRef = useRef<HTMLInputElement>(null);
  const fileBalasPesanRef = useRef<HTMLInputElement>(null);

  // --- STATE KOTAK MASUK (UNTUK DIREKTUR, HRD, MO, DLL) ---
  const [listPesanMasuk, setListPesanMasuk] = useState<PesanMasuk[]>([]);
  const [selectedPesan, setSelectedPesan] = useState<PesanMasuk | null>(null);
  const [tanggapanText, setTanggapanText] = useState('');
  const [fileSanggahan, setFileSanggahan] = useState<File | null>(null);
  const [isSubmittingTanggapan, setIsSubmittingTanggapan] = useState(false);

  const [absenBulan, setAbsenBulan] = useState(new Date().toISOString().slice(0, 7));
  const [isExportingAbsen, setIsExportingAbsen] = useState(false);

  // --- STATE TAMBAHAN UNTUK THREAD HISTORY KOTAK MASUK ---
  const [conversationHistory, setConversationHistory] = useState<PesanMasuk[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  const [isLoadingPreviewIzin, setIsLoadingPreviewIzin] = useState(false);
  const [previewIzinList, setPreviewIzinList] = useState<any[]>([]);

  const fetchPreviewAbsenDanIzin = async (bulanParam: string) => {
    if (!bulanParam) return;
    setIsLoadingPreviewIzin(true);
    try {
      const res = await fetch(`/api/pegawai/absen-export?bulan=${bulanParam}`);
      const result = await res.json();
      if (result.success) {
        setPreviewIzinList(result.izinList || []);
      } else {
        setPreviewIzinList([]);
      }
    } catch (error) {
      console.error("Gagal memuat preview pengajuan izin:", error);
    } finally {
      setIsLoadingPreviewIzin(false);
    }
  };

  useEffect(() => {
    if (activeView === "rekap-absen" && userRole?.toLowerCase() === "hrd") {
      fetchPreviewAbsenDanIzin(absenBulan);
    }
  }, [activeView, absenBulan, userRole]);

  const handleDownloadAbsen = async () => {
    if (!absenBulan) return;
    setIsExportingAbsen(true);

    try {
      const res = await fetch(`/api/pegawai/absen-export?bulan=${absenBulan}`);
      const result = await res.json();

      const hasAbsen = result.success && Array.isArray(result.data) && result.data.length > 0;
      const hasIzin = result.success && Array.isArray(result.izinList) && result.izinList.length > 0;

      if (hasAbsen || hasIzin) {
        const wb = XLSX.utils.book_new();

        // Sheet 1: Gabungan Absensi Harian + Izin Disetujui
        const wsHarian = XLSX.utils.json_to_sheet(
          hasAbsen
            ? result.data
            : [{ Info: "Tidak ada log absensi harian pada bulan ini." }]
        );
        XLSX.utils.book_append_sheet(wb, wsHarian, "Rekap Absensi Harian");

        // Sheet 2: Data Lengkap dari Tabel pengajuan_izin
        const wsIzin = XLSX.utils.json_to_sheet(
          hasIzin
            ? result.izinList
            : [{ Info: "Tidak ada pengajuan izin pada bulan ini." }]
        );
        XLSX.utils.book_append_sheet(wb, wsIzin, "Data Pengajuan Izin");

        // Sheet 3: Ringkasan Kehadiran & Izin per Pegawai
        if (Array.isArray(result.ringkasan) && result.ringkasan.length > 0) {
          const wsRingkasan = XLSX.utils.json_to_sheet(result.ringkasan);
          XLSX.utils.book_append_sheet(wb, wsRingkasan, "Ringkasan Pegawai");
        }

        XLSX.writeFile(wb, `Rekap_Absensi_dan_Izin_${absenBulan}.xlsx`);
      } else {
        alert("Tidak ada data absensi maupun pengajuan izin pada bulan tersebut.");
      }
    } catch (error) {
      alert("Gagal mengunduh file.");
    } finally {
      setIsExportingAbsen(false);
    }
  };

  const handleOpenPesan = async (pesan: PesanMasuk) => {
    setSelectedPesan(pesan);
    setIsLoadingHistory(true);

    if (pesan.is_read === 0) {
      try {
        await fetch('/api/kirim-pesan/read', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: pesan.id })
        });
        setListPesanMasuk(listPesanMasuk.map(item => item.id === pesan.id ? { ...item, is_read: 1 } : item));
      } catch (error) {
        console.error("Gagal menandai pesan dibaca", error);
      }
    }

    try {
      const pihakLain = pesan.pengirim_role;
      const res = await fetch(`/api/kirim-pesan/history?pihak1=${encodeURIComponent(userRole)}&pihak2=${encodeURIComponent(pihakLain)}`);
      const data = await res.json();
      if (data.success) {
        setConversationHistory(data.data);
      }
    } catch (error) {
      console.error("Gagal memuat history percakapan", error);
    } finally {
      setIsLoadingHistory(false);
    }
  };

  // Fungsi untuk pindah menu sekaligus membersihkan seluruh state pencarian/filter
  const handleViewChange = (newView: ActiveViewType) => {
    setSearchQuery('');
    setSelectedLeader(null);
    setFrontingResults(null);
    setShowAutocomplete(false);
    setSearchKanwil('');
    setSearchArea('');
    setSearchPenempatan('');
    setMultiFilterResults(null);
    setSelectedKanwilGarapan('');
    setLeaderResults(null);
    setSelectedDetailNf(null);
    setSelectedPesan(null);
    setTanggapanText('');
    setFileSanggahan(null);
    
    setActiveView(newView);
    setOpenDropdown(null);
    setIsMobileMenuOpen(false);
  };

  // Fetch Kotak Masuk otomatis berdasarkan role yang sedang aktif
  useEffect(() => {
    fetchKotakMasuk();
  }, [userRole]);

  const fetchKotakMasuk = async () => {
    try {
      const res = await fetch('/api/kirim-pesan/inbox');
      const data = await res.json();
      if (data.success) {
        setListPesanMasuk(data.data);
      }
    } catch (error) {
      console.error("Gagal mengambil kotak masuk", error);
    }
  };

  // --- LOGIKA CASCADING DROPDOWN ---
  const listKanwil = Array.from(new Set(masterWilayah.map(item => item.kanwil)));

  const listArea = Array.from(
    new Set(
      masterWilayah
        .filter(item => !searchKanwil || item.kanwil === searchKanwil)
        .map(item => item.area)
    )
  );

  const listPenempatan = Array.from(
    new Set(
      masterWilayah
        .filter(item => 
          (!searchKanwil || item.kanwil === searchKanwil) && 
          (!searchArea || item.area === searchArea)
        )
        .map(item => item.penempatan)
    )
  );

  const parseJsonString = (str: any): string[] => {
    if (!str) return [];
    if (typeof str !== 'string') {
      try {
        return [String(str)];
      } catch (e) {
        return [];
      }
    }
    try {
      const parsed = JSON.parse(str);
      if (Array.isArray(parsed)) return parsed.map(item => String(item));
      return [str];
    } catch (e) {
      return [str.replace(/[\[\]"]/g, '').trim()];
    }
  };

  const listKanwilGarapan = Array.from(
    new Set(
      dataLeaders.flatMap(leader => parseJsonString(leader.kanwil))
    )
  ).filter(Boolean).sort();

  // --- GABUNGAN MITRA BAWAAN & NAMA MITRA AKTIF DARI TABEL mitra ---
  const defaultMitraList = ['PT. TRAYA LANGGENG MANDIRI', 'PT PEGADAIAN'];
  const combinedMitraList = Array.from(
    new Map(
      [...defaultMitraList, ...mitraList]
        .map((m) => m.trim())
        .filter(Boolean)
        .map((m) => [m.toLowerCase().replace(/\./g, ''), m])
    ).values()
  );

  // --- DATA JUMLAH PEGAWAI DINAMIS (FRONTING + UNIT KERJA TERKINI DI MYTLM) ---
  const unitColors = [
    'bg-green-500',
    'bg-yellow-500',
    'bg-purple-500',
    'bg-red-500',
    'bg-indigo-500',
    'bg-teal-500',
    'bg-orange-500',
    'bg-pink-500',
  ];

  const rawPegawaiData = [
    {
      divisi: 'Fronting',
      jumlah: Number(frontingCount) || 0,
      color: 'bg-blue-500',
      unitKey: null as string | null,
    },
    ...unitsNonFronting.map((u, idx) => ({
      divisi: u.unit_kerja,
      jumlah: Number(u.total) || 0,
      color: unitColors[idx % unitColors.length],
      unitKey: u.unit_kerja,
    })),
  ];

  const maxPegawaiCount = Math.max(...rawPegawaiData.map((d) => d.jumlah), 10);
  const dynamicBarMax = Math.ceil(maxPegawaiCount * 1.25);

  const pegawaiData = rawPegawaiData.map((item) => ({
    ...item,
    max: dynamicBarMax,
  }));

  const totalSeluruhPegawai = pegawaiData.reduce((acc, cur) => acc + cur.jumlah, 0);

  const toggleDropdown = (menuName: string) => {
    setOpenDropdown(openDropdown === menuName ? null : menuName);
  };

  const filteredLeaders = dataLeaders.filter(leader => 
    leader.nama_leader.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleSearchByLeader = async () => {
    if (!selectedLeader) {
      alert('Silahkan pilih leader terlebih dahulu!');
      return;
    }
    setIsLoading(true);
    try {
      const response = await fetch(`/api/get-fronting?leaderName=${encodeURIComponent(selectedLeader.nama_leader)}`);
      if (!response.ok) throw new Error('Gagal mengambil data');
      const data: MasterPegawai[] = await response.json();
      setFrontingResults(data);
    } catch (error) {
      console.error(error);
      alert('Terjadi kesalahan saat mengambil data.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleMultiFilterSearch = async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (searchKanwil) params.append('kanwil', searchKanwil);
      if (searchArea) params.append('area', searchArea);
      if (searchPenempatan) params.append('penempatan', searchPenempatan);

      const response = await fetch(`/api/get-fronting/search?${params.toString()}`);
      if (!response.ok) throw new Error('Gagal mengambil data');
      const data: MasterPegawai[] = await response.json();
      setMultiFilterResults(data);
    } catch (error) {
      console.error(error);
      alert('Terjadi kesalahan saat mencari data fronting.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSearchLeaderByKanwil = () => {
    if (!selectedKanwilGarapan) {
      alert('Silahkan pilih Kanwil terlebih dahulu!');
      return;
    }
    const results = dataLeaders.filter(leader => {
      const parsedKanwilArray = parseJsonString(leader.kanwil).map(k => k.toLowerCase());
      return parsedKanwilArray.includes(selectedKanwilGarapan.toLowerCase());
    });
    setLeaderResults(results);
  };

  const unreadCount = listPesanMasuk.filter(l => l.is_read === 0).length;

  const isFrontingActive =
    activeView === 'search-leader' ||
    activeView === 'search-fronting' ||
    activeView === 'search-kanwil-garapan';

  return (
    <div className="min-h-screen bg-gray-50 text-gray-800 font-sans overflow-x-hidden">
      
      {/* HEADER */}
      <header ref={headerRef} className="bg-white shadow-sm border-b border-gray-200 sticky top-0 z-40 w-full">
        <div className="max-w-7xl mx-auto">
          {/* TOP BAR TITLE + MOBILE CONTROLS */}
          <div className="py-2.5 px-4 sm:px-6 border-b border-gray-100 flex justify-between items-center gap-2">
            <h1 
              className="text-xs sm:text-sm font-bold text-gray-500 uppercase tracking-widest cursor-pointer hover:text-blue-600 transition truncate"
              onClick={() => handleViewChange('dashboard')}
            >
              Admin Dashboard ({userRole.toUpperCase()})
            </h1>

            {/* Shortcut Kotak Masuk & Tombol Hamburger khusus Mobile */}
            <div className="flex items-center gap-2 lg:hidden shrink-0">
              <button
                type="button"
                onClick={() => handleViewChange('kotak-masuk')}
                aria-label="Kotak Masuk"
                className="relative p-2 text-red-600 hover:bg-red-50 rounded-lg transition"
              >
                <span className="text-base">📥</span>
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 bg-red-600 text-white text-[10px] font-bold px-1.5 py-0.2 rounded-full animate-pulse">
                    {unreadCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setIsMobileMenuOpen((prev) => !prev)}
                aria-label="Menu Navigasi"
                className="p-2 rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-100 transition"
              >
                {isMobileMenuOpen ? (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                ) : (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
                  </svg>
                )}
              </button>
            </div>
          </div>

          {/* DESKTOP NAVIGATION BAR */}
          <div className="hidden lg:flex justify-between items-center px-4 md:px-6 w-full">
            <nav className="flex flex-wrap items-center py-1 w-full">
              {/* DROPDOWN FRONTING */}
              <div className="relative shrink-0">
                <button 
                  type="button"
                  onClick={() => toggleDropdown('fronting')}
                  className={`flex items-center px-3 xl:px-4 py-4 text-xs xl:text-sm font-semibold transition border-r border-gray-200 whitespace-nowrap ${
                    isFrontingActive
                      ? 'bg-blue-50 text-blue-600 font-bold'
                      : 'text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  FRONTING
                  <svg className="w-4 h-4 ml-1.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path></svg>
                </button>
                {openDropdown === 'fronting' && (
                  <div className="absolute left-0 top-full mt-1 w-48 bg-white border border-gray-200 shadow-xl rounded-md py-1 z-50">
                    <button type="button" onClick={() => handleViewChange('search-leader')} className="block w-full text-left px-4 py-3 text-sm text-gray-700 hover:bg-blue-50 hover:text-blue-600">Nama Leader</button>
                    <button type="button" onClick={() => handleViewChange('search-fronting')} className="block w-full text-left px-4 py-3 text-sm text-gray-700 hover:bg-blue-50 hover:text-blue-600">Nama Fronting</button>
                    <button type="button" onClick={() => handleViewChange('search-kanwil-garapan')} className="block w-full text-left px-4 py-3 text-sm text-gray-700 hover:bg-blue-50 hover:text-blue-600">Kanwil Garapan</button>
                  </div>
                )}
              </div>

              {/* SETIAP UNIT KERJA DI MYTLM SEBAGAI MENU UTAMA */}
              {unitsNonFronting.map((u) => {
                const isUnitActive =
                  activeView === 'non-fronting' &&
                  selectedUnitKerja.toLowerCase() === u.unit_kerja.toLowerCase();

                return (
                  <button
                    key={u.unit_kerja}
                    type="button"
                    onClick={() => handleSelectUnitKerjaMenu(u.unit_kerja)}
                    className={`flex items-center px-3 xl:px-4 py-4 text-xs xl:text-sm font-semibold uppercase transition border-r border-gray-200 whitespace-nowrap shrink-0 ${
                      isUnitActive
                        ? 'bg-blue-50 text-blue-600 font-bold'
                        : 'text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    {u.unit_kerja}
                  </button>
                );
              })}

              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => handleViewChange('pesan')}
                  className={`flex items-center px-3 xl:px-4 py-4 text-xs xl:text-sm font-semibold transition border-r border-gray-200 whitespace-nowrap ${
                    activeView === 'pesan'
                      ? 'bg-blue-50 text-blue-600 font-bold'
                      : 'text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  KIRIM PESAN
                </button>
              </div>

              {/* TOMBOL KOTAK MASUK (DITAMPILKAN UNTUK DIREKTUR, HRD, DAN MO) */}
              <button 
                type="button"
                onClick={() => handleViewChange('kotak-masuk')} 
                className={`relative flex items-center px-3 xl:px-4 py-4 text-xs xl:text-sm font-bold text-red-600 transition border-r border-gray-200 whitespace-nowrap shrink-0 ${
                  activeView === 'kotak-masuk' ? 'bg-red-50' : 'hover:bg-red-50'
                }`}
              >
                📥 KOTAK MASUK
                {unreadCount > 0 && (
                  <span className="ml-1.5 bg-red-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-full animate-pulse">
                    {unreadCount} Baru
                  </span>
                )}
              </button>

              {/* TOMBOL REKAP ABSEN (HANYA MUNCUL UNTUK HRD) */}
              {userRole?.toLowerCase() === 'hrd' && (
                <button 
                  type="button"
                  onClick={() => handleViewChange("rekap-absen")} 
                  className={`flex items-center px-3 xl:px-4 py-4 text-xs xl:text-sm font-semibold transition border-r border-gray-200 whitespace-nowrap shrink-0 ${
                    activeView === 'rekap-absen'
                      ? 'bg-blue-50 text-blue-600 font-bold'
                      : 'text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  📅 REKAP ABSENSI
                </button>
              )}
            </nav>

            <div className="py-3 shrink-0 pl-3">
              <button type="button" onClick={() => signOut({ callbackUrl: '/' })} className="flex items-center text-xs xl:text-sm font-bold text-red-600 hover:text-red-800 transition px-3 py-2 rounded-lg hover:bg-red-50 whitespace-nowrap">
                LOGOUT
              </button>
            </div>
          </div>

          {/* MOBILE NAVIGATION DRAWER (COLLAPSIBLE) */}
          {isMobileMenuOpen && (
            <div className="lg:hidden bg-white border-t border-gray-200 px-4 py-3 space-y-1.5 max-h-[80dvh] overflow-y-auto shadow-lg">
              <button
                type="button"
                onClick={() => handleViewChange('dashboard')}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold transition ${
                  activeView === 'dashboard' ? 'bg-blue-50 text-blue-600' : 'text-gray-700 hover:bg-gray-50'
                }`}
              >
                📊 DASHBOARD
              </button>

              {/* Mobile Fronting Accordion */}
              <div>
                <button
                  type="button"
                  onClick={() => toggleDropdown('fronting')}
                  className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-semibold rounded-lg ${
                    isFrontingActive ? 'bg-blue-50 text-blue-600' : 'text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  <span>FRONTING</span>
                  <svg className={`w-4 h-4 text-gray-400 transition-transform ${openDropdown === 'fronting' ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path></svg>
                </button>
                {openDropdown === 'fronting' && (
                  <div className="ml-3 pl-3 border-l-2 border-gray-200 space-y-1 py-1">
                    <button type="button" onClick={() => handleViewChange('search-leader')} className="block w-full text-left px-3 py-2 text-sm text-gray-600 hover:bg-blue-50 hover:text-blue-600 rounded-md">Nama Leader</button>
                    <button type="button" onClick={() => handleViewChange('search-fronting')} className="block w-full text-left px-3 py-2 text-sm text-gray-600 hover:bg-blue-50 hover:text-blue-600 rounded-md">Nama Fronting</button>
                    <button type="button" onClick={() => handleViewChange('search-kanwil-garapan')} className="block w-full text-left px-3 py-2 text-sm text-gray-600 hover:bg-blue-50 hover:text-blue-600 rounded-md">Kanwil Garapan</button>
                  </div>
                )}
              </div>

              {/* Setiap Unit Kerja di myTLM sebagai Item Menu Mobile */}
              {unitsNonFronting.map((u) => {
                const isUnitActive =
                  activeView === 'non-fronting' &&
                  selectedUnitKerja.toLowerCase() === u.unit_kerja.toLowerCase();

                return (
                  <button
                    key={u.unit_kerja}
                    type="button"
                    onClick={() => handleSelectUnitKerjaMenu(u.unit_kerja)}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-semibold uppercase transition ${
                      isUnitActive
                        ? 'bg-blue-50 text-blue-600'
                        : 'text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    <span className="truncate pr-2">{u.unit_kerja}</span>
                    <span className="text-[11px] font-bold bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full shrink-0">
                      {u.total}
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => handleViewChange('pesan')}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold transition ${
                  activeView === 'pesan' ? 'bg-blue-50 text-blue-600' : 'text-gray-700 hover:bg-gray-50'
                }`}
              >
                KIRIM PESAN
              </button>

              <button
                type="button"
                onClick={() => handleViewChange('kotak-masuk')}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-bold transition ${
                  activeView === 'kotak-masuk' ? 'bg-red-50 text-red-700' : 'text-red-600 hover:bg-red-50'
                }`}
              >
                <span>📥 KOTAK MASUK</span>
                {unreadCount > 0 && (
                  <span className="bg-red-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-full animate-pulse">
                    {unreadCount} Baru
                  </span>
                )}
              </button>

              {userRole?.toLowerCase() === 'hrd' && (
                <button
                  type="button"
                  onClick={() => handleViewChange('rekap-absen')}
                  className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold transition ${
                    activeView === 'rekap-absen' ? 'bg-blue-50 text-blue-600' : 'text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  📅 Rekap Absensi Pegawai
                </button>
              )}

              <div className="pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => signOut({ callbackUrl: '/' })}
                  className="w-full text-center text-sm font-bold text-white bg-red-600 hover:bg-red-700 transition px-4 py-2.5 rounded-lg"
                >
                  LOGOUT
                </button>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* KONTEN UTAMA */}
      <main className="max-w-7xl mx-auto py-6 sm:py-10 px-4 sm:px-6">
        
        {activeView === 'dashboard' && (
           <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 lg:gap-8 animate-fade-in">
             <div className="bg-white rounded-xl p-4 sm:p-6 shadow-sm border border-gray-100">
               <h2 className="text-base sm:text-lg font-bold text-gray-800 mb-4 sm:mb-6 uppercase tracking-wide border-b pb-2">Jumlah Area</h2>
               <ul className="space-y-3 sm:space-y-4">
                 {areaList.map((area, index) => (
                   <li key={index} className="flex items-center text-sm sm:text-base text-gray-600"><span className="w-2 h-2 bg-gray-300 rounded-full mr-3 shrink-0"></span><span>{area}</span></li>
                 ))}
               </ul>
             </div>

             {/* KARTU JUMLAH PEGAWAI (FRONTING + UNIT KERJA TERKINI DI MYTLM) */}
             <div className="bg-white rounded-xl p-4 sm:p-6 shadow-lg border border-gray-200 flex flex-col justify-between">
               <div>
                 <h2 className="text-lg sm:text-xl font-extrabold text-gray-800 mb-5 sm:mb-6 uppercase text-center bg-gray-50 py-3 rounded-lg border">
                   Jumlah Pegawai
                 </h2>
                 <div className="space-y-4 sm:space-y-5">
                   {pegawaiData.map((item, index) => (
                     <div
                       key={index}
                       onClick={() =>
                         item.unitKey
                           ? handleSelectUnitKerjaMenu(item.unitKey)
                           : handleViewChange('search-fronting')
                       }
                       className="group cursor-pointer rounded-lg p-1.5 -mx-1.5 hover:bg-gray-50 transition"
                       title={`Lihat data pegawai ${item.divisi}`}
                     >
                       <div className="flex justify-between items-end mb-1 gap-2">
                         <span className="text-sm font-semibold text-gray-700 group-hover:text-blue-600 transition truncate">
                           {item.divisi}
                         </span>
                         <span className="text-base sm:text-lg font-bold text-gray-800 shrink-0">
                           <AnimatedNumber endValue={item.jumlah} />
                         </span>
                       </div>
                       <div className="w-full bg-gray-100 rounded-full h-2.5 overflow-hidden">
                         <div
                           className={`h-2.5 rounded-full transition-all duration-500 ${item.color}`}
                           style={{
                             width: `${
                               item.jumlah > 0
                                 ? Math.max(6, Math.min(100, (item.jumlah / item.max) * 100))
                                 : 0
                             }%`,
                           }}
                         ></div>
                       </div>
                     </div>
                   ))}

                   {isLoadingUnits && unitsNonFronting.length === 0 && (
                     <p className="text-xs text-gray-400 text-center animate-pulse py-2">
                       Memuat unit kerja terkini...
                     </p>
                   )}
                 </div>
               </div>

               <div className="mt-6 pt-4 border-t border-gray-100 flex items-center justify-between text-xs sm:text-sm">
                 <span className="font-semibold text-gray-500 uppercase tracking-wide">
                   Total Seluruh Pegawai
                 </span>
                 <span className="text-base sm:text-lg font-extrabold text-blue-600">
                   <AnimatedNumber endValue={totalSeluruhPegawai} />
                 </span>
               </div>
             </div>

             {/* KARTU MITRA (MITRA BAWAAN + DATA TABEL mitra) */}
             <div className="bg-white rounded-xl p-4 sm:p-6 shadow-sm border border-gray-100">
               <div className="flex items-center justify-between mb-4 sm:mb-6 border-b pb-2">
                 <h2 className="text-base sm:text-lg font-bold text-gray-800 uppercase tracking-wide">Mitra</h2>
                 <span className="text-xs font-semibold bg-gray-100 text-gray-600 px-2.5 py-0.5 rounded-full">
                   {combinedMitraList.length}
                 </span>
               </div>
               <ul className="space-y-3 sm:space-y-4">
                 {combinedMitraList.map((mitra, index) => (
                   <li key={index} className="flex items-center text-sm sm:text-base text-gray-600">
                     <span className="w-2 h-2 bg-blue-400 rounded-full mr-3 shrink-0"></span>
                     <span className="uppercase">{mitra}</span>
                   </li>
                 ))}
               </ul>
             </div>
           </div>
        )}

        {activeView === 'search-leader' && (
          <div className="animate-fade-in">
             <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 sm:p-6 mb-6 sm:mb-8">
               <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 mb-5 sm:mb-6">
                <h2 className="text-lg sm:text-xl font-bold text-gray-800 border-l-4 border-blue-500 pl-3">Pencarian Data Leader</h2>
                <button onClick={() => handleViewChange('dashboard')} className="text-xs sm:text-sm text-gray-500 hover:text-blue-600 underline self-start sm:self-auto">Kembali ke Dashboard</button>
              </div>
              <div className="flex flex-col md:flex-row gap-3 sm:gap-4 items-stretch md:items-start">
                <div className="relative flex-1 w-full">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Pilih Leader</label>
                  <input type="text" value={searchQuery} onChange={(e) => { setSearchQuery(e.target.value); setShowAutocomplete(true); setSelectedLeader(null); }} onFocus={() => setShowAutocomplete(true)} placeholder="Ketik nama leader..." className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-base md:text-sm focus:ring-2 focus:ring-blue-500 outline-none"/>
                  {showAutocomplete && searchQuery && (
                    <ul className="absolute z-10 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                      {filteredLeaders.map(leader => (
                        <li key={leader.id} onClick={() => { setSelectedLeader(leader); setSearchQuery(leader.nama_leader); setShowAutocomplete(false); }} className="px-4 py-2.5 hover:bg-blue-50 cursor-pointer text-sm text-gray-700 border-b">
                          <span className="font-semibold">{leader.nama_leader}</span> — {leader.area}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="w-full md:w-auto md:pt-6">
                  <button onClick={handleSearchByLeader} disabled={isLoading} className="w-full md:w-auto bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2.5 px-6 rounded-lg transition disabled:opacity-50 text-sm">
                    {isLoading ? 'Mencari...' : 'Tampilkan Fronting'}
                  </button>
                </div>
              </div>
            </div>

            {frontingResults && (
              <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 sm:p-6">
                <h3 className="text-base sm:text-lg font-bold text-gray-800 mb-4">
                  Fronting di bawah <span className="text-blue-600">{selectedLeader?.nama_leader}</span>
                </h3>
                {frontingResults.length > 0 ? (
                  <div className="w-full overflow-x-auto">
                    <table className="min-w-full divide-y divide-gray-200">
                      <thead className="bg-gray-50 whitespace-nowrap">
                        <tr>
                          <th className="px-4 sm:px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">No</th>
                          <th className="px-4 sm:px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Nama Fronting</th>
                          <th className="px-4 sm:px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">NIK</th>
                          <th className="px-4 sm:px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Area / Kanwil</th>
                          <th className="px-4 sm:px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Penempatan</th>
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-gray-200 whitespace-nowrap">
                        {frontingResults.map((item, idx) => (
                          <tr key={item.id} className="hover:bg-gray-50">
                            <td className="px-4 sm:px-6 py-3.5 text-sm text-gray-500">{idx + 1}</td>
                            <td className="px-4 sm:px-6 py-3.5 text-sm font-medium text-gray-900">{item.nama}</td>
                            <td className="px-4 sm:px-6 py-3.5 text-sm text-gray-500">{item.nik}</td>
                            <td className="px-4 sm:px-6 py-3.5 text-sm text-gray-500">{item.area} - {item.kanwil}</td>
                            <td className="px-4 sm:px-6 py-3.5 text-sm text-gray-500">{item.penempatan}</td>
                          </tr>
                        ))}
                      </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-gray-500 text-center py-6 text-sm">Tidak ada data.</p>
              )}
            </div>
          )}
        </div>
        )}

        {/* VIEW: CASCADING MULTI-FILTER DROPDOWN */}
        {activeView === 'search-fronting' && (
          <div className="animate-fade-in">
            <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 sm:p-6 mb-6 sm:mb-8">
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 mb-5 sm:mb-6">
                <h2 className="text-lg sm:text-xl font-bold text-gray-800 border-l-4 border-indigo-500 pl-3">Filter Data Fronting</h2>
                <button onClick={() => handleViewChange('dashboard')} className="text-xs sm:text-sm text-gray-500 hover:text-indigo-600 underline self-start sm:self-auto">
                  Kembali ke Dashboard
                </button>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 sm:gap-4 mb-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Kanwil</label>
                  <input
                    list="kanwil-options"
                    type="text"
                    value={searchKanwil}
                    onChange={(e) => {
                      setSearchKanwil(e.target.value);
                      setSearchArea('');
                      setSearchPenempatan('');
                    }}
                    className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-base md:text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
                  />
                  <datalist id="kanwil-options">
                    {listKanwil.map((k, i) => <option key={i} value={k} />)}
                  </datalist>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Area</label>
                  <input
                    list="area-options"
                    type="text"
                    value={searchArea}
                    disabled={!searchKanwil}
                    onChange={(e) => {
                      setSearchArea(e.target.value);
                      setSearchPenempatan('');
                    }}
                    className={`w-full border rounded-lg px-4 py-2.5 text-base md:text-sm outline-none transition-colors ${!searchKanwil ? 'bg-gray-100 border-gray-200 text-gray-400 cursor-not-allowed' : 'bg-white border-gray-300 text-gray-800 focus:ring-2 focus:ring-indigo-500'}`}
                  />
                  <datalist id="area-options">
                    {listArea.map((a, i) => <option key={i} value={a} />)}
                  </datalist>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Penempatan</label>
                  <input
                    list="penempatan-options"
                    type="text"
                    value={searchPenempatan}
                    disabled={!searchArea}
                    onChange={(e) => setSearchPenempatan(e.target.value)}
                    className={`w-full border rounded-lg px-4 py-2.5 text-base md:text-sm outline-none transition-colors ${!searchArea ? 'bg-gray-100 border-gray-200 text-gray-400 cursor-not-allowed' : 'bg-white border-gray-300 text-gray-800 focus:ring-2 focus:ring-indigo-500'}`}
                  />
                  <datalist id="penempatan-options">
                    {listPenempatan.map((p, i) => <option key={i} value={p} />)}
                  </datalist>
                </div>
              </div>

              <div className="flex justify-end mt-4">
                <button onClick={handleMultiFilterSearch} disabled={isLoading} className="w-full sm:w-auto bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-2.5 px-8 rounded-lg transition shadow-sm disabled:opacity-50 text-sm">
                  {isLoading ? 'Mencari...' : 'Cari Data'}
                </button>
              </div>
            </div>

            {multiFilterResults && (
              <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 sm:p-6">
                <h3 className="text-base sm:text-lg font-bold text-gray-800 mb-4">
                  Hasil Pencarian: <span className="text-indigo-600">{multiFilterResults.length} Data Ditemukan</span>
                </h3>
                {multiFilterResults.length > 0 ? (
                  <div className="w-full overflow-x-auto">
                    <table className="min-w-full divide-y divide-gray-200">
                      <thead className="bg-gray-50 whitespace-nowrap">
                        <tr><th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">No</th><th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Nama Fronting</th><th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Kanwil & Area</th><th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Penempatan</th><th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Leader</th><th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Estimasi Pemasukan</th></tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-gray-200 whitespace-nowrap">
                        {multiFilterResults.map((fronting, idx) => (
                          <tr key={fronting.id} className="hover:bg-gray-50"><td className="px-4 py-3.5 text-sm text-gray-500">{idx + 1}</td><td className="px-4 py-3.5 text-sm font-medium text-gray-900">{fronting.nama}</td><td className="px-4 py-3.5 text-sm text-gray-500">{fronting.kanwil} - {fronting.area}</td><td className="px-4 py-3.5 text-sm text-gray-500">{fronting.penempatan}</td><td className="px-4 py-3.5 text-sm text-indigo-600 font-medium">{fronting.leader || '-'}</td><td className="px-4 py-3.5 text-sm font-bold text-emerald-600 text-right">{fronting.estimasi ? `Rp ${Number(fronting.estimasi).toLocaleString('id-ID')}` : '-'}</td></tr>
                        ))}
                      </tbody>
                  </table>
                </div>
              ) : (
                <div className="text-center py-10 bg-gray-50 rounded-lg border border-dashed border-gray-300">
                  <p className="text-gray-500 text-sm">Tidak ada data fronting yang sesuai dengan filter pencarian.</p>
                </div>
              )}
            </div>
          )}
        </div>
        )}

        {activeView === 'search-kanwil-garapan' && (
          <div className="animate-fade-in">
            <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 sm:p-6 mb-6 sm:mb-8">
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 mb-5 sm:mb-6">
                <h2 className="text-lg sm:text-xl font-bold text-gray-800 border-l-4 border-indigo-500 pl-3">Filter Data Fronting</h2>
                <button onClick={() => handleViewChange('dashboard')} className="text-xs sm:text-sm text-gray-500 hover:text-indigo-600 underline self-start sm:self-auto">Kembali ke Dashboard</button>
              </div>
              
              <div className="flex flex-col md:flex-row gap-3 sm:gap-4 items-stretch md:items-start">
                <div className="relative flex-1 w-full">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Pilih Kanwil</label>
                  <input
                    list="kanwil-garapan-options"
                    type="text"
                    value={selectedKanwilGarapan}
                    onChange={(e) => {
                      setSelectedKanwilGarapan(e.target.value);
                      setLeaderResults(null);
                    }}
                    placeholder="Ketik / pilih kanwil garapan..."
                    className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-base md:text-sm focus:ring-2 focus:ring-green-500 outline-none bg-white"
                  />
                  <datalist id="kanwil-garapan-options">
                    {listKanwilGarapan.map((k, i) => <option key={i} value={k} />)}
                  </datalist>
                </div>
                
                <div className="w-full md:w-auto md:pt-6">
                  <button onClick={handleSearchLeaderByKanwil} className="w-full md:w-auto bg-green-600 hover:bg-green-700 text-white font-semibold py-2.5 px-6 rounded-lg transition shadow-sm text-sm">
                    Tampilkan Leader
                  </button>
              </div>
            </div>
          </div>

          {leaderResults && (
            <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 sm:p-6">
              <h3 className="text-base sm:text-lg font-bold text-gray-800 mb-4">
                Data Leader di Kanwil: <span className="text-green-600">{selectedKanwilGarapan}</span>
              </h3>
              {leaderResults.length > 0 ? (
                <div className="w-full overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-200">
                    <thead className="bg-gray-50 whitespace-nowrap">
                      <tr>
                        <th className="px-4 sm:px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">No</th>
                        <th className="px-4 sm:px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Nama Leader</th>
                        <th className="px-4 sm:px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Area</th>
                        <th className="px-4 sm:px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Penempatan</th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200 whitespace-nowrap">
                      {leaderResults.map((leader, idx) => (
                        <tr key={leader.id} className="hover:bg-gray-50">
                          <td className="px-4 sm:px-6 py-3.5 text-sm text-gray-500">{idx + 1}</td>
                          <td className="px-4 sm:px-6 py-3.5 text-sm font-bold text-gray-900">{leader.nama_leader}</td>
                          <td className="px-4 sm:px-6 py-3.5 text-sm text-gray-500">{parseJsonString(leader.area).join(', ')}</td>
                          <td className="px-4 sm:px-6 py-3.5 text-sm text-gray-500">{parseJsonString(leader.penempatan).join(', ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              ) : (
                <div className="text-center py-10 bg-gray-50 rounded-lg border border-dashed border-gray-300">
                  <p className="text-gray-500 text-sm">Tidak ada data leader untuk Kanwil ini.</p>
              </div>
              )}
          </div>
          )}
        </div>
        )}

        {/* VIEW: DATA PEGAWAI NON-FRONTING PER UNIT KERJA */}
        {activeView === 'non-fronting' && (
          <div className="animate-fade-in space-y-6">
            {/* PANEL FILTER & AKSI */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 sm:p-6">
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 mb-5 sm:mb-6">
                <div>
                  <h2 className="text-lg sm:text-xl font-bold text-gray-800 border-l-4 border-blue-600 pl-3">
                    Data Pegawai —{' '}
                    <span className="text-blue-600">
                      {selectedUnitKerja === 'ALL'
                        ? 'Semua Unit Kerja'
                        : selectedUnitKerja}
                    </span>
                  </h2>
                  <p className="text-xs text-gray-500 mt-1 pl-4">
                    Sumber data: tabel <b>data_non_fronting</b>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleViewChange('dashboard')}
                  className="text-xs sm:text-sm text-gray-500 hover:text-blue-600 underline self-start sm:self-auto"
                >
                  Kembali ke Dashboard
                </button>
              </div>

              {/* Quick Chips Unit Kerja */}
              <div className="flex flex-wrap gap-2 mb-5 pb-4 border-b border-gray-100">
                <button
                  type="button"
                  onClick={() => handleSelectUnitKerjaMenu('ALL')}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                    selectedUnitKerja === 'ALL'
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  Semua Unit
                </button>
                {unitsNonFronting.map((u) => {
                  const isChipActive =
                    selectedUnitKerja.toLowerCase() === u.unit_kerja.toLowerCase();

                  return (
                    <button
                      key={u.unit_kerja}
                      type="button"
                      onClick={() => handleSelectUnitKerjaMenu(u.unit_kerja)}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                        isChipActive
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                      }`}
                    >
                      {u.unit_kerja} ({u.total})
                    </button>
                  );
                })}
              </div>

              {/* Form Filter Lanjutan */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    Unit Kerja
                  </label>
                  <select
                    value={selectedUnitKerja}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedUnitKerja(val);
                      fetchNonFrontingByUnit(
                        val,
                        filterAreaNf,
                        filterStatusNf,
                        searchNfQuery
                      );
                    }}
                    className="w-full border border-gray-300 rounded-lg px-3.5 py-2.5 text-base md:text-sm bg-white focus:ring-2 focus:ring-blue-500 outline-none"
                  >
                    <option value="ALL">Semua Unit Kerja</option>
                    {unitsNonFronting.map((u) => (
                      <option key={u.unit_kerja} value={u.unit_kerja}>
                        {u.unit_kerja} ({u.total})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    Status Pegawai
                  </label>
                  <select
                    value={filterStatusNf}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFilterStatusNf(val);
                      fetchNonFrontingByUnit(
                        selectedUnitKerja,
                        filterAreaNf,
                        val,
                        searchNfQuery
                      );
                    }}
                    className="w-full border border-gray-300 rounded-lg px-3.5 py-2.5 text-base md:text-sm bg-white focus:ring-2 focus:ring-blue-500 outline-none"
                  >
                    <option value="ALL">Semua Status</option>
                    <option value="AKTIF">AKTIF</option>
                    <option value="NON-AKTIF">NON-AKTIF</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    Cari Nama / NIK
                  </label>
                  <input
                    type="text"
                    value={searchNfQuery}
                    onChange={(e) => setSearchNfQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        fetchNonFrontingByUnit(
                          selectedUnitKerja,
                          filterAreaNf,
                          filterStatusNf,
                          searchNfQuery
                        );
                      }
                    }}
                    placeholder="Ketik nama atau NIK..."
                    className="w-full border border-gray-300 rounded-lg px-3.5 py-2.5 text-base md:text-sm bg-white focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>

                <div className="flex items-end gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      fetchNonFrontingByUnit(
                        selectedUnitKerja,
                        filterAreaNf,
                        filterStatusNf,
                        searchNfQuery
                      )
                    }
                    disabled={isLoadingNf}
                    className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2.5 px-4 rounded-lg text-sm transition disabled:opacity-50"
                  >
                    {isLoadingNf ? 'Memuat...' : 'Filter'}
                  </button>

                  <button
                    type="button"
                    onClick={handleExportNonFrontingExcel}
                    disabled={nonFrontingResults.length === 0}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2.5 px-3.5 rounded-lg text-sm transition disabled:opacity-50 whitespace-nowrap"
                    title="Unduh Excel"
                  >
                    📊 Excel
                  </button>
                </div>
              </div>
            </div>

            {/* TABEL DATA PEGAWAI NON-FRONTING */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 sm:p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <h3 className="text-base sm:text-lg font-bold text-gray-800">
                  Daftar Pegawai:{' '}
                  <span className="text-blue-600">
                    {nonFrontingResults.length} Orang
                  </span>
                </h3>
              </div>

              {isLoadingNf ? (
                <div className="text-center py-10 text-gray-400 text-sm animate-pulse">
                  Memuat data pegawai...
                </div>
              ) : nonFrontingResults.length > 0 ? (
                <div className="w-full overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-200">
                    <thead className="bg-gray-50 whitespace-nowrap">
                      <tr>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                          No
                        </th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                          Pegawai
                        </th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                          Unit Kerja & Jabatan
                        </th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                          Area & Lokasi Penempatan
                        </th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                          Supervisor
                        </th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                          Kontak
                        </th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                          Status
                        </th>
                        <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase">
                          Aksi
                        </th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200 whitespace-nowrap">
                      {nonFrontingResults.map((pgw, idx) => {
                        const fotoUrl = pgw.pas_foto
                          ? pgw.pas_foto.startsWith('http')
                            ? pgw.pas_foto
                            : `/uploads/non-fronting/pas_foto/${pgw.pas_foto}`
                          : '';

                        return (
                          <tr key={pgw.id} className="hover:bg-gray-50">
                            <td className="px-4 py-3.5 text-sm text-gray-500">
                              {idx + 1}
                            </td>
                            <td className="px-4 py-3.5 text-sm">
                              <div className="flex items-center gap-3">
                                {fotoUrl ? (
                                  <img
                                    src={fotoUrl}
                                    alt={pgw.nama}
                                    className="w-9 h-9 rounded-full object-cover border border-gray-200 shrink-0"
                                  />
                                ) : (
                                  <div className="w-9 h-9 rounded-full bg-indigo-100 text-indigo-700 font-bold text-xs flex items-center justify-center shrink-0 uppercase">
                                    {pgw.nama?.slice(0, 2) || 'PG'}
                                  </div>
                                )}
                                <div>
                                  <div className="font-semibold text-gray-900 capitalize">
                                    {pgw.nama}
                                  </div>
                                  <div className="text-xs text-gray-500">{pgw.nik}</div>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-sm">
                              <span className="inline-block bg-indigo-50 text-indigo-700 text-xs font-bold px-2.5 py-0.5 rounded">
                                {pgw.unit_kerja || '-'}
                              </span>
                              <div className="text-xs text-gray-500 mt-1">
                                {pgw.jabatan}
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-sm text-gray-600">
                              <div className="font-medium capitalize">
                                {pgw.area_penempatan}
                              </div>
                              <div className="text-xs text-gray-400">
                                {pgw.alamat_area_penempatan}
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-sm text-gray-700">
                              {pgw.supervisor || '-'}
                            </td>
                            <td className="px-4 py-3.5 text-xs text-gray-600">
                              <div>{pgw.no_whatsapp}</div>
                              <div className="text-gray-400">{pgw.email}</div>
                            </td>
                            <td className="px-4 py-3.5 text-xs">
                              <span
                                className={`px-2.5 py-1 rounded-full font-bold ${
                                  pgw.status === 'AKTIF'
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-red-100 text-red-700'
                                }`}
                              >
                                {pgw.status}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-center">
                              <button
                                type="button"
                                onClick={() => setSelectedDetailNf(pgw)}
                                className="text-xs font-bold text-blue-600 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-lg transition"
                              >
                                Detail
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="text-center py-10 bg-gray-50 rounded-lg border border-dashed border-gray-300">
                  <p className="text-gray-500 text-sm">
                    Tidak ada data pegawai untuk unit kerja yang dipilih.
                  </p>
                </div>
              )}
            </div>

            {/* MODAL DETAIL BIODATA PEGAWAI NON-FRONTING */}
            {selectedDetailNf && (
              <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
                <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[88dvh] overflow-y-auto shadow-2xl border border-gray-200 p-5 sm:p-6 space-y-5">
                  <div className="flex items-start justify-between border-b pb-4 gap-3">
                    <div className="flex items-center gap-3.5">
                      {selectedDetailNf.pas_foto && (
                        <img
                          src={
                            selectedDetailNf.pas_foto.startsWith('http')
                              ? selectedDetailNf.pas_foto
                              : `/uploads/non-fronting/pas_foto/${selectedDetailNf.pas_foto}`
                          }
                          alt={selectedDetailNf.nama}
                          className="w-14 h-14 rounded-full object-cover border border-gray-200"
                        />
                      )}
                      <div>
                        <h3 className="text-lg font-bold text-gray-900 capitalize">
                          {selectedDetailNf.nama}
                        </h3>
                        <p className="text-xs text-gray-500">
                          NIK: {selectedDetailNf.nik} •{' '}
                          <span className="font-semibold text-indigo-600">
                            {selectedDetailNf.unit_kerja || selectedDetailNf.jabatan}
                          </span>
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedDetailNf(null)}
                      className="text-gray-500 hover:text-gray-800 font-bold text-sm px-2.5 py-1 rounded-lg bg-gray-100"
                    >
                      ✕
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
                    <div className="bg-gray-50 p-3 rounded-lg">
                      <span className="text-xs text-gray-400 block">Unit Kerja</span>
                      <span className="font-semibold text-gray-800">
                        {selectedDetailNf.unit_kerja || '-'}
                      </span>
                    </div>
                    <div className="bg-gray-50 p-3 rounded-lg">
                      <span className="text-xs text-gray-400 block">Jabatan & Status</span>
                      <span className="font-semibold text-gray-800">
                        {selectedDetailNf.jabatan} ({selectedDetailNf.status})
                      </span>
                    </div>
                    <div className="bg-gray-50 p-3 rounded-lg">
                      <span className="text-xs text-gray-400 block">
                        Area & Lokasi Penempatan
                      </span>
                      <span className="font-semibold text-gray-800 capitalize">
                        {selectedDetailNf.area_penempatan} —{' '}
                        {selectedDetailNf.alamat_area_penempatan}
                      </span>
                    </div>
                    <div className="bg-gray-50 p-3 rounded-lg">
                      <span className="text-xs text-gray-400 block">Supervisor</span>
                      <span className="font-semibold text-gray-800">
                        {selectedDetailNf.supervisor || '-'}
                      </span>
                    </div>
                    <div className="bg-gray-50 p-3 rounded-lg">
                      <span className="text-xs text-gray-400 block">
                        Tempat, Tanggal Lahir
                      </span>
                      <span className="font-semibold text-gray-800 capitalize">
                        {selectedDetailNf.tempat_lahir},{' '}
                        {selectedDetailNf.tanggal_lahir}
                      </span>
                    </div>
                    <div className="bg-gray-50 p-3 rounded-lg">
                      <span className="text-xs text-gray-400 block">
                        Jenis Kelamin / Nikah / Gol. Darah
                      </span>
                      <span className="font-semibold text-gray-800">
                        {selectedDetailNf.jenis_kelamin} •{' '}
                        {selectedDetailNf.status_pernikahan} •{' '}
                        {selectedDetailNf.golongan_darah || '-'}
                      </span>
                    </div>
                    <div className="bg-gray-50 p-3 rounded-lg">
                      <span className="text-xs text-gray-400 block">
                        Mulai Kerja / Masa Kerja / Kontrak
                      </span>
                      <span className="font-semibold text-gray-800">
                        {selectedDetailNf.tanggal_mulai_kerja || '-'} (
                        {selectedDetailNf.masa_kerja} /{' '}
                        {selectedDetailNf.masa_kontrak || '-'})
                      </span>
                    </div>
                    <div className="bg-gray-50 p-3 rounded-lg">
                      <span className="text-xs text-gray-400 block">Kontak</span>
                      <span className="font-semibold text-gray-800">
                        {selectedDetailNf.no_whatsapp} • {selectedDetailNf.email}
                      </span>
                    </div>
                    <div className="bg-gray-50 p-3 rounded-lg sm:col-span-2">
                      <span className="text-xs text-gray-400 block">Domisili</span>
                      <span className="font-semibold text-gray-800">
                        {selectedDetailNf.domisili}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t">
                    {selectedDetailNf.surat_tugas ? (
                      <a
                        href={
                          selectedDetailNf.surat_tugas.startsWith('http')
                            ? selectedDetailNf.surat_tugas
                            : `/uploads/non-fronting/surat_tugas/${selectedDetailNf.surat_tugas}`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-4 py-2 rounded-lg transition"
                      >
                        📄 Lihat Surat Tugas
                      </a>
                    ) : (
                      <span className="text-xs text-gray-400">
                        Tidak ada file surat tugas
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => setSelectedDetailNf(null)}
                      className="bg-gray-800 hover:bg-gray-900 text-white text-xs font-bold px-5 py-2 rounded-lg transition"
                    >
                      Tutup
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
        
        {/* VIEW: KOTAK MASUK UNIVERSAL (DIREKTUR, HRD, MO) */}
        {activeView === 'kotak-masuk' && (
          <div className="animate-fade-in max-w-5xl mx-auto space-y-4 sm:space-y-6">
            <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 border-b pb-4">
              <h2 className="text-lg sm:text-2xl font-bold text-gray-800">📥 Kotak Masuk Pesan & Laporan ({userRole.toUpperCase()})</h2>
              <button onClick={() => handleViewChange('dashboard')} className="text-xs sm:text-sm text-gray-500 hover:text-indigo-600 underline self-start sm:self-auto">Kembali ke Dashboard</button>
            </div>

            {selectedPesan ? (
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 sm:p-6 md:p-8 space-y-5 sm:space-y-6 animate-fade-in">
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-3 border-b pb-4">
                  <div className="min-w-0">
                    <span className="bg-indigo-100 text-indigo-700 text-xs font-bold px-3 py-1 rounded uppercase tracking-wider">
                      {selectedPesan.tipe_pesan}
                    </span>
                    <h3 className="text-base sm:text-xl font-bold text-gray-900 mt-2 break-words">Thread Percakapan dengan: {selectedPesan.pengirim_role}</h3>
                    <p className="text-xs text-gray-400 mt-1">Semua riwayat pesan dan tanggapan ditampilkan secara kronologis.</p>
                  </div>
                  <button onClick={() => setSelectedPesan(null)} className="self-start sm:self-auto bg-gray-100 hover:bg-gray-200 px-3 py-1.5 rounded-lg text-xs text-gray-600 hover:text-gray-800 font-bold">✕ Tutup</button>
                </div>

                {/* CONTAINER THREAD HISTORY PERCAKAPAN */}
                <div className="space-y-4 max-h-[55dvh] overflow-y-auto p-3 sm:p-4 bg-gray-50 rounded-xl border">
                  {isLoadingHistory ? (
                    <div className="text-center py-8 text-gray-400">
                      <p className="text-sm animate-pulse">Memuat riwayat percakapan...</p>
                    </div>
                  ) : conversationHistory.length > 0 ? (
                    conversationHistory.map((item, index) => {
                      const isOurMessage = item.pengirim_role.toLowerCase() === userRole.toLowerCase();

                      return (
                        <div key={index} className={`flex flex-col ${isOurMessage ? 'items-end' : 'items-start'}`}>
                          <div className={`max-w-[90%] sm:max-w-[85%] rounded-2xl p-3.5 sm:p-4 shadow-sm break-words ${
                            isOurMessage 
                              ? 'bg-indigo-600 text-white rounded-br-none' 
                              : 'bg-white text-gray-800 border border-gray-200 rounded-bl-none'
                          }`}>
                            <div className="flex flex-wrap justify-between items-center gap-2 sm:gap-6 mb-1 text-[10px] opacity-80 border-b border-current/20 pb-1">
                              <span className="font-bold uppercase tracking-wider">{item.pengirim_role}</span>
                              <span>{new Date(item.created_at).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' })}</span>
                            </div>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-black/10 inline-block my-1">{item.tipe_pesan}</span>
                            <p className="text-sm whitespace-pre-line leading-relaxed">{item.konten}</p>

                            {item.file_lampiran && (
                              <div className="mt-3 pt-2 border-t border-current/20">
                                <a 
                                  href={item.file_lampiran?.startsWith('http') ? item.file_lampiran : `/uploads/admin/${item.file_lampiran}`} 
                                  target="_blank" 
                                  rel="noopener noreferrer" 
                                  className={`text-xs font-semibold underline inline-flex items-center gap-1.5 break-all ${isOurMessage ? 'text-white' : 'text-blue-600'}`}
                                >
                                  📎 Lihat Lampiran ({item.file_lampiran})
                                </a>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="text-center py-8 text-gray-400">
                      <p className="text-sm">Belum ada riwayat percakapan.</p>
                    </div>
                  )}
                </div>

                {/* FORM BALAS PESAN */}
                <div className="border-t pt-5 sm:pt-6 mt-5 sm:mt-6">
                  <h4 className="text-base font-bold text-gray-800 mb-4">Balas Pesan / Kirim Tanggapan</h4>
                  <form onSubmit={async (e) => {
                    e.preventDefault();
                    setIsSubmittingTanggapan(true);

                    try {
                      const formData = new FormData();
                      formData.append('pengirimRole', userRole); 
                      formData.append('nikTujuan', selectedPesan.pengirim_role); 
                      formData.append('tipe', `Balasan: ${selectedPesan.tipe_pesan}`);
                      formData.append('konten', tanggapanText);
                      
                      if (fileSanggahan) {
                        formData.append('file_lampiran', fileSanggahan);
                      }

                      const res = await fetch('/api/kirim-pesan', {
                        method: 'POST',
                        body: formData
                      });

                      if (!res.ok) throw new Error('Gagal mengirim balasan');

                      alert("Balasan pesan berhasil dikirim!");
                      setTanggapanText('');
                      setFileSanggahan(null);
                      
                      const refreshRes = await fetch(`/api/kirim-pesan/history?pihak1=${encodeURIComponent(userRole)}&pihak2=${encodeURIComponent(selectedPesan.pengirim_role)}`);
                      const refreshData = await refreshRes.json();
                      if (refreshData.success) {
                        setConversationHistory(refreshData.data);
                      }
                      
                      fetchKotakMasuk();

                      if (fileBalasPesanRef.current) {
                        fileBalasPesanRef.current.value = '';
                      }
                    } catch (error) {
                      console.error(error);
                      alert('Terjadi kesalahan saat mengirim balasan.');
                    } finally {
                      setIsSubmittingTanggapan(false);
                    }
                  }} className="space-y-4">
                    <div>
                      <label className="block text-sm font-semibold text-gray-700 mb-1">Isi Balasan</label>
                      <textarea
                        rows={4}
                        required
                        value={tanggapanText}
                        onChange={(e) => setTanggapanText(e.target.value)}
                        placeholder="Tulis balasan atau tanggapan Anda di sini..."
                        className="w-full border border-gray-300 rounded-lg p-3 text-base md:text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                      ></textarea>
                    </div>

                    <div>
                      <label className="block text-sm font-semibold text-gray-700 mb-1">Upload File Lampiran Balasan (Opsional)</label>
                      <input
                        type="file"
                        ref={fileBalasPesanRef}
                        accept=".pdf, .xlsx, .xls, image/*"
                        onChange={(e) => {
                          if (e.target.files && e.target.files.length > 0) {
                            setFileSanggahan(e.target.files[0]);
                          } else {
                            setFileSanggahan(null);
                          }
                        }}
                        className="w-full text-xs sm:text-sm text-gray-500 file:mr-3 sm:file:mr-4 file:py-2 file:px-3 sm:file:px-4 file:rounded-lg file:border-0 file:text-xs sm:file:text-sm file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100"
                      />
                    </div>

                    <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 sm:gap-3">
                      <button type="button" onClick={() => setSelectedPesan(null)} className="w-full sm:w-auto bg-gray-200 hover:bg-gray-300 text-gray-700 px-5 py-2.5 sm:py-2 rounded-lg text-sm font-semibold">Batal</button>
                      <button type="submit" disabled={isSubmittingTanggapan} className="w-full sm:w-auto bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-2.5 sm:py-2 rounded-lg text-sm font-bold shadow transition disabled:opacity-50">
                        {isSubmittingTanggapan ? 'Mengirim Balasan...' : 'Kirim Balasan Pesan'}
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-xl shadow-sm border overflow-hidden">
                {listPesanMasuk.length > 0 ? (
                  <div className="divide-y divide-gray-100">
                    {listPesanMasuk.map((item) => (
                      <div 
                        key={item.id} 
                        onClick={() => handleOpenPesan(item)}
                        className={`p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer hover:bg-gray-50 transition ${item.is_read === 0 ? 'bg-indigo-50/40 font-medium' : 'bg-white'}`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 mb-1">
                            <span className="bg-gray-100 text-gray-700 text-[10px] font-bold px-2 py-0.5 rounded uppercase">{item.pengirim_role}</span>
                            <span className="text-xs text-indigo-600 font-bold">{item.tipe_pesan}</span>
                            {item.is_read === 0 && <span className="w-2 h-2 rounded-full bg-red-600 animate-pulse"></span>}
                          </div>
                          <p className="text-sm text-gray-800 line-clamp-2 sm:line-clamp-1">{item.konten}</p>
                          <span className="text-[11px] text-gray-400 mt-1 block">{new Date(item.created_at).toLocaleString('id-ID')}</span>
                        </div>
                        <span className="w-full sm:w-auto text-center text-xs text-indigo-600 font-bold bg-white border border-indigo-200 px-3 py-2 sm:py-1.5 rounded-lg shadow-sm shrink-0">
                          Buka Detail ➔
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-10 sm:p-12 text-center text-gray-400 text-sm">
                    <span className="text-4xl block mb-2">📭</span>
                    Belum ada pesan atau laporan masuk di kotak masuk Anda.
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* VIEW: KIRIM PESAN / LAPORAN */}
        {activeView === 'pesan' && (
          <div className="animate-fade-in max-w-4xl mx-auto">
            <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 mb-5 sm:mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-indigo-800">Identitas Pengirim:</h3>
                <p className="text-xs text-indigo-700 mt-0.5">Pesan/Laporan ini dikirim berdasarkan otorisasi jabatan Anda saat ini.</p>
              </div>
              <div className="bg-white border border-indigo-300 rounded-lg px-4 py-2 text-xs sm:text-sm font-bold text-indigo-700 shadow-sm uppercase self-start sm:self-auto">
                Jabatan: {userRole}
              </div>
            </div>

            <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 sm:p-6 md:p-8">
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 mb-6 sm:mb-8 border-b pb-4">
                <h2 className="text-lg sm:text-2xl font-bold text-gray-800 border-l-4 border-indigo-500 pl-3">Kirim Pesan / Surat / Instruksi</h2>
                <button onClick={() => handleViewChange('dashboard')} className="text-xs sm:text-sm text-gray-500 hover:text-indigo-600 underline self-start sm:self-auto">Kembali ke Dashboard</button>
              </div>

              <form 
                onSubmit={async (e) => {
                  e.preventDefault();
                  setIsSending(true);
                  
                  try {
                    const formData = new FormData();
                    formData.append('pengirimRole', userRole);
                    
                    let targetNikValue = 'ALL';
                    if (pesanTipe === 'Pesan Umum' || pesanTipe === 'Instruksi Umum') {
                      targetNikValue = 'ALL';
                    } else if (pesanTipe === 'Broadcast Fronting') {
                      targetNikValue = 'ALL_FRONTING';
                    } else if (pesanTipe === 'Broadcast Non Fronting') {
                      targetNikValue = 'ALL_NON_FRONTING';
                    } else if (pesanTipe === 'Laporan ke Direktur') {
                      targetNikValue = 'DIREKTUR';
                    } else if (userRole.toLowerCase() === 'direktur') {
                      targetNikValue = pesanTujuan;
                    } else {
                      const parts = pesanTujuan.split(' - ');
                      targetNikValue = parts.length > 1 ? parts[1].trim() : pesanTujuan.trim();
                    }

                    formData.append('nikTujuan', targetNikValue);
                    formData.append('tipe', pesanTipe);
                    formData.append('konten', pesanKonten);
                    
                    if (pesanLampiran) {
                      formData.append('file_lampiran', pesanLampiran);
                    }

                    const response = await fetch('/api/kirim-pesan', {
                      method: 'POST',
                      body: formData,
                    });

                    if (!response.ok) throw new Error('Gagal mengirim pesan');

                    alert(`Sukses! Pesan/Laporan telah dikirim.`);
                    setPesanTujuan('');
                    setPesanKonten('');
                    setPesanTipe('Pesan Umum');
                    setPesanLampiran(null);

                    if (fileKirimPesanRef.current) {
                      fileKirimPesanRef.current.value = '';
                    }

                  } catch (error) {
                    console.error(error);
                    alert('Terjadi kesalahan saat mengirim pesan.');
                  } finally {
                    setIsSending(false);
                  }
                }}
                className="space-y-5 sm:space-y-6"
              >
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">Tipe Pesan / Kategori Tujuan</label>
                  <select
                    value={pesanTipe}
                    onChange={(e) => {
                      setPesanTipe(e.target.value);
                      if (userRole?.toLowerCase() === 'direktur') {
                        if (e.target.value === 'Instruksi ke MO') setPesanTujuan('MO');
                        else if (e.target.value === 'Instruksi ke HRD') setPesanTujuan('HRD');
                        else if (e.target.value === 'Instruksi ke Keuangan') setPesanTujuan('Keuangan');
                        else setPesanTujuan('ALL');
                      }
                    }}
                    className="w-full border border-gray-300 rounded-lg px-3.5 sm:px-4 py-2.5 sm:py-3 text-base md:text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-gray-50 focus:bg-white transition"
                  >
                    {userRole?.toLowerCase() === 'direktur' ? (
                      <>
                        <option value="Instruksi Umum">Instruksi / Pesan Umum ke Semua Divisi</option>
                        <option value="Instruksi ke MO">Instruksi khusus ke Manager Operasional (MO)</option>
                        <option value="Instruksi ke HRD">Instruksi khusus ke HRD</option>
                        <option value="Instruksi ke Keuangan">Instruksi khusus ke Keuangan</option>
                      </>
                    ) : (
                      <>
                        <option value="Pesan Umum">Pesan Umum (Broadcast ke Semua Pegawai)</option>
                        
                        {userRole?.toLowerCase() === 'hrd' && (
                          <>
                            <option value="Broadcast Fronting">Pesan Umum (Khusus Pegawai Fronting)</option>
                            <option value="Broadcast Non Fronting">Pesan Umum (Khusus Pegawai Non-Fronting)</option>
                            <option value="Surat Peringatan">Surat Peringatan</option>
                          </>
                        )}
                        
                        {userRole?.toUpperCase() === 'MO' && <option value="Surat Perintah Tugas">Surat Perintah Tugas</option>}
                        {(userRole?.toUpperCase() === 'MO' || userRole?.toLowerCase() === 'hrd' || userRole?.toLowerCase() === 'keuangan') && (
                          <option value="Laporan ke Direktur">📈 Laporan Resmi ke Direktur</option>
                        )}
                      </>
                    )}
                  </select>
                </div>

                {pesanTipe !== 'Pesan Umum' && 
                  pesanTipe !== 'Instruksi Umum' && 
                  pesanTipe !== 'Broadcast Fronting' && 
                  pesanTipe !== 'Broadcast Non Fronting' && 
                  pesanTipe !== 'Laporan ke Direktur' &&
                 userRole.toLowerCase() !== 'direktur' && (
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-2">Tujuan Pegawai <span className="text-red-500">*</span></label>
                    <input
                      list="pegawai-tujuan-options"
                      type="text"
                      required
                      value={pesanTujuan}
                      onChange={(e) => setPesanTujuan(e.target.value)}
                      placeholder="Ketik nama atau pilih NIK pegawai..."
                      className="w-full border border-gray-300 rounded-lg px-3.5 sm:px-4 py-2.5 sm:py-3 text-base md:text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-gray-50 focus:bg-white transition"
                    />
                    <datalist id="pegawai-tujuan-options">
                      {listPegawai.map((pegawai, idx) => (
                        <option key={idx} value={`${pegawai.nama} - ${pegawai.nik}`} />
                      ))}
                    </datalist>
                  </div>
                )}

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">Isi Pesan / Instruksi</label>
                  <textarea
                    required
                    rows={5}
                    value={pesanKonten}
                    onChange={(e) => setPesanKonten(e.target.value)}
                    placeholder="Tulis rincian pesan atau instruksi di sini..."
                    className="w-full border border-gray-300 rounded-lg px-3.5 sm:px-4 py-2.5 sm:py-3 text-base md:text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-gray-50 focus:bg-white transition resize-y"
                  ></textarea>
                </div>

                <div className="bg-gray-50 border border-gray-200 border-dashed rounded-xl p-4">
                  <label className="block text-sm font-semibold text-gray-700 mb-2">Upload Lampiran / Dokumen Balasan (Opsional)</label>
                  <input
                    type="file"
                    ref={fileKirimPesanRef}
                    accept=".pdf, image/jpeg, image/png, image/jpg"
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        setPesanLampiran(e.target.files[0]);
                      } else {
                        setPesanLampiran(null);
                      }
                    }}
                    className="w-full text-xs sm:text-sm text-gray-500 file:mr-3 sm:file:mr-4 file:py-2 file:px-3 sm:file:px-4 file:rounded-lg file:border-0 file:text-xs sm:file:text-sm file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 transition cursor-pointer"
                  />
                </div>

                <div className="flex justify-end pt-4 border-t border-gray-100">
                  <button
                    type="submit"
                    disabled={isSending}
                    className="w-full sm:w-auto bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3 px-8 rounded-lg shadow-md transition disabled:opacity-50 text-sm"
                  >
                    {isSending ? 'Mengirim...' : 'Kirim Pesan & Instruksi'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {activeView === "rekap-absen" && userRole?.toLowerCase() === "hrd" && (
          <div className="space-y-6 animate-fade-in">
            <div className="bg-white rounded-xl shadow-sm p-4 sm:p-6 max-w-3xl border border-gray-100">
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 mb-2">
                <h2 className="text-base sm:text-lg font-semibold text-blue-600">
                  Laporan Absensi & Pengajuan Izin (Spreadsheet)
                </h2>
                <button
                  type="button"
                  onClick={() => handleViewChange("dashboard")}
                  className="text-xs sm:text-sm text-gray-500 hover:text-blue-600 underline self-start sm:self-auto"
                >
                  Kembali ke Dashboard
                </button>
              </div>
              <p className="text-xs sm:text-sm text-gray-500 mb-5 sm:mb-6">
                Pilih bulan untuk melihat dan mengunduh rekap absensi pegawai yang telah
                terintegrasi dengan data <b>pengajuan_izin</b> (Sakit, Izin, Cuti) dalam
                format Excel.
              </p>

              <div className="flex flex-col md:flex-row gap-4 items-stretch md:items-end bg-gray-50 p-4 sm:p-6 rounded-xl border border-gray-200">
                <div className="w-full md:w-1/2">
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    Pilih Bulan & Tahun
                  </label>
                  <input
                    type="month"
                    value={absenBulan}
                    onChange={(e) => setAbsenBulan(e.target.value)}
                    className="w-full p-2.5 border border-gray-300 rounded-md text-base md:text-sm text-gray-900 bg-white focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
                <button
                  onClick={handleDownloadAbsen}
                  disabled={isExportingAbsen || !absenBulan}
                  className="w-full md:w-auto bg-green-600 hover:bg-green-700 text-white font-bold py-2.5 px-6 rounded-md shadow-sm transition-colors disabled:opacity-50 flex items-center justify-center gap-2 text-sm"
                >
                  {isExportingAbsen
                    ? "Memproses..."
                    : "📊 Unduh Spreadsheet (.xlsx)"}
                </button>
              </div>
            </div>

            {/* PREVIEW DATA PENGAJUAN IZIN BULAN TERPILIH */}
            <div className="bg-white rounded-xl shadow-sm p-4 sm:p-6 border border-gray-100">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-gray-800">
                    Daftar Pengajuan Izin & Sakit ({absenBulan})
                  </h3>
                  <p className="text-xs text-gray-500">
                    Data dengan status <b>DISETUJUI</b> otomatis masuk ke sheet Rekap
                    Absensi Harian.
                  </p>
                </div>
                <span className="text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 px-3 py-1 rounded-full self-start sm:self-auto">
                  Total: {previewIzinList.length} Pengajuan
                </span>
              </div>

              {isLoadingPreviewIzin ? (
                <p className="text-sm text-gray-400 py-8 text-center animate-pulse">
                  Memuat data pengajuan izin...
                </p>
              ) : previewIzinList.length > 0 ? (
                <div className="w-full overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-200">
                    <thead className="bg-gray-50 whitespace-nowrap">
                      <tr>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                          No
                        </th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                          Pegawai (NIK)
                        </th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                          Jenis Izin
                        </th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                          Tanggal
                        </th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                          Alasan
                        </th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                          Status
                        </th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                          Approver / Catatan
                        </th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                          Bukti
                        </th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200 whitespace-nowrap">
                      {previewIzinList.map((izin, idx) => {
                        const statusUpper = String(izin.Status || "").toUpperCase();
                        const badgeClass =
                          statusUpper === "DISETUJUI"
                            ? "bg-emerald-100 text-emerald-700"
                            : statusUpper === "DITOLAK"
                            ? "bg-red-100 text-red-700"
                            : "bg-amber-100 text-amber-700";

                        return (
                          <tr key={idx} className="hover:bg-gray-50">
                            <td className="px-4 py-3.5 text-sm text-gray-500">
                              {izin.No || idx + 1}
                            </td>
                            <td className="px-4 py-3.5 text-sm">
                              <div className="font-semibold text-gray-900">
                                {izin["Nama Pegawai"]}
                              </div>
                              <div className="text-xs text-gray-500">{izin.NIK}</div>
                              <div className="text-[11px] text-indigo-600 font-medium mt-0.5">
                                {izin["Unit Kerja"]} • {izin["Area Penempatan"]}
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-sm font-medium text-indigo-700">
                              {izin["Jenis Izin"]}
                            </td>
                            <td className="px-4 py-3.5 text-sm text-gray-600">
                              <div>
                                {izin["Tanggal Mulai"]} s/d {izin["Tanggal Selesai"]}
                              </div>
                              <div className="text-xs text-gray-400">
                                ({izin["Hari di Bulan Ini"]} hari di bulan ini)
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-sm text-gray-700 max-w-xs truncate">
                              {izin.Alasan}
                            </td>
                            <td className="px-4 py-3.5 text-xs">
                              <span
                                className={`px-2.5 py-1 rounded-full font-bold ${badgeClass}`}
                              >
                                {statusUpper}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-xs text-gray-600">
                              <div className="font-semibold">
                                {izin["Disetujui Oleh"]}
                              </div>
                              <div className="text-gray-400">{izin["Catatan SPV"]}</div>
                            </td>
                            <td className="px-4 py-3.5 text-xs">
                              {izin["File Bukti"] && izin["File Bukti"] !== "-" ? (
                                <a
                                  href={izin["File Bukti"]}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-blue-600 hover:underline font-semibold"
                                >
                                  📎 Lihat Bukti
                                </a>
                              ) : (
                                <span className="text-gray-400">-</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-gray-400 py-8 text-center bg-gray-50 rounded-lg border border-dashed border-gray-200">
                  Tidak ada data pengajuan izin pada bulan {absenBulan}.
                </p>
              )}
            </div>
          </div>
        )}

      </main>
    </div>
  );
}