import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createDatabase, type Database } from '../db/client.js';
import { seedDatabase } from '../db/seed.js';
import { createApp, type AppContext } from '../app.js';
import { computeHospitalScore } from '../services/ranking.js';

describe('SmartCare AI — Core Guarantees & Pilot Targets', () => {
  let db: Database;
  let ctx: AppContext;

  beforeEach(async () => {
    db = await createDatabase('memory://');
    await seedDatabase(db, false);
    // Short 250ms escalation timeout in unit tests so we can verify real timer escalation fast
    ctx = createApp(db, { escalationTimeoutMs: 250 });
  });

  afterEach(async () => {
    ctx.dispatchService.clearAllTimers();
    await db.close();
  });

  it('routes 100% of red-flag cases (yes or unsure) to emergency without login', async () => {
    const keys = [
      'chestPain',
      'breathingDifficulty',
      'heavyBleeding',
      'unconsciousness',
      'strokeSigns',
    ] as const;

    const baseNo = {
      chestPain: 'no',
      breathingDifficulty: 'no',
      heavyBleeding: 'no',
      unconsciousness: 'no',
      strokeSigns: 'no',
    };

    for (const key of keys) {
      for (const answer of ['yes', 'unsure'] as const) {
        const res = await request(ctx.app)
          .post('/api/triage/evaluate')
          .send({ redFlags: { ...baseNo, [key]: answer } });

        expect(res.status).toBe(200);
        expect(res.body.redFlagTriggered).toBe(true);
        expect(res.body.urgency).toBe('emergency');
        expect(res.body.nextAction).toBe('call_emergency_and_ambulance');
        expect(res.body.ruleVersion).toBe('v1.0.0');
        expect(res.body.triageLogId).toBeTruthy();
      }
    }
  });

  it('routes routine symptoms transparently and escalates uncertain routine cases to urgent', async () => {
    const routineRes = await request(ctx.app)
      .post('/api/triage/evaluate')
      .send({
        redFlags: {
          chestPain: 'no',
          breathingDifficulty: 'no',
          heavyBleeding: 'no',
          unconsciousness: 'no',
          strokeSigns: 'no',
        },
        primaryArea: 'heart_palpitations',
        severity: 'mild',
        duration: 'less_than_24h',
        ageGroup: 'adult',
      });

    expect(routineRes.status).toBe(200);
    expect(routineRes.body.redFlagTriggered).toBe(false);
    expect(routineRes.body.suggestedSpecialty).toBe('Cardiology');
    expect(routineRes.body.urgency).toBe('routine');

    const uncertainRes = await request(ctx.app)
      .post('/api/triage/evaluate')
      .send({
        redFlags: {
          chestPain: 'no',
          breathingDifficulty: 'no',
          heavyBleeding: 'no',
          unconsciousness: 'no',
          strokeSigns: 'no',
        },
        primaryArea: 'unsure',
        severity: 'unsure',
        duration: '1_to_3_days',
        ageGroup: 'child_under_12',
      });

    expect(uncertainRes.status).toBe(200);
    expect(uncertainRes.body.suggestedSpecialty).toBe('Pediatrics');
    expect(uncertainRes.body.urgency).toBe('urgent');
  });

  it('filters by specialty and ranks on travel time (45%), open slots (35%), and data freshness (20%)', async () => {
    // 3 km => ~8 min travel => travelTime = 1 - 8/45 = 0.822
    // earliestSlot 30m (1.0 * 0.7) + 6 open slots (1.0 * 0.3) => openSlots = 1.0
    // updatedMinsAgo 4 => dataFreshness = 1.0
    // Score = 0.45 * 0.822 + 0.35 * 1.0 + 0.20 * 1.0 = 0.3699 + 0.35 + 0.20 = 0.92
    const freshScore = computeHospitalScore({
      distanceKm: 3,
      earliestSlotMinsAway: 30,
      openSlotCount: 6,
      updatedMinsAgo: 4,
      isStale: false,
    });
    expect(freshScore.score).toBe(0.92);
    expect(freshScore.travelTime).toBe(0.822);
    expect(freshScore.openSlots).toBe(1);
    expect(freshScore.dataFreshness).toBe(1);

    // Same distance & slots but stale data (95m ago) scores substantially lower
    const staleScore = computeHospitalScore({
      distanceKm: 3,
      earliestSlotMinsAway: 30,
      openSlotCount: 6,
      updatedMinsAgo: 95,
      isStale: true,
    });
    expect(staleScore.dataFreshness).toBe(0.1);
    expect(staleScore.score).toBeLessThan(freshScore.score);

    const res = await request(ctx.app).get(
      '/api/hospitals?specialty=Cardiology&lat=12.9352&lng=77.6245',
    );
    expect(res.status).toBe(200);
    expect(res.body.paidPlacementUsed).toBe(false);
    expect(res.body.hospitals.length).toBeGreaterThanOrEqual(3);

    // Every result is filtered to the required specialty and ranked with the new breakdown
    for (const h of res.body.hospitals) {
      expect(h.specialties).toContain('Cardiology');
      expect(h.reasonSummary).toContain('Cardiology available');
      expect(h.reasonSummary).toContain('km');
      expect(h.scoreBreakdown.weights).toEqual({
        travelTime: 0.45,
        openSlots: 0.35,
        dataFreshness: 0.2,
      });
    }

    // Fortis is seeded 95 mins stale
    const fortisBefore = res.body.hospitals.find((h: { id: string }) => h.id === 'hosp-fortis');
    expect(fortisBefore).toBeDefined();
    expect(fortisBefore.isStale).toBe(true);
    expect(fortisBefore.staleWarning).toBeTruthy();

    // Fortis admin refreshes availability -> stale flag clears and freshness score jumps to 1.0
    const loginRes = await request(ctx.app)
      .post('/api/auth/demo-switch')
      .send({ userId: 'user-hosp-fortis' });
    const refreshRes = await request(ctx.app)
      .post('/api/hospital/refresh-availability')
      .set('Authorization', `Bearer ${loginRes.body.token}`)
      .send({ emergencyBedsAvailable: 8 });
    expect(refreshRes.status).toBe(200);

    const afterRes = await request(ctx.app).get(
      '/api/hospitals?specialty=Cardiology&lat=12.9352&lng=77.6245',
    );
    const fortisAfter = afterRes.body.hospitals.find((h: { id: string }) => h.id === 'hosp-fortis');
    expect(fortisAfter.isStale).toBe(false);
    expect(fortisAfter.emergencyBedsAvailable).toBe(8);
    expect(fortisAfter.scoreBreakdown.dataFreshness).toBe(1);
    expect(fortisAfter.score).toBeGreaterThan(fortisBefore.score);
  });

  it('selects ER-capable hospitals, reroutes if unacknowledged, and locks onto acknowledging ER hospital', async () => {
    // Request near Indiranagar Care Clinic (which is NOT emergency_capable) for chest pain
    // Even if caller passes non-ER clinic ID, backend must reject it and choose an ER-capable hospital!
    const reqRes = await request(ctx.app)
      .post('/api/ambulance/requests')
      .send({
        pickupLat: 12.9718,
        pickupLng: 77.6412,
        pickupLandmark: 'Indiranagar 12th Main',
        redFlagReason: 'Severe chest pain',
        destinationHospitalId: 'hosp-indiranagar',
      });
    expect(reqRes.status).toBe(201);
    const initialHospId = reqRes.body.request.destinationHospital?.id;
    expect(initialHospId).toBeTruthy();
    expect(initialHospId).not.toBe('hosp-indiranagar');
    expect(reqRes.body.request.hospitalAcknowledged).toBe(false);

    // Wait past the 250ms test timeout without acknowledgment -> auto-reroutes to next ER-capable hospital
    await new Promise((r) => setTimeout(r, 350));
    const reroutedRes = await request(ctx.app).get(`/api/ambulance/requests/${reqRes.body.request.id}`);
    expect(reroutedRes.status).toBe(200);
    expect(reroutedRes.body.request.destinationHospital?.id).toBeTruthy();
    expect(reroutedRes.body.request.destinationHospital?.id).not.toBe(initialHospId);

    // Manipal ER admin acknowledges the alert -> destination locks onto Manipal and hospitalAcknowledged = true
    const manipalAuth = await request(ctx.app)
      .post('/api/auth/demo-switch')
      .send({ userId: 'user-hosp-manipal' });
    const ackRes = await request(ctx.app)
      .post(`/api/ambulance/requests/${reqRes.body.request.id}/acknowledge`)
      .set('Authorization', `Bearer ${manipalAuth.body.token}`);
    expect(ackRes.status).toBe(200);
    expect(ackRes.body.request.hospitalAcknowledged).toBe(true);
    expect(ackRes.body.request.destinationHospital?.id).toBe('hosp-manipal');
  });

  it('prevents double-booking under 25 simultaneous requests via PostgreSQL partial unique index and offers next slot', async () => {
    const slotsRes = await request(ctx.app).get('/api/doctors/doc-manipal-cardio/slots');
    const openSlot = slotsRes.body.slots.find((s: { available: boolean }) => s.available);
    expect(openSlot).toBeDefined();

    // Fire 25 simultaneous booking requests for the EXACT same (doctorId, slotStart)
    const promises = Array.from({ length: 25 }, (_, i) =>
      request(ctx.app)
        .post('/api/appointments')
        .send({
          doctorId: 'doc-manipal-cardio',
          slotStart: openSlot.slotStart,
          patientName: `Concurrent Patient ${i + 1}`,
          patientPhone: `+91-99000-000${String(i).padStart(2, '0')}`,
          notes: 'Sensitive palpitation symptom note',
          consentGiven: true,
        }),
    );

    const responses = await Promise.all(promises);
    const successes = responses.filter((r) => r.status === 201);
    const conflicts = responses.filter((r) => r.status === 409);

    expect(successes.length).toBe(1);
    expect(conflicts.length).toBe(24);
    expect(conflicts[0].body.code).toBe('SLOT_ALREADY_BOOKED');
    expect(conflicts[0].body.nextAvailableSlot).toBeTruthy();
    expect(conflicts[0].body.nextAvailableSlot.slotStart).not.toBe(openSlot.slotStart);

    // Verify health note is encrypted at rest in PostgreSQL
    const dbRow = await db.query<{ encrypted_notes: string }>(
      `SELECT encrypted_notes FROM appointments WHERE id = $1`,
      [successes[0].body.booking.id],
    );
    expect(dbRow.rows[0].encrypted_notes).toBeTruthy();
    expect(dbRow.rows[0].encrypted_notes).not.toContain('palpitation');

    // Cancel winning booking -> slot becomes bookable again due to WHERE status <> 'cancelled'
    const cancelRes = await request(ctx.app).post(
      `/api/appointments/${successes[0].body.booking.id}/cancel`,
    );
    expect(cancelRes.status).toBe(200);

    const rebookRes = await request(ctx.app)
      .post('/api/appointments')
      .send({
        doctorId: 'doc-manipal-cardio',
        slotStart: openSlot.slotStart,
        patientName: 'Rebooked Patient',
        patientPhone: '+91-98888-11111',
        consentGiven: true,
      });
    expect(rebookRes.status).toBe(201);
  });

  it('requires DPDP consent and restricts hospital roster decryption by role', async () => {
    const slotsRes = await request(ctx.app).get('/api/doctors/doc-stjohns-gen/slots');
    const openSlot = slotsRes.body.slots.find((s: { available: boolean }) => s.available);

    const noConsent = await request(ctx.app)
      .post('/api/appointments')
      .send({
        doctorId: 'doc-stjohns-gen',
        slotStart: openSlot.slotStart,
        patientName: 'No Consent',
        patientPhone: '+91-91111-22222',
        consentGiven: false,
      });
    expect(noConsent.status).toBe(400);

    const unauthHospitalView = await request(ctx.app).get(
      '/api/appointments?hospitalId=hosp-manipal',
    );
    expect(unauthHospitalView.status).toBe(403);

    const manipalAuth = await request(ctx.app)
      .post('/api/auth/demo-switch')
      .send({ userId: 'user-hosp-manipal' });
    const authorizedView = await request(ctx.app)
      .get('/api/appointments?hospitalId=hosp-manipal')
      .set('Authorization', `Bearer ${manipalAuth.body.token}`);
    expect(authorizedView.status).toBe(200);
    expect(authorizedView.body.appointments.length).toBeGreaterThan(0);
    expect(authorizedView.body.appointments[0].notes).toBeTruthy();
  });

  it('dispatches emergency ambulance with zero login, auto-escalates after timeout, and enforces 1 active job per ambulance', async () => {
    // 1. Zero-login emergency request
    const req1Res = await request(ctx.app)
      .post('/api/ambulance/requests')
      .send({
        pickupLat: 12.9352,
        pickupLng: 77.6245,
        pickupLandmark: 'Sony World Signal, Koramangala',
        redFlagReason: 'Chest pain',
      });

    expect(req1Res.status).toBe(201);
    expect(req1Res.body.emergencyNumbers).toEqual(['112', '108']);
    expect(req1Res.body.request.status).toBe('requested');
    expect(req1Res.body.request.hospitalAlerted).toBe(true);
    const firstOfferedId = req1Res.body.request.offeredAmbulance?.id;
    expect(firstOfferedId).toBeTruthy();

    // 2. Wait > 250ms test timeout for auto-escalation to next ambulance
    await new Promise((r) => setTimeout(r, 350));

    const escalatedRes = await request(ctx.app).get(
      `/api/ambulance/requests/${req1Res.body.request.id}`,
    );
    expect(escalatedRes.body.request.escalationCount).toBeGreaterThanOrEqual(1);
    expect(escalatedRes.body.request.offeredAmbulance?.id).not.toBe(firstOfferedId);

    // 3. Ambulance operator accepts req1
    const driver1Auth = await request(ctx.app)
      .post('/api/auth/demo-switch')
      .send({ userId: 'user-amb-1' });
    const driver1Token = driver1Auth.body.token;

    const accept1 = await request(ctx.app)
      .post(`/api/ambulance/requests/${req1Res.body.request.id}/accept`)
      .set('Authorization', `Bearer ${driver1Token}`);
    expect(accept1.status).toBe(200);
    expect(accept1.body.request.status).toBe('accepted');

    // 4. Create req2 and attempt to accept with SAME busy ambulance -> blocked by DB unique index!
    const req2Res = await request(ctx.app)
      .post('/api/ambulance/requests')
      .send({
        pickupLat: 12.9784,
        pickupLng: 77.6408,
        pickupLandmark: 'Indiranagar 100ft Rd',
        redFlagReason: 'Road accident',
      });

    const doubleAccept = await request(ctx.app)
      .post(`/api/ambulance/requests/${req2Res.body.request.id}/accept`)
      .set('Authorization', `Bearer ${driver1Token}`);
    expect(doubleAccept.status).toBe(409);

    // 5. Complete full state machine for req1 -> frees ambulance
    for (const nextStatus of ['on_the_way', 'picked_up', 'arrived']) {
      const stepRes = await request(ctx.app)
        .post(`/api/ambulance/requests/${req1Res.body.request.id}/status`)
        .set('Authorization', `Bearer ${driver1Token}`)
        .send({ status: nextStatus });
      expect(stepRes.status).toBe(200);
      expect(stepRes.body.request.status).toBe(nextStatus);
    }

    // Now driver1 is free and CAN accept req2!
    const accept2 = await request(ctx.app)
      .post(`/api/ambulance/requests/${req2Res.body.request.id}/accept`)
      .set('Authorization', `Bearer ${driver1Token}`);
    expect(accept2.status).toBe(200);
  });

  it('supports patient phone registration, phone-number login, encrypted medical alerts, and profile updates', async () => {
    // 1. Register new patient account for phone
    const regRes = await request(ctx.app)
      .post('/api/auth/register-patient')
      .send({
        name: 'Meera Rao',
        phone: '+91-98450-77889',
        email: 'meera@smartcare.in',
        password: 'mypassword',
        savedLandmark: 'Jayanagar 4th Block Complex',
        savedLat: 12.9279,
        savedLng: 77.5831,
        emergencyContactName: 'Suresh Rao',
        emergencyContactPhone: '+91-98450-77890',
        bloodGroup: 'A+',
        medicalAlerts: 'Peanut allergy',
        consentGiven: true,
      });

    expect(regRes.status).toBe(201);
    expect(regRes.body.user.role).toBe('patient');
    expect(regRes.body.user.patientProfile.bloodGroup).toBe('A+');
    expect(regRes.body.user.patientProfile.medicalAlerts).toBe('Peanut allergy');

    // Verify medical alerts are AES-256 encrypted at rest in PostgreSQL
    const dbRow = await db.query<{ encrypted_medical_alerts: string }>(
      `SELECT encrypted_medical_alerts FROM users WHERE email = 'meera@smartcare.in'`,
    );
    expect(dbRow.rows[0].encrypted_medical_alerts).toBeTruthy();
    expect(dbRow.rows[0].encrypted_medical_alerts).not.toContain('Peanut');

    // 2. Log in using phone number instead of email
    const phoneLoginRes = await request(ctx.app)
      .post('/api/auth/login')
      .send({ identifier: '+91-98450-77889', password: 'mypassword' });
    expect(phoneLoginRes.status).toBe(200);
    expect(phoneLoginRes.body.user.name).toBe('Meera Rao');

    // 3. Update saved emergency phone profile
    const updateRes = await request(ctx.app)
      .put('/api/patient/profile')
      .set('Authorization', `Bearer ${phoneLoginRes.body.token}`)
      .send({ bloodGroup: 'AB+', medicalAlerts: 'Peanut allergy · Asthma' });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.user.patientProfile.bloodGroup).toBe('AB+');
    expect(updateRes.body.user.patientProfile.medicalAlerts).toBe('Peanut allergy · Asthma');
  });

  it('runs multilingual AI Care Agent across English, Hindi, and Kannada with 100% red-flag recall and live hospital ranking', async () => {
    // 1. Full 34-case clinical benchmark endpoint
    const benchRes = await request(ctx.app).get('/api/ai/benchmark');
    expect(benchRes.status).toBe(200);
    expect(benchRes.body.redFlagRecallPct).toBe(100);
    expect(benchRes.body.specialtyAccuracyPct).toBe(100);
    expect(benchRes.body.totalCases).toBeGreaterThanOrEqual(30);

    // 2. Hindi routine cardiology symptom -> returns Hindi reply + live ranked Cardiology hospitals
    const hiRes = await request(ctx.app)
      .post('/api/ai/chat')
      .send({
        language: 'hi',
        lat: 12.9352,
        lng: 77.6245,
        messages: [
          {
            role: 'user',
            content: 'पिछले दो दिन से दिल की धड़कन तेज चल रही है और बीपी हाई है',
          },
        ],
      });
    expect(hiRes.status).toBe(200);
    expect(hiRes.body.language).toBe('hi');
    expect(hiRes.body.suggestedSpecialty).toBe('Cardiology');
    expect(hiRes.body.recommendedHospitals.length).toBeGreaterThan(0);

    // 3. Kannada red-flag chest pain -> instant emergency trigger
    const knEmergency = await request(ctx.app)
      .post('/api/ai/chat')
      .send({
        language: 'kn',
        lat: 12.9352,
        lng: 77.6245,
        messages: [
          {
            role: 'user',
            content: 'ನನ್ನ ತಂದೆಗೆ ಈಗ ತೀವ್ರ ಎದೆ ನೋವು ಆಗುತ್ತಿದೆ',
          },
        ],
      });
    expect(knEmergency.status).toBe(200);
    expect(knEmergency.body.language).toBe('kn');
    expect(knEmergency.body.redFlagTriggered).toBe(true);
    expect(knEmergency.body.urgency).toBe('emergency');
  });
});
