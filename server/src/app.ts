import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import type { Database } from './db/client.js';
import { config } from './config.js';
import { BENGALURU_LANDMARKS } from './data/landmarks.js';
import { CLINICAL_EVAL_DATASET, type SupportedLanguage } from './ai/clinicalDataset.js';
import { runMultilingualCareAgent } from './ai/geminiAgent.js';
import { runClinicalBenchmark } from './ai/benchmark.js';
import {
  evaluateTriage,
  getTriageQuestionnaireSchema,
  type TriageInput,
} from './triage/rules.js';
import { rankHospitals } from './services/ranking.js';
import { findNextAvailableSlot, getDoctorSlots } from './services/slots.js';
import {
  AmbulanceDispatchService,
  type AmbulanceRequestStatus,
} from './services/ambulanceDispatch.js';
import { eventBus } from './services/events.js';
import { decryptHealthData, encryptHealthData } from './utils/crypto.js';
import {
  optionalAuth,
  requireRole,
  signToken,
  type AuthenticatedRequest,
  type AuthUser,
} from './middleware/auth.js';

export interface AppContext {
  app: express.Express;
  dispatchService: AmbulanceDispatchService;
}

const redFlagSchema = z.enum(['yes', 'no', 'unsure']);

const triageBodySchema = z.object({
  redFlags: z.object({
    chestPain: redFlagSchema,
    breathingDifficulty: redFlagSchema,
    heavyBleeding: redFlagSchema,
    unconsciousness: redFlagSchema,
    strokeSigns: redFlagSchema,
  }),
  primaryArea: z
    .enum([
      'heart_palpitations',
      'headache_dizziness',
      'bone_joint_injury',
      'child_symptoms',
      'ear_nose_throat',
      'skin_rash',
      'fever_stomach_general',
      'unsure',
    ])
    .optional(),
  severity: z.enum(['mild', 'moderate', 'severe', 'unsure']).optional(),
  duration: z.enum(['less_than_24h', '1_to_3_days', 'more_than_3_days']).optional(),
  ageGroup: z.enum(['child_under_12', 'adult', 'senior_65_plus']).optional(),
});

const appointmentBodySchema = z.object({
  doctorId: z.string().min(1),
  slotStart: z.string().datetime(),
  patientName: z.string().trim().min(2).max(120),
  patientPhone: z.string().trim().min(7).max(20),
  notes: z.string().max(600).optional(),
  triageLogId: z.string().optional(),
  consentGiven: z.literal(true, {
    errorMap: () => ({
      message: 'Explicit consent under DPDP Act 2023 is required before storing booking details.',
    }),
  }),
});

const emergencyRequestBodySchema = z.object({
  pickupLat: z.number().min(-90).max(90),
  pickupLng: z.number().min(-180).max(180),
  pickupLandmark: z.string().trim().min(2).max(200),
  callerName: z.string().trim().max(120).optional(),
  callerPhone: z.string().trim().max(25).optional(),
  redFlagReason: z.string().trim().max(300).optional(),
  destinationHospitalId: z.string().optional(),
  autoAssign: z.boolean().optional(),
});

export function createApp(
  db: Database,
  options?: { escalationTimeoutMs?: number },
): AppContext {
  const app = express();
  const dispatchService = new AmbulanceDispatchService(db, options?.escalationTimeoutMs);

  app.use(cors());
  app.use(express.json());
  app.use(optionalAuth);

  // Health & Reference Data
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'SmartCare AI API', timestamp: new Date().toISOString() });
  });

  app.get('/api/landmarks', (_req, res) => {
    res.json({ landmarks: BENGALURU_LANDMARKS });
  });

  // Real-Time Server-Sent Events
  app.get('/api/events', (req, res) => {
    const unsubscribe = eventBus.subscribe(res);
    req.on('close', unsubscribe);
  });

  interface UserDbRow {
    id: string;
    name: string;
    email: string;
    phone: string;
    role: AuthUser['role'];
    password_hash?: string;
    hospital_id: string | null;
    ambulance_id: string | null;
    doctor_id: string | null;
    saved_landmark: string | null;
    saved_lat: number | null;
    saved_lng: number | null;
    emergency_contact_name: string | null;
    emergency_contact_phone: string | null;
    blood_group: string | null;
    encrypted_medical_alerts: string | null;
  }

  function toAuthUser(row: UserDbRow): AuthUser {
    const base: AuthUser = {
      id: row.id,
      name: row.name,
      email: row.email,
      phone: row.phone,
      role: row.role,
      hospitalId: row.hospital_id,
      ambulanceId: row.ambulance_id,
      doctorId: row.doctor_id ?? null,
    };
    if (row.role === 'patient') {
      base.patientProfile = {
        savedLandmark: row.saved_landmark,
        savedLat: row.saved_lat,
        savedLng: row.saved_lng,
        emergencyContactName: row.emergency_contact_name,
        emergencyContactPhone: row.emergency_contact_phone,
        bloodGroup: row.blood_group,
        medicalAlerts: decryptHealthData(row.encrypted_medical_alerts),
      };
    }
    return base;
  }

  // Auth & Demo Role Switcher
  app.get('/api/auth/demo-accounts', async (_req, res) => {
    const rows = await db.query<UserDbRow>(
      `SELECT id, name, email, phone, role, hospital_id, ambulance_id, doctor_id,
              saved_landmark, saved_lat, saved_lng, emergency_contact_name,
              emergency_contact_phone, blood_group, encrypted_medical_alerts
       FROM users
       ORDER BY role, name`,
    );
    res.json({
      accounts: rows.rows.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        phone: u.phone,
        role: u.role,
        hospitalId: u.hospital_id,
        ambulanceId: u.ambulance_id,
        doctorId: u.doctor_id ?? null,
      })),
    });
  });

  app.get('/api/auth/me', async (req: AuthenticatedRequest, res) => {
    if (!req.user) {
      res.status(401).json({ error: 'Not signed in.' });
      return;
    }
    const rowRes = await db.query<UserDbRow>(`SELECT * FROM users WHERE id = $1`, [req.user.id]);
    if (!rowRes.rows[0]) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    res.json({ user: toAuthUser(rowRes.rows[0]) });
  });

  app.post('/api/auth/login', async (req, res) => {
    const parsed = z
      .object({
        identifier: z.string().trim().min(3).optional(),
        email: z.string().trim().min(3).optional(),
        password: z.string().min(4),
      })
      .safeParse(req.body);
    const loginId = parsed.success ? parsed.data.identifier || parsed.data.email : undefined;
    if (!parsed.success || !loginId) {
      res.status(400).json({ error: 'Email or phone number and password are required.' });
      return;
    }

    const normalizedPhone = loginId.replace(/[\s\-()]/g, '');
    const rowRes = await db.query<UserDbRow>(
      `SELECT * FROM users
       WHERE LOWER(email) = LOWER($1)
          OR REPLACE(REPLACE(REPLACE(REPLACE(phone, ' ', ''), '-', ''), '(', ''), ')', '') = $2`,
      [loginId, normalizedPhone],
    );

    const userRow = rowRes.rows[0];
    if (
      !userRow ||
      !userRow.password_hash ||
      !(await bcrypt.compare(parsed.data.password, userRow.password_hash))
    ) {
      res.status(401).json({ error: 'Invalid email/phone or password.' });
      return;
    }

    const user = toAuthUser(userRow);
    res.json({ token: signToken(user), user });
  });

  app.post('/api/auth/register-patient', async (req, res) => {
    const parsed = z
      .object({
        name: z.string().trim().min(2).max(120),
        phone: z.string().trim().min(7).max(25),
        email: z.string().trim().email(),
        password: z.string().min(4).max(100),
        savedLandmark: z.string().trim().max(200).optional(),
        savedLat: z.number().min(-90).max(90).optional(),
        savedLng: z.number().min(-180).max(180).optional(),
        emergencyContactName: z.string().trim().max(120).optional(),
        emergencyContactPhone: z.string().trim().max(25).optional(),
        bloodGroup: z.string().trim().max(10).optional(),
        medicalAlerts: z.string().trim().max(400).optional(),
        consentGiven: z.literal(true, {
          errorMap: () => ({
            message: 'DPDP Act 2023 consent is required to save your emergency phone profile.',
          }),
        }),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid registration details.',
        details: parsed.error.flatten(),
      });
      return;
    }

    const data = parsed.data;
    const existing = await db.query<{ id: string }>(
      `SELECT id FROM users WHERE LOWER(email) = LOWER($1)`,
      [data.email],
    );
    if (existing.rows.length > 0) {
      res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
      return;
    }

    const id = `user-patient-${crypto.randomBytes(4).toString('hex')}`;
    const passwordHash = await bcrypt.hash(data.password, 10);
    const encryptedAlerts = encryptHealthData(data.medicalAlerts);

    await db.query(
      `INSERT INTO users
       (id, name, email, phone, role, password_hash, saved_landmark, saved_lat, saved_lng,
        emergency_contact_name, emergency_contact_phone, blood_group, encrypted_medical_alerts)
       VALUES ($1,$2,$3,$4,'patient',$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        id,
        data.name,
        data.email.toLowerCase(),
        data.phone,
        passwordHash,
        data.savedLandmark || 'Sony World Signal, Koramangala',
        data.savedLat ?? 12.9352,
        data.savedLng ?? 77.6245,
        data.emergencyContactName || null,
        data.emergencyContactPhone || null,
        data.bloodGroup || null,
        encryptedAlerts,
      ],
    );

    const rowRes = await db.query<UserDbRow>(`SELECT * FROM users WHERE id = $1`, [id]);
    const user = toAuthUser(rowRes.rows[0]);
    res.status(201).json({ token: signToken(user), user });
  });

  app.put(
    '/api/patient/profile',
    requireRole('patient'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          name: z.string().trim().min(2).max(120).optional(),
          phone: z.string().trim().min(7).max(25).optional(),
          savedLandmark: z.string().trim().max(200).optional(),
          savedLat: z.number().min(-90).max(90).optional(),
          savedLng: z.number().min(-180).max(180).optional(),
          emergencyContactName: z.string().trim().max(120).nullable().optional(),
          emergencyContactPhone: z.string().trim().max(25).nullable().optional(),
          bloodGroup: z.string().trim().max(10).nullable().optional(),
          medicalAlerts: z.string().trim().max(400).nullable().optional(),
        })
        .safeParse(req.body);

      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid profile details.' });
        return;
      }

      const d = parsed.data;
      const encryptedAlerts =
        d.medicalAlerts !== undefined ? encryptHealthData(d.medicalAlerts) : undefined;

      await db.query(
        `UPDATE users
         SET name = COALESCE($2, name),
             phone = COALESCE($3, phone),
             saved_landmark = COALESCE($4, saved_landmark),
             saved_lat = COALESCE($5, saved_lat),
             saved_lng = COALESCE($6, saved_lng),
             emergency_contact_name = CASE WHEN $7::boolean THEN $8 ELSE emergency_contact_name END,
             emergency_contact_phone = CASE WHEN $9::boolean THEN $10 ELSE emergency_contact_phone END,
             blood_group = CASE WHEN $11::boolean THEN $12 ELSE blood_group END,
             encrypted_medical_alerts = CASE WHEN $13::boolean THEN $14 ELSE encrypted_medical_alerts END
         WHERE id = $1`,
        [
          req.user!.id,
          d.name ?? null,
          d.phone ?? null,
          d.savedLandmark ?? null,
          d.savedLat ?? null,
          d.savedLng ?? null,
          d.emergencyContactName !== undefined,
          d.emergencyContactName ?? null,
          d.emergencyContactPhone !== undefined,
          d.emergencyContactPhone ?? null,
          d.bloodGroup !== undefined,
          d.bloodGroup ?? null,
          d.medicalAlerts !== undefined,
          encryptedAlerts ?? null,
        ],
      );

      const rowRes = await db.query<UserDbRow>(`SELECT * FROM users WHERE id = $1`, [req.user!.id]);
      const user = toAuthUser(rowRes.rows[0]);
      res.json({ token: signToken(user), user });
    },
  );

  app.post('/api/auth/demo-switch', async (req, res) => {
    const parsed = z.object({ userId: z.string().min(1) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'userId is required.' });
      return;
    }

    const rowRes = await db.query<UserDbRow>(`SELECT * FROM users WHERE id = $1`, [
      parsed.data.userId,
    ]);

    const userRow = rowRes.rows[0];
    if (!userRow) {
      res.status(404).json({ error: 'Demo account not found.' });
      return;
    }

    const user = toAuthUser(userRow);
    res.json({ token: signToken(user), user });
  });

  // 1. Non-Diagnostic Symptom Questionnaire (Versioned & Logged)
  app.get('/api/triage/schema', (_req, res) => {
    res.json(getTriageQuestionnaireSchema());
  });

  app.post('/api/triage/evaluate', async (req, res) => {
    const parsed = triageBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid questionnaire answers.', details: parsed.error.flatten() });
      return;
    }

    const input: TriageInput = parsed.data;
    const result = evaluateTriage(input);
    const logId = `triage-${crypto.randomBytes(4).toString('hex')}`;

    await db.query(
      `INSERT INTO triage_logs
       (id, rule_version, answers_json, red_flag_triggered, red_flag_reason, suggested_specialty, urgency, explanation)
       VALUES ($1,$2,$3::jsonb,$4,$5,$6,$7,$8)`,
      [
        logId,
        result.ruleVersion,
        JSON.stringify(input),
        result.redFlagTriggered,
        result.redFlagReason,
        result.suggestedSpecialty,
        result.urgency,
        result.explanation,
      ],
    );

    res.json({ triageLogId: logId, ...result });
  });

  // 1b. Multilingual AI Care Navigator (English / Hindi / Kannada + Google Gemini + Clinical Safety)
  app.get('/api/ai/status', (_req, res) => {
    res.json({
      geminiConfigured: Boolean(config.geminiApiKey),
      model: config.geminiApiKey
        ? config.geminiModel
        : 'SmartCare Multilingual Clinical Engine v1.0 (Gemini-ready)',
      supportedLanguages: [
        { code: 'en', name: 'English', nativeName: 'English', speechLocale: 'en-IN' },
        { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', speechLocale: 'hi-IN' },
        { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ', speechLocale: 'kn-IN' },
      ],
      datasetCaseCount: CLINICAL_EVAL_DATASET.length,
    });
  });

  app.get('/api/ai/benchmark', async (_req, res) => {
    const summary = await runClinicalBenchmark(false);
    res.json(summary);
  });

  app.post('/api/ai/chat', async (req, res) => {
    const parsed = z
      .object({
        language: z.enum(['en', 'hi', 'kn']).default('en'),
        lat: z.number().min(-90).max(90).default(12.9352),
        lng: z.number().min(-180).max(180).default(77.6245),
        messages: z
          .array(
            z.object({
              role: z.enum(['user', 'assistant']),
              content: z.string().trim().min(1).max(1500),
            }),
          )
          .min(1)
          .max(20),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: 'Valid chat messages and language are required.' });
      return;
    }

    const { language, lat, lng, messages } = parsed.data;
    const aiResult = await runMultilingualCareAgent({
      messages,
      preferredLanguage: language as SupportedLanguage,
    });

    let triageLogId: string | null = null;
    if (aiResult.suggestedSpecialty && aiResult.urgency) {
      triageLogId = `ai-triage-${crypto.randomBytes(4).toString('hex')}`;
      await db.query(
        `INSERT INTO triage_logs
         (id, rule_version, answers_json, red_flag_triggered, red_flag_reason, suggested_specialty, urgency, explanation)
         VALUES ($1,$2,$3::jsonb,$4,$5,$6,$7,$8)`,
        [
          triageLogId,
          `ai-${aiResult.engine}-${aiResult.language}`,
          JSON.stringify({ language: aiResult.language, messages }),
          aiResult.redFlagTriggered,
          aiResult.redFlagReason,
          aiResult.suggestedSpecialty,
          aiResult.urgency,
          aiResult.clinicalSummary,
        ],
      );
    }

    // Automatically attach live transparently-ranked hospitals & doctors when ready
    let recommendedHospitals = undefined;
    if (aiResult.stage === 'recommend_doctor' && aiResult.suggestedSpecialty) {
      const ranked = await rankHospitals(db, {
        specialty: aiResult.suggestedSpecialty,
        lat,
        lng,
        includeStale: true,
      });
      recommendedHospitals = ranked.slice(0, 3);
    } else if (aiResult.stage === 'emergency') {
      const erRanked = await rankHospitals(db, {
        specialty: 'Emergency & Trauma',
        lat,
        lng,
        includeStale: true,
      });
      recommendedHospitals = erRanked.slice(0, 2);
    }

    res.json({
      triageLogId,
      ...aiResult,
      recommendedHospitals: recommendedHospitals || [],
    });
  });

  // 2. Transparent Hospital Recommendation
  app.get('/api/hospitals', async (req, res) => {
    const specialty = typeof req.query.specialty === 'string' ? req.query.specialty : undefined;
    const lat = Number(req.query.lat ?? 12.9352); // Default Koramangala Bengaluru
    const lng = Number(req.query.lng ?? 77.6245);
    const includeStale = req.query.includeStale !== 'false';

    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      res.status(400).json({ error: 'Valid numeric lat and lng query parameters are required.' });
      return;
    }

    const hospitals = await rankHospitals(db, { specialty, lat, lng, includeStale });
    res.json({
      formula: 'Filtered by specialty · Score = 0.45 × travel time + 0.35 × open slots + 0.20 × data freshness',
      paidPlacementUsed: false,
      query: { specialty: specialty || null, lat, lng, includeStale },
      hospitals,
    });
  });

  app.get('/api/doctors/:id/slots', async (req, res) => {
    const docRes = await db.query<{
      id: string;
      name: string;
      specialty: string;
      hospital_id: string;
      slot_duration_mins: number;
      availability_updated_at: string | Date;
    }>(`SELECT * FROM doctors WHERE id = $1`, [req.params.id]);

    const doc = docRes.rows[0];
    if (!doc) {
      res.status(404).json({ error: 'Doctor not found.' });
      return;
    }

    const slots = await getDoctorSlots(db, doc.id, doc.slot_duration_mins, 16);
    res.json({
      doctorId: doc.id,
      doctorName: doc.name,
      specialty: doc.specialty,
      hospitalId: doc.hospital_id,
      availabilityUpdatedAt: new Date(doc.availability_updated_at).toISOString(),
      slots,
    });
  });

  // 3. Atomic Booking Without Double-Booking (PostgreSQL Partial Unique Index)
  app.post('/api/appointments', async (req, res) => {
    const parsed = appointmentBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid booking details.',
        details: parsed.error.flatten(),
      });
      return;
    }

    const data = parsed.data;
    const docRes = await db.query<{
      id: string;
      hospital_id: string;
      name: string;
      specialty: string;
      slot_duration_mins: number;
    }>(
      `SELECT id, hospital_id, name, specialty, slot_duration_mins FROM doctors WHERE id = $1`,
      [data.doctorId],
    );

    const doc = docRes.rows[0];
    if (!doc) {
      res.status(404).json({ error: 'Doctor not found.' });
      return;
    }

    const slotStartDate = new Date(data.slotStart);
    const slotEndDate = new Date(slotStartDate.getTime() + doc.slot_duration_mins * 60_000);
    const id = `appt-${crypto.randomBytes(4).toString('hex')}`;
    const encryptedNotes = encryptHealthData(data.notes);

    try {
      await db.query(
        `INSERT INTO appointments
         (id, doctor_id, hospital_id, patient_name, patient_phone, encrypted_notes, triage_log_id, consent_given_at, slot_start, slot_end, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,NOW(),$8,$9,'confirmed')`,
        [
          id,
          doc.id,
          doc.hospital_id,
          data.patientName,
          data.patientPhone,
          encryptedNotes,
          data.triageLogId || null,
          slotStartDate.toISOString(),
          slotEndDate.toISOString(),
        ],
      );

      const hospRes = await db.query<{ name: string; area: string }>(
        `SELECT name, area FROM hospitals WHERE id = $1`,
        [doc.hospital_id],
      );

      const booking = {
        id,
        doctorId: doc.id,
        doctorName: doc.name,
        specialty: doc.specialty,
        hospitalId: doc.hospital_id,
        hospitalName: hospRes.rows[0]?.name || '',
        hospitalArea: hospRes.rows[0]?.area || '',
        patientName: data.patientName,
        patientPhone: data.patientPhone,
        slotStart: slotStartDate.toISOString(),
        slotEnd: slotEndDate.toISOString(),
        status: 'confirmed',
        encryptedAtRest: Boolean(encryptedNotes),
      };

      eventBus.emit('appointment_update', booking);
      res.status(201).json({ booking });
    } catch (err: unknown) {
      const pgCode = (err as { code?: string })?.code;
      const msg = (err as { message?: string })?.message || '';
      if (pgCode === '23505' || msg.includes('one_active_booking_per_slot')) {
        const nextAvailableSlot = await findNextAvailableSlot(
          db,
          doc.id,
          slotStartDate.toISOString(),
        );
        res.status(409).json({
          error: 'This slot was just booked by another patient. Double-booking was prevented by the database.',
          code: 'SLOT_ALREADY_BOOKED',
          nextAvailableSlot,
        });
        return;
      }
      throw err;
    }
  });

  app.get('/api/appointments', async (req: AuthenticatedRequest, res) => {
    const hospitalId = typeof req.query.hospitalId === 'string' ? req.query.hospitalId : undefined;
    const doctorId = typeof req.query.doctorId === 'string' ? req.query.doctorId : undefined;
    const phone = typeof req.query.phone === 'string' ? req.query.phone.trim() : undefined;

    if (hospitalId) {
      if (!req.user || req.user.role !== 'hospital_admin') {
        res.status(403).json({ error: 'Hospital administrator authentication required.' });
        return;
      }
      if (req.user.hospitalId && req.user.hospitalId !== hospitalId) {
        res.status(403).json({ error: 'Access denied for another hospital.' });
        return;
      }
    } else if (doctorId) {
      if (!req.user || (req.user.role !== 'doctor' && req.user.role !== 'hospital_admin')) {
        res.status(403).json({ error: 'Doctor authentication required.' });
        return;
      }
      if (req.user.role === 'doctor' && req.user.doctorId && req.user.doctorId !== doctorId) {
        res.status(403).json({ error: 'Access denied for another doctor queue.' });
        return;
      }
    } else if (!phone) {
      res.status(400).json({ error: 'Provide phone, doctorId, or hospitalId query parameter.' });
      return;
    }

    const queryText = hospitalId
      ? `SELECT a.*, d.name AS doctor_name, d.specialty, h.name AS hospital_name
         FROM appointments a
         JOIN doctors d ON d.id = a.doctor_id
         JOIN hospitals h ON h.id = a.hospital_id
         WHERE a.hospital_id = $1
         ORDER BY a.slot_start ASC`
      : doctorId
        ? `SELECT a.*, d.name AS doctor_name, d.specialty, h.name AS hospital_name
           FROM appointments a
           JOIN doctors d ON d.id = a.doctor_id
           JOIN hospitals h ON h.id = a.hospital_id
           WHERE a.doctor_id = $1
           ORDER BY a.slot_start ASC`
        : `SELECT a.*, d.name AS doctor_name, d.specialty, h.name AS hospital_name
           FROM appointments a
           JOIN doctors d ON d.id = a.doctor_id
           JOIN hospitals h ON h.id = a.hospital_id
           WHERE a.patient_phone = $1
           ORDER BY a.created_at DESC`;

    const param = hospitalId || doctorId || phone!;
    const rows = await db.query<Record<string, unknown>>(queryText, [param]);

    const includeDecryptedNotes = Boolean(
      req.user?.role === 'hospital_admin' || req.user?.role === 'doctor',
    );

    res.json({
      appointments: rows.rows.map((r) => ({
        id: r.id,
        doctorId: r.doctor_id,
        doctorName: r.doctor_name,
        specialty: r.specialty,
        hospitalId: r.hospital_id,
        hospitalName: r.hospital_name,
        patientName: r.patient_name,
        patientPhone: r.patient_phone,
        notes: includeDecryptedNotes ? decryptHealthData(r.encrypted_notes as string | null) : undefined,
        hasEncryptedNotes: Boolean(r.encrypted_notes),
        slotStart: new Date(String(r.slot_start)).toISOString(),
        slotEnd: new Date(String(r.slot_end)).toISOString(),
        status: r.status,
        createdAt: new Date(String(r.created_at)).toISOString(),
      })),
    });
  });

  app.post(
    '/api/appointments/:id/complete',
    requireRole('doctor', 'hospital_admin'),
    async (req, res) => {
      const updated = await db.query<{ id: string; doctor_id: string; hospital_id: string }>(
        `UPDATE appointments
         SET status = 'completed'
         WHERE id = $1 AND status = 'confirmed'
         RETURNING id, doctor_id, hospital_id`,
        [String(req.params.id)],
      );
      if (updated.rows.length === 0) {
        res.status(404).json({ error: 'Confirmed appointment not found.' });
        return;
      }
      eventBus.emit('appointment_update', { ...updated.rows[0], status: 'completed' });
      res.json({ ok: true, id: req.params.id, status: 'completed' });
    },
  );

  app.post('/api/appointments/:id/cancel', async (req, res) => {
    const updated = await db.query<{ id: string; doctor_id: string; hospital_id: string }>(
      `UPDATE appointments
       SET status = 'cancelled'
       WHERE id = $1 AND status <> 'cancelled'
       RETURNING id, doctor_id, hospital_id`,
      [req.params.id],
    );
    if (updated.rows.length === 0) {
      res.status(404).json({ error: 'Active appointment not found.' });
      return;
    }
    eventBus.emit('appointment_update', { ...updated.rows[0], status: 'cancelled' });
    res.json({ ok: true, id: req.params.id, status: 'cancelled' });
  });

  // Hospital Portal: Refresh availability timestamp & ER beds (clears stale warning)
  app.post(
    '/api/hospital/refresh-availability',
    requireRole('hospital_admin'),
    async (req: AuthenticatedRequest, res) => {
      const hospitalId = req.user?.hospitalId;
      if (!hospitalId) {
        res.status(400).json({ error: 'No hospital assigned to this admin account.' });
        return;
      }

      const body = z
        .object({ emergencyBedsAvailable: z.number().int().min(0).max(200).optional() })
        .safeParse(req.body || {});
      const beds = body.success ? body.data.emergencyBedsAvailable : undefined;

      if (beds !== undefined) {
        await db.query(
          `UPDATE hospitals
           SET availability_updated_at = NOW(), emergency_beds_available = $2
           WHERE id = $1`,
          [hospitalId, beds],
        );
      } else {
        await db.query(
          `UPDATE hospitals SET availability_updated_at = NOW() WHERE id = $1`,
          [hospitalId],
        );
      }

      await db.query(
        `UPDATE doctors SET availability_updated_at = NOW() WHERE hospital_id = $1`,
        [hospitalId],
      );

      const nowIso = new Date().toISOString();
      eventBus.emit('availability_update', { hospitalId, updatedAt: nowIso, emergencyBedsAvailable: beds });
      res.json({ ok: true, hospitalId, updatedAt: nowIso });
    },
  );

  // 4. Emergency Ambulance Coordination (Zero-login patient dispatch + role-gated operator actions)
  app.get('/api/ambulances', async (_req, res) => {
    const rows = await db.query<Record<string, unknown>>(
      `SELECT * FROM ambulances ORDER BY has_paramedic DESC, vehicle_number ASC`,
    );
    res.json({
      ambulances: rows.rows.map((a) => ({
        id: a.id,
        vehicleNumber: a.vehicle_number,
        operatorName: a.operator_name,
        driverName: a.driver_name,
        phone: a.phone,
        hasParamedic: a.has_paramedic,
        ambulanceType: a.ambulance_type,
        baseArea: a.base_area,
        lat: Number(a.lat),
        lng: Number(a.lng),
        status: a.status,
      })),
    });
  });

  // Live GPS location update endpoint for onboard ambulance GPS units
  app.post(
    '/api/ambulances/:id/location',
    requireRole('ambulance_operator', 'hospital_admin'),
    async (req, res) => {
      const parsed = z
        .object({
          lat: z.number().min(-90).max(90),
          lng: z.number().min(-180).max(180),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Valid lat and lng coordinates are required.' });
        return;
      }
      const updated = await db.query<{ id: string }>(
        `UPDATE ambulances SET lat = $2, lng = $3, updated_at = NOW() WHERE id = $1 RETURNING id`,
        [String(req.params.id), parsed.data.lat, parsed.data.lng],
      );
      if (updated.rows.length === 0) {
        res.status(404).json({ error: 'Ambulance not found.' });
        return;
      }
      eventBus.emit('ambulance_location', {
        ambulanceId: String(req.params.id),
        lat: parsed.data.lat,
        lng: parsed.data.lng,
      });
      res.json({ ok: true, id: req.params.id, lat: parsed.data.lat, lng: parsed.data.lng });
    },
  );

  // Never requires login, questionnaire, or payment!
  app.post('/api/ambulance/requests', async (req, res) => {
    const parsed = emergencyRequestBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Pickup location (coordinates or landmark) is required.',
        details: parsed.error.flatten(),
      });
      return;
    }

    const request = await dispatchService.createRequest(parsed.data);
    res.status(201).json({
      request,
      emergencyNumbers: ['112', '108'],
      note: 'SmartCare AI supports public emergency services (112 / 108) and does not replace them.',
    });
  });

  app.get('/api/ambulance/requests', async (req: AuthenticatedRequest, res) => {
    const ambulanceId =
      typeof req.query.ambulanceId === 'string' ? req.query.ambulanceId : undefined;
    const hospitalId =
      typeof req.query.hospitalId === 'string' ? req.query.hospitalId : undefined;
    const activeOnly = req.query.activeOnly === 'true';

    const requests = await dispatchService.listRequests({
      ambulanceId,
      hospitalId,
      activeOnly,
    });
    res.json({ requests });
  });

  app.get('/api/ambulance/requests/:id', async (req, res) => {
    const request = await dispatchService.getRequestById(req.params.id);
    if (!request) {
      res.status(404).json({ error: 'Ambulance request not found.' });
      return;
    }
    res.json({ request, emergencyNumbers: ['112', '108'] });
  });

  app.post(
    '/api/ambulance/requests/:id/accept',
    requireRole('ambulance_operator', 'hospital_admin'),
    async (req: AuthenticatedRequest, res) => {
      const ambulanceId = req.user?.ambulanceId || (req.body?.ambulanceId as string | undefined);
      if (!ambulanceId) {
        res.status(400).json({ error: 'Ambulance ID is required.' });
        return;
      }
      const result = await dispatchService.acceptRequest(String(req.params.id), ambulanceId);
      if (!result.ok) {
        res.status(result.code).json({ error: result.error });
        return;
      }
      res.json({ request: result.request });
    },
  );

  app.post(
    '/api/ambulance/requests/:id/decline',
    requireRole('ambulance_operator', 'hospital_admin'),
    async (req: AuthenticatedRequest, res) => {
      const ambulanceId = req.user?.ambulanceId || (req.body?.ambulanceId as string | undefined);
      if (!ambulanceId) {
        res.status(400).json({ error: 'Ambulance ID is required.' });
        return;
      }
      const updated = await dispatchService.declineRequest(String(req.params.id), ambulanceId);
      if (!updated) {
        res.status(404).json({ error: 'Open request not found for decline.' });
        return;
      }
      res.json({ request: updated });
    },
  );

  app.post(
    '/api/ambulance/requests/:id/status',
    requireRole('ambulance_operator', 'hospital_admin'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          status: z.enum(['on_the_way', 'picked_up', 'arrived', 'cancelled']),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid status value.' });
        return;
      }
      const result = await dispatchService.updateStatus(
        String(req.params.id),
        parsed.data.status as AmbulanceRequestStatus,
        req.user?.role === 'ambulance_operator' ? req.user?.ambulanceId || undefined : undefined,
      );
      if (!result.ok) {
        res.status(result.code).json({ error: result.error });
        return;
      }
      res.json({ request: result.request });
    },
  );

  app.post(
    '/api/ambulance/requests/:id/free',
    requireRole('hospital_admin', 'ambulance_operator'),
    async (req, res) => {
      const result = await dispatchService.freeAmbulanceRequest(String(req.params.id));
      if (!result.ok) {
        res.status(result.code).json({ error: result.error });
        return;
      }
      res.json({ request: result.request });
    },
  );

  app.post('/api/ambulance/requests/:id/cancel', async (req, res) => {
    const result = await dispatchService.updateStatus(String(req.params.id), 'cancelled');
    if (!result.ok) {
      res.status(result.code).json({ error: result.error });
      return;
    }
    res.json({ request: result.request });
  });

  app.post(
    '/api/ambulance/requests/:id/acknowledge',
    requireRole('hospital_admin'),
    async (req: AuthenticatedRequest, res) => {
      const result = await dispatchService.acknowledgeHospitalAlert(
        String(req.params.id),
        req.user?.hospitalId || undefined,
      );
      if (!result.ok) {
        res.status(result.code).json({ error: result.error });
        return;
      }
      res.json({ request: result.request });
    },
  );

  // Error handler
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[SmartCare API Error]', err);
    res.status(500).json({ error: 'Internal server error.' });
  });

  return { app, dispatchService };
}
