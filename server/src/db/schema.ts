export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS hospitals (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  address TEXT NOT NULL,
  area TEXT NOT NULL,
  landmark TEXT NOT NULL,
  phone TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  specialties TEXT[] NOT NULL DEFAULT '{}',
  emergency_capable BOOLEAN NOT NULL DEFAULT TRUE,
  emergency_beds_available INTEGER NOT NULL DEFAULT 0,
  availability_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS doctors (
  id TEXT PRIMARY KEY,
  hospital_id TEXT NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  qualification TEXT NOT NULL,
  specialty TEXT NOT NULL,
  consultation_fee_inr INTEGER NOT NULL DEFAULT 500,
  slot_duration_mins INTEGER NOT NULL DEFAULT 30,
  availability_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS ambulances (
  id TEXT PRIMARY KEY,
  vehicle_number TEXT UNIQUE NOT NULL,
  operator_name TEXT NOT NULL,
  driver_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  has_paramedic BOOLEAN NOT NULL DEFAULT FALSE,
  ambulance_type TEXT NOT NULL DEFAULT 'BLS',
  base_area TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  status TEXT NOT NULL DEFAULT 'available'
    CHECK (status IN ('available', 'busy', 'offline')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  phone TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('patient', 'doctor', 'hospital_admin', 'ambulance_operator')),
  password_hash TEXT NOT NULL,
  hospital_id TEXT REFERENCES hospitals(id) ON DELETE SET NULL,
  ambulance_id TEXT REFERENCES ambulances(id) ON DELETE SET NULL,
  doctor_id TEXT REFERENCES doctors(id) ON DELETE SET NULL,
  saved_landmark TEXT,
  saved_lat DOUBLE PRECISION,
  saved_lng DOUBLE PRECISION,
  emergency_contact_name TEXT,
  emergency_contact_phone TEXT,
  blood_group TEXT,
  encrypted_medical_alerts TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Safe idempotent migrations for existing local PGlite databases
ALTER TABLE users ADD COLUMN IF NOT EXISTS doctor_id TEXT REFERENCES doctors(id) ON DELETE SET NULL;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('patient', 'doctor', 'hospital_admin', 'ambulance_operator'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS saved_landmark TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS saved_lat DOUBLE PRECISION;
ALTER TABLE users ADD COLUMN IF NOT EXISTS saved_lng DOUBLE PRECISION;
ALTER TABLE users ADD COLUMN IF NOT EXISTS emergency_contact_name TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS emergency_contact_phone TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS blood_group TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS encrypted_medical_alerts TEXT;

CREATE TABLE IF NOT EXISTS appointments (
  id TEXT PRIMARY KEY,
  doctor_id TEXT NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  hospital_id TEXT NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
  patient_name TEXT NOT NULL,
  patient_phone TEXT NOT NULL,
  encrypted_notes TEXT,
  triage_log_id TEXT,
  consent_given_at TIMESTAMPTZ NOT NULL,
  slot_start TIMESTAMPTZ NOT NULL,
  slot_end TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'confirmed'
    CHECK (status IN ('confirmed', 'completed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Core database-enforced double-booking guarantee (exact spec invariant)
CREATE UNIQUE INDEX IF NOT EXISTS one_active_booking_per_slot
ON appointments (doctor_id, slot_start)
WHERE status <> 'cancelled';

CREATE TABLE IF NOT EXISTS triage_logs (
  id TEXT PRIMARY KEY,
  rule_version TEXT NOT NULL,
  answers_json JSONB NOT NULL,
  red_flag_triggered BOOLEAN NOT NULL DEFAULT FALSE,
  red_flag_reason TEXT,
  suggested_specialty TEXT NOT NULL,
  urgency TEXT NOT NULL CHECK (urgency IN ('emergency', 'urgent', 'routine')),
  explanation TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ambulance_requests (
  id TEXT PRIMARY KEY,
  ambulance_id TEXT REFERENCES ambulances(id) ON DELETE SET NULL,
  offered_to_ambulance_id TEXT REFERENCES ambulances(id) ON DELETE SET NULL,
  destination_hospital_id TEXT REFERENCES hospitals(id) ON DELETE SET NULL,
  caller_name TEXT,
  caller_phone TEXT,
  pickup_lat DOUBLE PRECISION NOT NULL,
  pickup_lng DOUBLE PRECISION NOT NULL,
  pickup_landmark TEXT NOT NULL,
  red_flag_reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested', 'accepted', 'on_the_way', 'picked_up', 'arrived', 'cancelled')),
  escalation_count INTEGER NOT NULL DEFAULT 0,
  rejected_ambulance_ids TEXT[] NOT NULL DEFAULT '{}',
  offer_expires_at TIMESTAMPTZ,
  hospital_alerted BOOLEAN NOT NULL DEFAULT FALSE,
  hospital_acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Core database-enforced ambulance exclusivity invariant:
-- An ambulance can hold at most ONE active request at any time.
CREATE UNIQUE INDEX IF NOT EXISTS one_active_request_per_ambulance
ON ambulance_requests (ambulance_id)
WHERE status IN ('accepted', 'on_the_way', 'picked_up');
`;
