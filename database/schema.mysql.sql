-- Gun's Taekwondo Management System — skema MySQL / MariaDB
--
-- Opsional: api.php membuat tabel-tabel ini secara otomatis saat pertama kali dijalankan.
-- File ini disediakan bila Anda ingin membuatnya manual lewat phpMyAdmin.
-- Akun awal (admin/pelatih/atlet) juga dibuat otomatis oleh api.php bila tabel users kosong.

CREATE TABLE IF NOT EXISTS users (
  email         VARCHAR(190) NOT NULL PRIMARY KEY,
  password_hash VARCHAR(255) NOT NULL,
  name          VARCHAR(190) NOT NULL,
  role          VARCHAR(20)  NOT NULL,            -- Admin | Pelatih | Atlet
  phone         VARCHAR(40)  NOT NULL DEFAULT '',
  belt          VARCHAR(40)  NOT NULL DEFAULT 'Putih',
  contingent_id VARCHAR(64)  NOT NULL DEFAULT '', -- id dojang
  status        VARCHAR(20)  NOT NULL DEFAULT 'Aktif', -- Aktif | Pending | Tidak Aktif
  height        VARCHAR(10)  NOT NULL DEFAULT '',
  weight        VARCHAR(10)  NOT NULL DEFAULT '',
  created_at    VARCHAR(32)  NOT NULL DEFAULT '',
  updated_at    VARCHAR(32)  NOT NULL DEFAULT ''
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Dokumen JSON per koleksi:
--   dojang, schedules, tournaments, coach_athletes, fees, transactions,
--   attendance, assessments, athlete_notes
CREATE TABLE IF NOT EXISTS collections (
  name       VARCHAR(64) NOT NULL PRIMARY KEY,
  data       LONGTEXT    NOT NULL,
  updated_at VARCHAR(32) NOT NULL DEFAULT ''
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS login_attempts (
  id         VARCHAR(190) NOT NULL PRIMARY KEY,
  attempts   INTEGER      NOT NULL DEFAULT 0,
  locked_til INTEGER      NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
