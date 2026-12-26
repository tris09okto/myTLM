-- Matches stok_mitra.sql supplied 2026-12-26.
-- Schema only; existing records are preserved. Safe to rerun.
CREATE TABLE IF NOT EXISTS `stok_mitra` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `id_mitra` int(11) NOT NULL,
  `nama_barang` varchar(255) NOT NULL,
  `jumlah_stok` int(11) NOT NULL DEFAULT 0,
  `created_by` varchar(100) DEFAULT NULL,
  `updated_by` varchar(100) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_mitra_barang` (`id_mitra`, `nama_barang`),
  KEY `idx_stok_id_mitra` (`id_mitra`),
  CONSTRAINT `fk_stok_mitra_mitra` FOREIGN KEY (`id_mitra`) REFERENCES `mitra` (`id`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
