import request from 'supertest';
import { createDatabase } from '../db/client.js';
import { seedDatabase } from '../db/seed.js';
import { createApp } from '../app.js';

async function runLoadTest() {
  console.log('=== SmartCare AI Concurrency & Safety Load Test ===\n');
  const db = await createDatabase('memory://');
  await seedDatabase(db, false);
  const { app, dispatchService } = createApp(db, { escalationTimeoutMs: 30_000 });

  // 1. Booking Double-Book Concurrency Test (30 simultaneous requests for 1 slot)
  const slotsRes = await request(app).get('/api/doctors/doc-manipal-cardio/slots');
  const targetSlot = slotsRes.body.slots.find((s: { available: boolean }) => s.available);

  const CONCURRENCY = 30;
  const t0 = performance.now();
  const results = await Promise.all(
    Array.from({ length: CONCURRENCY }, (_, i) =>
      request(app)
        .post('/api/appointments')
        .send({
          doctorId: 'doc-manipal-cardio',
          slotStart: targetSlot.slotStart,
          patientName: `Load User ${i + 1}`,
          patientPhone: `+91-90000-00${String(i).padStart(3, '0')}`,
          consentGiven: true,
        }),
    ),
  );
  const elapsedMs = Math.round(performance.now() - t0);

  const created = results.filter((r) => r.status === 201).length;
  const conflicts = results.filter((r) => r.status === 409).length;
  const conflictsWithNextSlot = results.filter(
    (r) => r.status === 409 && Boolean(r.body.nextAvailableSlot),
  ).length;

  console.log(`[Booking Race] ${CONCURRENCY} simultaneous requests in ${elapsedMs}ms:`);
  console.log(`  - Confirmed (201): ${created} (Expected: 1)`);
  console.log(`  - Blocked   (409): ${conflicts} (Expected: ${CONCURRENCY - 1})`);
  console.log(`  - Next-slot offered: ${conflictsWithNextSlot}/${conflicts}`);
  console.log(`  - Double-booked slots: ${Math.max(0, created - 1)} (Target: ZERO)\n`);

  // 2. Ambulance Concurrent Acceptance Race Test
  const emerg = await request(app)
    .post('/api/ambulance/requests')
    .send({
      pickupLat: 12.9352,
      pickupLng: 77.6245,
      pickupLandmark: 'Silk Board Junction',
      redFlagReason: 'Road accident',
    });

  const driver1 = await request(app).post('/api/auth/demo-switch').send({ userId: 'user-amb-1' });
  const driver2 = await request(app).post('/api/auth/demo-switch').send({ userId: 'user-amb-2' });

  const ambRace = await Promise.all([
    request(app)
      .post(`/api/ambulance/requests/${emerg.body.request.id}/accept`)
      .set('Authorization', `Bearer ${driver1.body.token}`),
    request(app)
      .post(`/api/ambulance/requests/${emerg.body.request.id}/accept`)
      .set('Authorization', `Bearer ${driver2.body.token}`),
  ]);

  const ambWinners = ambRace.filter((r) => r.status === 200).length;
  const ambBlocked = ambRace.filter((r) => r.status === 409).length;
  console.log('[Ambulance Dispatch Race] 2 operators accepting same SOS simultaneously:');
  console.log(`  - Assigned owner (200): ${ambWinners} (Expected: 1)`);
  console.log(`  - Rejected duplicate (409): ${ambBlocked} (Expected: 1)\n`);

  dispatchService.clearAllTimers();
  await db.close();

  if (created !== 1 || conflicts !== CONCURRENCY - 1 || ambWinners !== 1) {
    console.error('LOAD TEST FAILED!');
    process.exit(1);
  }
  console.log('ALL PILOT CONCURRENCY TARGETS PASSED!');
}

runLoadTest().catch((err) => {
  console.error(err);
  process.exit(1);
});
