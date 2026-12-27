import bcrypt from 'bcryptjs';
import type { Database } from './client.js';
import { encryptHealthData } from '../utils/crypto.js';

function minutesAgoIso(mins: number): string {
  return new Date(Date.now() - mins * 60_000).toISOString();
}

function upcomingSlotIso(hoursFromNow: number, minuteMark: 0 | 30 = 0): string {
  const d = new Date();
  d.setUTCMinutes(0, 0, 0);
  d.setUTCHours(d.getUTCHours() + hoursFromNow);
  d.setUTCMinutes(minuteMark, 0, 0);
  return d.toISOString();
}

export async function seedDatabase(db: Database, forceReset = false): Promise<void> {
  if (forceReset) {
    await db.exec(`
      TRUNCATE TABLE ambulance_requests, appointments, triage_logs, users, doctors, ambulances, hospitals CASCADE;
    `);
  }

  const existing = await db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM hospitals');
  if (Number(existing.rows[0]?.count || 0) > 0) {
    // Ensure demo patient profiles are up to date on already-seeded databases
    const demoHashExisting = await bcrypt.hash('demo1234', 10);
    await db.query(
      `UPDATE users
       SET saved_landmark = COALESCE(saved_landmark, 'Sony World Signal, Koramangala'),
           saved_lat = COALESCE(saved_lat, 12.9352),
           saved_lng = COALESCE(saved_lng, 77.6245),
           emergency_contact_name = COALESCE(emergency_contact_name, 'Priya Sharma (Spouse)'),
           emergency_contact_phone = COALESCE(emergency_contact_phone, '+91-99001-88990'),
           blood_group = COALESCE(blood_group, 'O+'),
           encrypted_medical_alerts = COALESCE(encrypted_medical_alerts, $1)
       WHERE id = 'user-patient-1'`,
      [encryptHealthData('Penicillin allergy · Mild hypertension')],
    );
    await db.query(
      `INSERT INTO users
       (id, name, email, phone, role, password_hash, saved_landmark, saved_lat, saved_lng, emergency_contact_name, emergency_contact_phone, blood_group, encrypted_medical_alerts)
       VALUES ($1,$2,$3,$4,'patient',$5,$6,$7,$8,$9,$10,$11,$12)
       ON CONFLICT (id) DO NOTHING`,
      [
        'user-patient-2',
        'Kavya Nair',
        'kavya@smartcare.in',
        '+91-98450-55667',
        demoHashExisting,
        '100 Feet Road Metro, Indiranagar',
        12.9784,
        77.6408,
        'Rohan Nair (Brother)',
        '+91-98450-55668',
        'B+',
        encryptHealthData('Asthma inhaler carried'),
      ],
    );
    await db.query(
      `INSERT INTO users
       (id, name, email, phone, role, password_hash, hospital_id, doctor_id)
       VALUES ($1,$2,$3,$4,'doctor',$5,$6,$7)
       ON CONFLICT (id) DO NOTHING`,
      [
        'user-doc-manipal-cardio',
        'Dr. Ananya Rao · Cardiology',
        'doctor@manipal.smartcare.in',
        '+91-80-2502-4455',
        demoHashExisting,
        'hosp-manipal',
        'doc-manipal-cardio',
      ],
    );
    return;
  }

  const hospitals = [
    {
      id: 'hosp-manipal',
      name: 'Manipal Multispecialty Hospital',
      address: '98, HAL Old Airport Road, Kodihalli, Bengaluru 560017',
      area: 'Old Airport Road',
      landmark: 'Near Domlur Flyover',
      phone: '+91-80-2502-4444',
      lat: 12.9592,
      lng: 77.6480,
      specialties: ['Cardiology', 'Emergency & Trauma', 'Neurology', 'Orthopedics', 'General Medicine'],
      emergency_capable: true,
      emergency_beds_available: 6,
      availability_updated_at: minutesAgoIso(4),
    },
    {
      id: 'hosp-stjohns',
      name: "St. John's Medical Centre",
      address: 'Sarjapur Main Road, Koramangala, Bengaluru 560034',
      area: 'Koramangala',
      landmark: 'Opposite Koramangala Water Tank',
      phone: '+91-80-2206-5000',
      lat: 12.9298,
      lng: 77.6203,
      specialties: ['Cardiology', 'General Medicine', 'Pediatrics', 'Emergency & Trauma', 'Orthopedics', 'Dermatology'],
      emergency_capable: true,
      emergency_beds_available: 9,
      availability_updated_at: minutesAgoIso(7),
    },
    {
      id: 'hosp-apollo',
      name: 'Apollo Specialty Hospital',
      address: '21/2, 14th Cross, 3rd Block East, Jayanagar, Bengaluru 560011',
      area: 'Jayanagar',
      landmark: 'Near Madhavan Park',
      phone: '+91-80-2630-4050',
      lat: 12.9311,
      lng: 77.5855,
      specialties: ['Cardiology', 'Neurology', 'Orthopedics', 'ENT', 'General Medicine'],
      emergency_capable: true,
      emergency_beds_available: 4,
      availability_updated_at: minutesAgoIso(11),
    },
    {
      id: 'hosp-sakra',
      name: 'Sakra World Hospital',
      address: 'SY No. 52/2 & 52/3, Devarabeesanahalli, ORR, Bengaluru 560103',
      area: 'Bellandur / ORR',
      landmark: 'Opposite Intel Campus, Outer Ring Road',
      phone: '+91-80-4969-4969',
      lat: 12.9296,
      lng: 77.6845,
      specialties: ['Emergency & Trauma', 'Orthopedics', 'Neurology', 'Pediatrics', 'General Medicine'],
      emergency_capable: true,
      emergency_beds_available: 7,
      availability_updated_at: minutesAgoIso(5),
    },
    {
      id: 'hosp-fortis',
      name: 'Fortis Hospital Bannerghatta',
      address: '154/9, Bannerghatta Road, Opposite IIM-B, Bengaluru 560076',
      area: 'Bannerghatta Road',
      landmark: 'Opposite IIM Bangalore',
      phone: '+91-80-6621-4444',
      lat: 12.8950,
      lng: 77.5988,
      specialties: ['Cardiology', 'Neurology', 'Pediatrics', 'General Medicine', 'Emergency & Trauma'],
      emergency_capable: true,
      emergency_beds_available: 3,
      // Intentionally stale (> 30 mins) to demonstrate stale-data flagging & hospital refresh
      availability_updated_at: minutesAgoIso(95),
    },
    {
      id: 'hosp-indiranagar',
      name: 'Indiranagar Care Clinic & Diagnostics',
      address: '12th Main Road, HAL 2nd Stage, Indiranagar, Bengaluru 560038',
      area: 'Indiranagar',
      landmark: 'Near ESI Hospital Signal',
      phone: '+91-80-4123-7890',
      lat: 12.9718,
      lng: 77.6412,
      specialties: ['General Medicine', 'Pediatrics', 'Dermatology', 'ENT'],
      emergency_capable: false,
      emergency_beds_available: 0,
      availability_updated_at: minutesAgoIso(3),
    },
  ];

  for (const h of hospitals) {
    await db.query(
      `INSERT INTO hospitals
       (id, name, address, area, landmark, phone, lat, lng, specialties, emergency_capable, emergency_beds_available, availability_updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        h.id, h.name, h.address, h.area, h.landmark, h.phone,
        h.lat, h.lng, h.specialties, h.emergency_capable,
        h.emergency_beds_available, h.availability_updated_at,
      ],
    );
  }

  const doctors = [
    // Manipal
    { id: 'doc-manipal-cardio', hospital_id: 'hosp-manipal', name: 'Dr. Ananya Rao', qualification: 'MD, DM (Cardiology)', specialty: 'Cardiology', fee: 900, minsAgo: 4 },
    { id: 'doc-manipal-neuro', hospital_id: 'hosp-manipal', name: 'Dr. Vikram Deshmukh', qualification: 'MD, DM (Neurology)', specialty: 'Neurology', fee: 950, minsAgo: 6 },
    { id: 'doc-manipal-ortho', hospital_id: 'hosp-manipal', name: 'Dr. Karthik Menon', qualification: 'MS (Orthopedics)', specialty: 'Orthopedics', fee: 800, minsAgo: 4 },
    { id: 'doc-manipal-gen', hospital_id: 'hosp-manipal', name: 'Dr. Meera Krishnan', qualification: 'MD (Internal Medicine)', specialty: 'General Medicine', fee: 600, minsAgo: 5 },
    // St. John's
    { id: 'doc-stjohns-cardio', hospital_id: 'hosp-stjohns', name: 'Dr. Rajeshwar Nair', qualification: 'MD, DM (Cardiology)', specialty: 'Cardiology', fee: 650, minsAgo: 7 },
    { id: 'doc-stjohns-gen', hospital_id: 'hosp-stjohns', name: 'Dr. Priya Subramanian', qualification: 'MD (General Medicine)', specialty: 'General Medicine', fee: 450, minsAgo: 7 },
    { id: 'doc-stjohns-peds', hospital_id: 'hosp-stjohns', name: 'Dr. Sneha Kulkarni', qualification: 'MD (Pediatrics)', specialty: 'Pediatrics', fee: 500, minsAgo: 8 },
    { id: 'doc-stjohns-derm', hospital_id: 'hosp-stjohns', name: 'Dr. Farhan Siddiqui', qualification: 'MD (Dermatology)', specialty: 'Dermatology', fee: 550, minsAgo: 9 },
    // Apollo
    { id: 'doc-apollo-cardio', hospital_id: 'hosp-apollo', name: 'Dr. Arjun Shetty', qualification: 'MD, DM (Cardiology)', specialty: 'Cardiology', fee: 1000, minsAgo: 11 },
    { id: 'doc-apollo-ent', hospital_id: 'hosp-apollo', name: 'Dr. Kavitha Iyer', qualification: 'MS (ENT)', specialty: 'ENT', fee: 750, minsAgo: 11 },
    { id: 'doc-apollo-ortho', hospital_id: 'hosp-apollo', name: 'Dr. Sandeep Joshi', qualification: 'MS (Orthopedics)', specialty: 'Orthopedics', fee: 850, minsAgo: 12 },
    // Sakra
    { id: 'doc-sakra-ortho', hospital_id: 'hosp-sakra', name: 'Dr. Harish Gowda', qualification: 'MS, DNB (Orthopedics)', specialty: 'Orthopedics', fee: 850, minsAgo: 5 },
    { id: 'doc-sakra-neuro', hospital_id: 'hosp-sakra', name: 'Dr. Divya Bhat', qualification: 'DM (Neurology)', specialty: 'Neurology', fee: 900, minsAgo: 5 },
    { id: 'doc-sakra-peds', hospital_id: 'hosp-sakra', name: 'Dr. Rohan Verma', qualification: 'MD (Pediatrics)', specialty: 'Pediatrics', fee: 650, minsAgo: 6 },
    // Fortis (Stale availability)
    { id: 'doc-fortis-cardio', hospital_id: 'hosp-fortis', name: 'Dr. Suresh Hegde', qualification: 'MD, DM (Cardiology)', specialty: 'Cardiology', fee: 950, minsAgo: 95 },
    { id: 'doc-fortis-gen', hospital_id: 'hosp-fortis', name: 'Dr. Nidhi Sharma', qualification: 'MD (Internal Medicine)', specialty: 'General Medicine', fee: 700, minsAgo: 95 },
    // Indiranagar Care Clinic
    { id: 'doc-indira-gen', hospital_id: 'hosp-indiranagar', name: 'Dr. Aditi Chatterjee', qualification: 'MBBS, MD (Family Medicine)', specialty: 'General Medicine', fee: 500, minsAgo: 3 },
    { id: 'doc-indira-ent', hospital_id: 'hosp-indiranagar', name: 'Dr. Pranav Desai', qualification: 'MS (ENT)', specialty: 'ENT', fee: 600, minsAgo: 3 },
    { id: 'doc-indira-derm', hospital_id: 'hosp-indiranagar', name: 'Dr. Ritu Agarwal', qualification: 'MD (Dermatology)', specialty: 'Dermatology', fee: 650, minsAgo: 4 },
  ];

  for (const d of doctors) {
    await db.query(
      `INSERT INTO doctors
       (id, hospital_id, name, qualification, specialty, consultation_fee_inr, slot_duration_mins, availability_updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,30,$7)`,
      [d.id, d.hospital_id, d.name, d.qualification, d.specialty, d.fee, minutesAgoIso(d.minsAgo)],
    );
  }

  const ambulances = [
    {
      id: 'amb-1',
      vehicle_number: 'KA-01-AG-1081',
      operator_name: 'RapidAid Emergency Services',
      driver_name: 'Ramesh Kumar',
      phone: '+91-98450-10801',
      has_paramedic: true,
      ambulance_type: 'ALS (Paramedic + ICU)',
      base_area: 'Koramangala',
      lat: 12.9345,
      lng: 77.6215,
    },
    {
      id: 'amb-2',
      vehicle_number: 'KA-03-EM-2045',
      operator_name: 'LifeLine Ambulance Network',
      driver_name: 'Manjunath S.',
      phone: '+91-98450-10802',
      has_paramedic: true,
      ambulance_type: 'ALS (Paramedic + Cardiac)',
      base_area: 'Indiranagar',
      lat: 12.9715,
      lng: 77.6410,
    },
    {
      id: 'amb-3',
      vehicle_number: 'KA-05-AM-8832',
      operator_name: 'CityCare Patient Transport',
      driver_name: 'Imran Pasha',
      phone: '+91-98450-10803',
      has_paramedic: false,
      ambulance_type: 'BLS (Basic Oxygen)',
      base_area: 'Jayanagar',
      lat: 12.9285,
      lng: 77.5840,
    },
    {
      id: 'amb-4',
      vehicle_number: 'KA-51-EM-4410',
      operator_name: 'ORR Trauma Response',
      driver_name: 'Venkatesh R.',
      phone: '+91-98450-10804',
      has_paramedic: true,
      ambulance_type: 'ALS (Paramedic + Trauma)',
      base_area: 'Bellandur / ORR',
      lat: 12.9290,
      lng: 77.6790,
    },
  ];

  for (const a of ambulances) {
    await db.query(
      `INSERT INTO ambulances
       (id, vehicle_number, operator_name, driver_name, phone, has_paramedic, ambulance_type, base_area, lat, lng, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'available')`,
      [
        a.id, a.vehicle_number, a.operator_name, a.driver_name, a.phone,
        a.has_paramedic, a.ambulance_type, a.base_area, a.lat, a.lng,
      ],
    );
  }

  const demoHash = await bcrypt.hash('demo1234', 10);
  const users = [
    {
      id: 'user-patient-1',
      name: 'Aarav Sharma',
      email: 'patient@smartcare.in',
      phone: '+91-99001-12233',
      role: 'patient',
      hospital_id: null,
      ambulance_id: null,
      saved_landmark: 'Sony World Signal, Koramangala',
      saved_lat: 12.9352,
      saved_lng: 77.6245,
      emergency_contact_name: 'Priya Sharma (Spouse)',
      emergency_contact_phone: '+91-99001-88990',
      blood_group: 'O+',
      encrypted_medical_alerts: encryptHealthData('Penicillin allergy · Mild hypertension'),
    },
    {
      id: 'user-patient-2',
      name: 'Kavya Nair',
      email: 'kavya@smartcare.in',
      phone: '+91-98450-55667',
      role: 'patient',
      hospital_id: null,
      ambulance_id: null,
      saved_landmark: '100 Feet Road Metro, Indiranagar',
      saved_lat: 12.9784,
      saved_lng: 77.6408,
      emergency_contact_name: 'Rohan Nair (Brother)',
      emergency_contact_phone: '+91-98450-55668',
      blood_group: 'B+',
      encrypted_medical_alerts: encryptHealthData('Asthma inhaler carried'),
    },
    {
      id: 'user-doc-manipal-cardio',
      name: 'Dr. Ananya Rao · Cardiology',
      email: 'doctor@manipal.smartcare.in',
      phone: '+91-80-2502-4455',
      role: 'doctor',
      hospital_id: 'hosp-manipal',
      ambulance_id: null,
      doctor_id: 'doc-manipal-cardio',
      saved_landmark: null,
      saved_lat: null,
      saved_lng: null,
      emergency_contact_name: null,
      emergency_contact_phone: null,
      blood_group: null,
      encrypted_medical_alerts: null,
    },
    {
      id: 'user-hosp-manipal',
      name: 'Manipal Front Desk',
      email: 'hospital@manipal.smartcare.in',
      phone: '+91-80-2502-4444',
      role: 'hospital_admin',
      hospital_id: 'hosp-manipal',
      ambulance_id: null,
      saved_landmark: null,
      saved_lat: null,
      saved_lng: null,
      emergency_contact_name: null,
      emergency_contact_phone: null,
      blood_group: null,
      encrypted_medical_alerts: null,
    },
    {
      id: 'user-hosp-fortis',
      name: 'Fortis Front Desk',
      email: 'hospital@fortis.smartcare.in',
      phone: '+91-80-6621-4444',
      role: 'hospital_admin',
      hospital_id: 'hosp-fortis',
      ambulance_id: null,
      saved_landmark: null,
      saved_lat: null,
      saved_lng: null,
      emergency_contact_name: null,
      emergency_contact_phone: null,
      blood_group: null,
      encrypted_medical_alerts: null,
    },
    {
      id: 'user-amb-1',
      name: 'Ramesh Kumar (KA-01-AG-1081)',
      email: 'driver1@smartcare.in',
      phone: '+91-98450-10801',
      role: 'ambulance_operator',
      hospital_id: null,
      ambulance_id: 'amb-1',
      saved_landmark: null,
      saved_lat: null,
      saved_lng: null,
      emergency_contact_name: null,
      emergency_contact_phone: null,
      blood_group: null,
      encrypted_medical_alerts: null,
    },
    {
      id: 'user-amb-2',
      name: 'Manjunath S. (KA-03-EM-2045)',
      email: 'driver2@smartcare.in',
      phone: '+91-98450-10802',
      role: 'ambulance_operator',
      hospital_id: null,
      ambulance_id: 'amb-2',
      saved_landmark: null,
      saved_lat: null,
      saved_lng: null,
      emergency_contact_name: null,
      emergency_contact_phone: null,
      blood_group: null,
      encrypted_medical_alerts: null,
    },
  ];

  for (const u of users) {
    await db.query(
      `INSERT INTO users
       (id, name, email, phone, role, password_hash, hospital_id, ambulance_id, doctor_id, saved_landmark, saved_lat, saved_lng, emergency_contact_name, emergency_contact_phone, blood_group, encrypted_medical_alerts)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
      [
        u.id, u.name, u.email, u.phone, u.role, demoHash,
        u.hospital_id, u.ambulance_id, (u as { doctor_id?: string | null }).doctor_id ?? null,
        u.saved_landmark, u.saved_lat, u.saved_lng,
        u.emergency_contact_name, u.emergency_contact_phone, u.blood_group, u.encrypted_medical_alerts,
      ],
    );
  }

  // Seed 2 existing bookings so slot availability clearly shows booked vs open slots
  const slot1Start = upcomingSlotIso(1, 0);
  const slot1End = new Date(new Date(slot1Start).getTime() + 30 * 60_000).toISOString();
  const slot2Start = upcomingSlotIso(2, 30);
  const slot2End = new Date(new Date(slot2Start).getTime() + 30 * 60_000).toISOString();

  await db.query(
    `INSERT INTO appointments
     (id, doctor_id, hospital_id, patient_name, patient_phone, encrypted_notes, consent_given_at, slot_start, slot_end, status)
     VALUES ($1,$2,$3,$4,$5,$6,NOW(),$7,$8,'confirmed')`,
    [
      'appt-seed-1',
      'doc-manipal-cardio',
      'hosp-manipal',
      'Raghavendra M.',
      '+91-98451-33445',
      encryptHealthData('Routine follow-up after mild palpitations'),
      slot1Start,
      slot1End,
    ],
  );

  await db.query(
    `INSERT INTO appointments
     (id, doctor_id, hospital_id, patient_name, patient_phone, encrypted_notes, consent_given_at, slot_start, slot_end, status)
     VALUES ($1,$2,$3,$4,$5,$6,NOW(),$7,$8,'confirmed')`,
    [
      'appt-seed-2',
      'doc-stjohns-gen',
      'hosp-stjohns',
      'Lakshmi Devi',
      '+91-98452-66778',
      encryptHealthData('3-day low fever and fatigue'),
      slot2Start,
      slot2End,
    ],
  );
}
