import type { Database } from '../db/client.js';
import { config } from '../config.js';
import { getDoctorSlots, type DoctorSlot } from './slots.js';

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export interface HospitalDoctorSummary {
  id: string;
  name: string;
  qualification: string;
  specialty: string;
  consultationFeeInr: number;
  availabilityUpdatedAt: string;
  updatedMinsAgo: number;
  isStale: boolean;
  nextSlot: DoctorSlot | null;
  availableSlotCount: number;
  slots: DoctorSlot[];
}

export interface RankedHospital {
  id: string;
  name: string;
  address: string;
  area: string;
  landmark: string;
  phone: string;
  lat: number;
  lng: number;
  specialties: string[];
  emergencyCapable: boolean;
  emergencyBedsAvailable: number;
  availabilityUpdatedAt: string;
  updatedMinsAgo: number;
  isStale: boolean;
  staleWarning: string | null;
  distanceKm: number;
  estimatedTravelMins: number;
  openSlotCount: number;
  score: number;
  scoreBreakdown: {
    travelTime: number;
    openSlots: number;
    dataFreshness: number;
    weights: { travelTime: number; openSlots: number; dataFreshness: number };
  };
  reasonSummary: string;
  nextAvailableSlotLabel: string | null;
  doctors: HospitalDoctorSummary[];
}

export const RANKING_WEIGHTS = {
  travelTime: 0.45,
  openSlots: 0.35,
  dataFreshness: 0.2,
} as const;

export function estimateTravelMins(distanceKm: number): number {
  // Urban city average speed ~24 km/h (2.5 mins/km), minimum 2 mins
  return Math.max(2, Math.round((distanceKm / 24) * 60));
}

export function computeHospitalScore(params: {
  distanceKm: number;
  earliestSlotMinsAway: number | null;
  openSlotCount: number;
  updatedMinsAgo: number;
  isStale?: boolean;
}): {
  score: number;
  estimatedTravelMins: number;
  travelTime: number;
  openSlots: number;
  dataFreshness: number;
} {
  const estimatedTravelMins = estimateTravelMins(params.distanceKm);
  // 0 min => 1.0, 45+ min => 0.0
  const travelTime = Math.max(0, Math.min(1, Number((1 - estimatedTravelMins / 45).toFixed(3))));

  // Open slots combines how soon the next slot is (70%) + open slot count capacity (30%)
  let openSlots = 0;
  if (params.earliestSlotMinsAway !== null && params.openSlotCount > 0) {
    let immediacy = 0.45;
    if (params.earliestSlotMinsAway <= 60) immediacy = 1.0;
    else if (params.earliestSlotMinsAway <= 120) immediacy = 0.85;
    else if (params.earliestSlotMinsAway <= 240) immediacy = 0.65;

    const volume = Math.min(1, params.openSlotCount / 6);
    openSlots = Number((0.7 * immediacy + 0.3 * volume).toFixed(3));
  }

  // Data freshness rewards recently verified hospital availability
  let dataFreshness: number;
  if (params.updatedMinsAgo <= 5) dataFreshness = 1.0;
  else if (params.updatedMinsAgo <= 15) dataFreshness = 0.85;
  else if (params.updatedMinsAgo <= config.staleThresholdMins && !params.isStale) dataFreshness = 0.65;
  else if (params.updatedMinsAgo <= 60) dataFreshness = 0.3;
  else dataFreshness = 0.1;

  // Specialty is applied as a filter before ranking.
  // Score = 0.45 * travel time + 0.35 * open slots + 0.20 * data freshness
  const rawScore =
    RANKING_WEIGHTS.travelTime * travelTime +
    RANKING_WEIGHTS.openSlots * openSlots +
    RANKING_WEIGHTS.dataFreshness * dataFreshness;
  const score = Number(rawScore.toFixed(3));

  return {
    score,
    estimatedTravelMins,
    travelTime,
    openSlots,
    dataFreshness: Number(dataFreshness.toFixed(3)),
  };
}

export async function rankHospitals(
  db: Database,
  options: {
    specialty?: string;
    lat: number;
    lng: number;
    includeStale?: boolean;
  },
): Promise<RankedHospital[]> {
  const includeStale = options.includeStale !== false;

  const hospRows = await db.query<{
    id: string;
    name: string;
    address: string;
    area: string;
    landmark: string;
    phone: string;
    lat: number;
    lng: number;
    specialties: string[];
    emergency_capable: boolean;
    emergency_beds_available: number;
    availability_updated_at: string | Date;
  }>('SELECT * FROM hospitals ORDER BY name ASC');

  const docRows = await db.query<{
    id: string;
    hospital_id: string;
    name: string;
    qualification: string;
    specialty: string;
    consultation_fee_inr: number;
    slot_duration_mins: number;
    availability_updated_at: string | Date;
    active: boolean;
  }>('SELECT * FROM doctors WHERE active = TRUE ORDER BY name ASC');

  const requestedSpecialty = options.specialty?.trim() || '';
  const nowMs = Date.now();

  const ranked: RankedHospital[] = [];

  for (const h of hospRows.rows) {
    const hasSpecialty =
      !requestedSpecialty ||
      h.specialties.some((s) => s.toLowerCase() === requestedSpecialty.toLowerCase());

    // Spec: "First filter to hospitals that have the required specialty, then rank them."
    if (requestedSpecialty && !hasSpecialty) {
      continue;
    }

    const updatedMs = new Date(h.availability_updated_at).getTime();
    const updatedMinsAgo = Math.max(0, Math.round((nowMs - updatedMs) / 60_000));
    const isStale = updatedMinsAgo > config.staleThresholdMins;

    if (!includeStale && isStale) {
      continue;
    }

    const hospDoctors = docRows.rows.filter(
      (d) =>
        d.hospital_id === h.id &&
        (!requestedSpecialty ||
          requestedSpecialty === 'Emergency & Trauma' ||
          d.specialty.toLowerCase() === requestedSpecialty.toLowerCase()),
    );

    const doctorSummaries: HospitalDoctorSummary[] = [];
    let earliestSlotMs: number | null = null;
    let earliestSlotLabel: string | null = null;

    for (const d of hospDoctors) {
      const slots = await getDoctorSlots(db, d.id, d.slot_duration_mins, 10);
      const openSlots = slots.filter((s) => s.available);
      const nextSlot = openSlots[0] || null;
      const docUpdatedMins = Math.max(
        0,
        Math.round((nowMs - new Date(d.availability_updated_at).getTime()) / 60_000),
      );

      if (nextSlot) {
        const ms = new Date(nextSlot.slotStart).getTime();
        if (earliestSlotMs === null || ms < earliestSlotMs) {
          earliestSlotMs = ms;
          earliestSlotLabel = nextSlot.label;
        }
      }

      doctorSummaries.push({
        id: d.id,
        name: d.name,
        qualification: d.qualification,
        specialty: d.specialty,
        consultationFeeInr: d.consultation_fee_inr,
        availabilityUpdatedAt: new Date(d.availability_updated_at).toISOString(),
        updatedMinsAgo: docUpdatedMins,
        isStale: docUpdatedMins > config.staleThresholdMins,
        nextSlot,
        availableSlotCount: openSlots.length,
        slots,
      });
    }

    const distanceKm = haversineKm(options.lat, options.lng, h.lat, h.lng);
    const earliestSlotMinsAway =
      earliestSlotMs !== null ? Math.max(0, Math.round((earliestSlotMs - nowMs) / 60_000)) : null;
    const totalOpenSlots = doctorSummaries.reduce((sum, d) => sum + d.availableSlotCount, 0);
    const isEmergencyQuery = requestedSpecialty === 'Emergency & Trauma';

    const scoreCalc = computeHospitalScore({
      distanceKm,
      earliestSlotMinsAway:
        isEmergencyQuery && h.emergency_capable && h.emergency_beds_available > 0
          ? 0
          : earliestSlotMinsAway,
      openSlotCount: isEmergencyQuery ? h.emergency_beds_available : totalOpenSlots,
      updatedMinsAgo,
      isStale,
    });

    const specialtyText = requestedSpecialty
      ? `${requestedSpecialty} available`
      : `${h.specialties.length} specialties`;
    const slotText =
      isEmergencyQuery
        ? `${h.emergency_beds_available} ER beds open`
        : earliestSlotLabel
          ? `next slot ${earliestSlotLabel} (${totalOpenSlots} open)`
          : 'no upcoming slots';
    const staleSuffix = isStale ? ` · stale (${updatedMinsAgo}m ago)` : ` · fresh (${updatedMinsAgo}m ago)`;

    ranked.push({
      id: h.id,
      name: h.name,
      address: h.address,
      area: h.area,
      landmark: h.landmark,
      phone: h.phone,
      lat: h.lat,
      lng: h.lng,
      specialties: h.specialties,
      emergencyCapable: h.emergency_capable,
      emergencyBedsAvailable: h.emergency_beds_available,
      availabilityUpdatedAt: new Date(h.availability_updated_at).toISOString(),
      updatedMinsAgo,
      isStale,
      staleWarning: isStale
        ? `Availability was last updated ${updatedMinsAgo} minutes ago. Call hospital to confirm before traveling.`
        : null,
      distanceKm,
      estimatedTravelMins: scoreCalc.estimatedTravelMins,
      openSlotCount: isEmergencyQuery ? h.emergency_beds_available : totalOpenSlots,
      score: scoreCalc.score,
      scoreBreakdown: {
        travelTime: scoreCalc.travelTime,
        openSlots: scoreCalc.openSlots,
        dataFreshness: scoreCalc.dataFreshness,
        weights: { ...RANKING_WEIGHTS },
      },
      reasonSummary: `${specialtyText} · ${distanceKm} km (~${scoreCalc.estimatedTravelMins} min) · ${slotText}${staleSuffix}`,
      nextAvailableSlotLabel: earliestSlotLabel,
      doctors: doctorSummaries,
    });
  }

  // Deterministic ranking: higher transparent score first, then closer distance
  ranked.sort((a, b) => b.score - a.score || a.distanceKm - b.distanceKm);
  return ranked;
}
