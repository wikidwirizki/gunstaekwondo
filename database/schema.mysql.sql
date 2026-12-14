-- Sistem Manajemen Dojang (multi-academy) — skema MySQL / MariaDB (versi skema 3)
--
-- Opsional: api.php membuat tabel-tabel ini secara otomatis saat pertama kali dijalankan,
-- termasuk memindahkan data versi lama (tabel `collections`). File ini untuk pembuatan manual
-- lewat phpMyAdmin. Tidak ada akun bawaan: saat pertama dibuka, aplikasi meminta pembuatan Super Admin.
-- Setiap tabel data memiliki academy_id; semua kueri dibatasi ke academy pengguna yang login.
-- Kolom `version` dipakai untuk mencegah dua orang menimpa perubahan satu sama lain.

-- Versi skema (schema_version).
CREATE TABLE IF NOT EXISTS meta (
  name VARCHAR(64) NOT NULL PRIMARY KEY,
  value VARCHAR(255) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Academy (tenant). slug = kode untuk tautan pendaftaran; status: Aktif | Nonaktif; logo = file unggahan atau path.
CREATE TABLE IF NOT EXISTS academies (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  slug VARCHAR(80) NOT NULL,
  city VARCHAR(120) NOT NULL,
  phone VARCHAR(40) NOT NULL,
  logo VARCHAR(200) NOT NULL,
  status VARCHAR(20) NOT NULL,
  created_at VARCHAR(32) NOT NULL,
  version INTEGER NOT NULL,
  updated_at VARCHAR(32) NOT NULL,
  CONSTRAINT uq_academies_0 UNIQUE (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Akun. role: Super Admin | Admin | Pelatih | Atlet; academy_id kosong untuk Super Admin; status: Aktif | Pending | Tidak Aktif; contingent_id = id dojang.
CREATE TABLE IF NOT EXISTS users (
  email VARCHAR(190) NOT NULL PRIMARY KEY,
  password_hash VARCHAR(255) NOT NULL,
  name VARCHAR(190) NOT NULL,
  role VARCHAR(20) NOT NULL,
  phone VARCHAR(40) NOT NULL,
  belt VARCHAR(40) NOT NULL,
  contingent_id VARCHAR(64) NOT NULL,
  status VARCHAR(20) NOT NULL,
  height VARCHAR(10) NOT NULL,
  weight VARCHAR(10) NOT NULL,
  created_at VARCHAR(32) NOT NULL,
  updated_at VARCHAR(32) NOT NULL,
  academy_id VARCHAR(64) NOT NULL DEFAULT '',
  KEY ix_users_role (role),
  KEY ix_users_acad (academy_id, role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Pembatasan percobaan login/reset (id = sha1).
CREATE TABLE IF NOT EXISTS login_attempts (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  attempts INTEGER NOT NULL,
  locked_til INTEGER NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS dojang (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  region VARCHAR(120) NOT NULL,
  description TEXT NOT NULL,
  version INTEGER NOT NULL,
  updated_at VARCHAR(32) NOT NULL,
  academy_id VARCHAR(64) NOT NULL DEFAULT '',
  KEY ix_dojang_acad (academy_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Jadwal latihan. date = YYYY-MM-DD.
CREATE TABLE IF NOT EXISTS schedules (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  type VARCHAR(40) NOT NULL,
  date VARCHAR(10) NOT NULL,
  time VARCHAR(40) NOT NULL,
  coach_email VARCHAR(190) NOT NULL,
  class_name VARCHAR(80) NOT NULL,
  contingent_id VARCHAR(64) NOT NULL,
  status VARCHAR(20) NOT NULL,
  version INTEGER NOT NULL,
  updated_at VARCHAR(32) NOT NULL,
  academy_id VARCHAR(64) NOT NULL DEFAULT '',
  KEY ix_schedules_date (date),
  KEY ix_schedules_coach (coach_email, date),
  KEY ix_schedules_acad (academy_id, date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS tournaments (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  date VARCHAR(10) NOT NULL,
  location VARCHAR(160) NOT NULL,
  status VARCHAR(20) NOT NULL,
  description TEXT NOT NULL,
  version INTEGER NOT NULL,
  updated_at VARCHAR(32) NOT NULL,
  academy_id VARCHAR(64) NOT NULL DEFAULT '',
  KEY ix_tournaments_date (date),
  KEY ix_tournaments_acad (academy_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Peserta turnamen (satu atlet sekali per turnamen).
CREATE TABLE IF NOT EXISTS tournament_participants (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  tournament_id VARCHAR(64) NOT NULL,
  athlete_email VARCHAR(190) NOT NULL,
  category VARCHAR(120) NOT NULL,
  status VARCHAR(20) NOT NULL,
  version INTEGER NOT NULL,
  updated_at VARCHAR(32) NOT NULL,
  academy_id VARCHAR(64) NOT NULL DEFAULT '',
  CONSTRAINT uq_tournament_participants_0 UNIQUE (tournament_id, athlete_email),
  KEY ix_tournament_participants_athlete (athlete_email),
  KEY ix_tournament_participants_acad (academy_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Relasi pelatih ↔ atlet binaan.
CREATE TABLE IF NOT EXISTS coach_athletes (
  coach_email VARCHAR(190) NOT NULL,
  athlete_email VARCHAR(190) NOT NULL,
  academy_id VARCHAR(64) NOT NULL DEFAULT '',
  PRIMARY KEY (coach_email, athlete_email),
  KEY ix_coach_athletes_athlete (athlete_email),
  KEY ix_coach_athletes_acad (academy_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Iuran. status: Belum Lunas | Menunggu Verifikasi | Lunas; paid_date = tanggal bayar.
CREATE TABLE IF NOT EXISTS fees (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  member_email VARCHAR(190) NOT NULL,
  period VARCHAR(60) NOT NULL,
  amount BIGINT NOT NULL,
  due_date VARCHAR(10) NOT NULL,
  paid_date VARCHAR(10) NOT NULL,
  status VARCHAR(30) NOT NULL,
  payment_method VARCHAR(30) NOT NULL,
  proof VARCHAR(200) NOT NULL,
  submitted_at VARCHAR(32) NOT NULL,
  verified_by VARCHAR(190) NOT NULL,
  version INTEGER NOT NULL,
  updated_at VARCHAR(32) NOT NULL,
  academy_id VARCHAR(64) NOT NULL DEFAULT '',
  KEY ix_fees_member (member_email, status),
  KEY ix_fees_status (status, due_date),
  KEY ix_fees_acad (academy_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Buku kas. fee_id terisi untuk pemasukan otomatis dari iuran lunas (unik).
CREATE TABLE IF NOT EXISTS transactions (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  date VARCHAR(10) NOT NULL,
  type VARCHAR(20) NOT NULL,
  category VARCHAR(40) NOT NULL,
  description VARCHAR(255) NOT NULL,
  amount BIGINT NOT NULL,
  member_email VARCHAR(190) NOT NULL,
  fee_id VARCHAR(64) NULL,
  version INTEGER NOT NULL,
  updated_at VARCHAR(32) NOT NULL,
  academy_id VARCHAR(64) NOT NULL DEFAULT '',
  CONSTRAINT uq_transactions_0 UNIQUE (fee_id),
  KEY ix_transactions_date (date),
  KEY ix_transactions_type (type, date),
  KEY ix_transactions_acad (academy_id, date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Absensi: satu baris per atlet per jadwal per tanggal.
CREATE TABLE IF NOT EXISTS attendance (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  schedule_id VARCHAR(64) NOT NULL,
  athlete_email VARCHAR(190) NOT NULL,
  date VARCHAR(10) NOT NULL,
  status VARCHAR(10) NOT NULL,
  updated_by VARCHAR(190) NOT NULL,
  version INTEGER NOT NULL,
  updated_at VARCHAR(32) NOT NULL,
  academy_id VARCHAR(64) NOT NULL DEFAULT '',
  CONSTRAINT uq_attendance_0 UNIQUE (schedule_id, date, athlete_email),
  KEY ix_attendance_athlete (athlete_email, date),
  KEY ix_attendance_acad (academy_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Raport: 7 aspek bernilai 0–100, final_score dihitung server.
CREATE TABLE IF NOT EXISTS assessments (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  athlete_email VARCHAR(190) NOT NULL,
  period VARCHAR(20) NOT NULL,
  date VARCHAR(10) NOT NULL,
  technique INTEGER NOT NULL,
  physical INTEGER NOT NULL,
  tactical INTEGER NOT NULL,
  discipline INTEGER NOT NULL,
  attendance INTEGER NOT NULL,
  mental INTEGER NOT NULL,
  development INTEGER NOT NULL,
  final_score INTEGER NOT NULL,
  notes TEXT NOT NULL,
  recommendation TEXT NOT NULL,
  coach_name VARCHAR(190) NOT NULL,
  coach_email VARCHAR(190) NOT NULL,
  version INTEGER NOT NULL,
  updated_at VARCHAR(32) NOT NULL,
  academy_id VARCHAR(64) NOT NULL DEFAULT '',
  KEY ix_assessments_athlete (athlete_email, date),
  KEY ix_assessments_acad (academy_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Catatan perkembangan atlet (id = email atlet).
CREATE TABLE IF NOT EXISTS athlete_notes (
  id VARCHAR(190) NOT NULL PRIMARY KEY,
  category VARCHAR(120) NOT NULL,
  target VARCHAR(200) NOT NULL,
  note TEXT NOT NULL,
  updated_by VARCHAR(190) NOT NULL,
  version INTEGER NOT NULL,
  updated_at VARCHAR(32) NOT NULL,
  academy_id VARCHAR(64) NOT NULL DEFAULT '',
  KEY ix_athlete_notes_acad (academy_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
