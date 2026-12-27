import type { Database } from '../db/client.js';

export interface DoctorSlot {
  slotStart: string;
  slotEnd: string;
  label: string;
  available: boolean;
}

export function generateUpcomingSlots(durationMins = 30, count = 14, baseDate = new Date()): { slotStart: string; slotEnd: string; label: string }[] {
  const start = new Date(baseDate.getTime());
  const mins = start.getUTCMinutes();
  const nextMark = mins < 30 ? 30 : 60;
  start.setUTCMinutes(nextMark, 0, 0);

  const slots: { slotStart: string; slotEnd: string; label: string }[] = [];
  for (let i = 0; i < count; i++) {
    const s = new Date(start.getTime() + i * durationMins * 60_000);
    const e = new Date(s.getTime() + durationMins * 60_000);
    const label = s.toLocaleTimeString('en-IN', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata',
    });
    slots.push({
      slotStart: s.toISOString(),
      slotEnd: e.toISOString(),
      label,
    });
  }
  return slots;
}

export async function getDoctorSlots(
  db: Database,
  doctorId: string,
  durationMins = 30,
  count = 14,
): Promise<DoctorSlot[]> {
  const candidates = generateUpcomingSlots(durationMins, count);
  if (candidates.length === 0) return [];

  const bookedRes = await db.query<{ slot_start: string | Date }>(
    `SELECT slot_start
     FROM appointments
     WHERE doctor_id = $1
       AND status <> 'cancelled'
       AND slot_start >= $2`,
    [doctorId, candidates[0].slotStart],
  );

  const bookedSet = new Set(
    bookedRes.rows.map((r) => new Date(r.slot_start).toISOString()),
  );

  return candidates.map((c) => ({
    ...c,
    available: !bookedSet.has(c.slotStart),
  }));
}

export async function findNextAvailableSlot(
  db: Database,
  doctorId: string,
  afterIso?: string,
): Promise<DoctorSlot | null> {
  const slots = await getDoctorSlots(db, doctorId, 30, 20);
  const afterMs = afterIso ? new Date(afterIso).getTime() : 0;
  return slots.find((s) => s.available && new Date(s.slotStart).getTime() > afterMs) || slots.find((s) => s.available) || null;
}
