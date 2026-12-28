import crypto from 'node:crypto';
import type { Database } from '../db/client.js';
import { config } from '../config.js';
import { estimateTravelMins, haversineKm } from './ranking.js';
import { eventBus } from './events.js';

export type AmbulanceRequestStatus =
  | 'requested'
  | 'accepted'
  | 'on_the_way'
  | 'picked_up'
  | 'arrived'
  | 'cancelled';

const ALLOWED_TRANSITIONS: Record<AmbulanceRequestStatus, AmbulanceRequestStatus[]> = {
  requested: ['accepted', 'cancelled'],
  accepted: ['on_the_way', 'cancelled'],
  on_the_way: ['picked_up', 'cancelled'],
  picked_up: ['arrived'],
  arrived: [],
  cancelled: [],
};

export interface AmbulanceRequestView {
  id: string;
  status: AmbulanceRequestStatus;
  callerName: string | null;
  callerPhone: string | null;
  pickupLat: number;
  pickupLng: number;
  pickupLandmark: string;
  redFlagReason: string;
  escalationCount: number;
  rejectedAmbulanceIds: string[];
  offerExpiresAt: string | null;
  hospitalAlerted: boolean;
  hospitalAcknowledged: boolean;
  createdAt: string;
  updatedAt: string;
  ambulance: {
    id: string;
    vehicleNumber: string;
    operatorName: string;
    driverName: string;
    phone: string;
    hasParamedic: boolean;
    ambulanceType: string;
    lat: number;
    lng: number;
    distanceKm: number;
    etaMinutes: number;
  } | null;
  offeredAmbulance: {
    id: string;
    vehicleNumber: string;
    operatorName: string;
    driverName: string;
    hasParamedic: boolean;
    ambulanceType: string;
    lat: number;
    lng: number;
    distanceKm: number;
  } | null;
  destinationHospital: {
    id: string;
    name: string;
    area: string;
    phone: string;
    lat: number;
    lng: number;
    distanceKm: number;
  } | null;
  /** Real road route coordinates ([lat, lng][]) from ambulance's current GPS to active target */
  routeCoordinates: [number, number][];
}

interface CachedRoadRoute {
  phase: 'to_house' | 'to_hospital';
  points: [number, number][];
  index: number;
}

/**
 * Fetches a real driving route along streets from OSRM.
 * Returns array of [lat, lng] points following real roads.
 */
async function fetchRoadRoute(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
): Promise<[number, number][]> {
  // Skip external network calls during Vitest unit tests
  if (process.env.VITEST) {
    return [
      [fromLat, fromLng],
      [toLat, toLng],
    ];
  }
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`OSRM ${res.status}`);
    const data = (await res.json()) as {
      routes?: { geometry?: { coordinates?: [number, number][] } }[];
    };
    const coords = data.routes?.[0]?.geometry?.coordinates;
    if (coords && coords.length >= 2) {
      // GeoJSON is [lng, lat] -> convert to [lat, lng]
      return coords.map(([lng, lat]) => [Number(lat.toFixed(6)), Number(lng.toFixed(6))]);
    }
  } catch {
    // Fallback below if offline
  }
  return [
    [fromLat, fromLng],
    [toLat, toLng],
  ];
}

export function inferEmergencySpecialty(redFlagReason?: string | null): string | null {
  const text = (redFlagReason || '').toLowerCase();
  if (/(chest|heart|cardiac|palpitation|angina)/.test(text)) return 'Cardiology';
  if (/(stroke|seizure|head injury|unconscious|faint|paralysis|slurred)/.test(text)) return 'Neurology';
  if (/(fracture|bone|road accident|trauma|crash|fall)/.test(text)) return 'Orthopedics';
  return null;
}

export class AmbulanceDispatchService {
  private timers = new Map<string, NodeJS.Timeout>();
  private hospitalAckTimers = new Map<string, NodeJS.Timeout>();
  private unacknowledgedHospitals = new Map<string, string[]>();
  private gpsIntervals = new Map<string, NodeJS.Timeout>();
  private roadRoutes = new Map<string, CachedRoadRoute>();

  constructor(
    private db: Database,
    private timeoutMs: number = config.escalationTimeoutMs,
  ) {}

  clearAllTimers(): void {
    for (const t of this.timers.values()) {
      clearTimeout(t);
    }
    this.timers.clear();
    for (const ht of this.hospitalAckTimers.values()) {
      clearTimeout(ht);
    }
    this.hospitalAckTimers.clear();
    this.unacknowledgedHospitals.clear();
    for (const g of this.gpsIntervals.values()) {
      clearInterval(g);
    }
    this.gpsIntervals.clear();
    this.roadRoutes.clear();
  }

  private clearHospitalAckTimer(requestId: string): void {
    const existing = this.hospitalAckTimers.get(requestId);
    if (existing) {
      clearTimeout(existing);
      this.hospitalAckTimers.delete(requestId);
    }
  }

  private clearGpsLoop(requestId: string): void {
    const existing = this.gpsIntervals.get(requestId);
    if (existing) {
      clearInterval(existing);
      this.gpsIntervals.delete(requestId);
    }
  }

  private startGpsSimulation(requestId: string): void {
    this.clearGpsLoop(requestId);
    // Prime the road route immediately so the first render already has real road geometry
    void this.ensureRoadRoute(requestId).catch(() => {});
    const interval = setInterval(() => {
      void this.stepAmbulanceGps(requestId).catch(() => {});
    }, 2000);
    interval.unref?.();
    this.gpsIntervals.set(requestId, interval);
  }

  private async ensureRoadRoute(requestId: string): Promise<CachedRoadRoute | null> {
    const req = await this.getRequestById(requestId);
    if (!req || !req.ambulance) return null;

    const phase: 'to_house' | 'to_hospital' =
      req.status === 'picked_up' && req.destinationHospital ? 'to_hospital' : 'to_house';

    const existing = this.roadRoutes.get(requestId);
    if (existing && existing.phase === phase && existing.points.length >= 2) {
      return existing;
    }

    const targetLat = phase === 'to_hospital' ? req.destinationHospital!.lat : req.pickupLat;
    const targetLng = phase === 'to_hospital' ? req.destinationHospital!.lng : req.pickupLng;

    const points = await fetchRoadRoute(req.ambulance.lat, req.ambulance.lng, targetLat, targetLng);
    const cached: CachedRoadRoute = { phase, points, index: 0 };
    this.roadRoutes.set(requestId, cached);

    // Emit update immediately so map shows the real road polyline right away
    const updatedView = await this.getRequestById(requestId);
    if (updatedView) {
      eventBus.emit('ambulance_update', updatedView);
    }
    return cached;
  }

  private async stepAmbulanceGps(requestId: string): Promise<void> {
    const req = await this.getRequestById(requestId);
    if (
      !req ||
      !req.ambulance ||
      req.status === 'arrived' ||
      req.status === 'cancelled' ||
      req.status === 'requested'
    ) {
      this.clearGpsLoop(requestId);
      this.roadRoutes.delete(requestId);
      return;
    }

    const route = await this.ensureRoadRoute(requestId);
    if (!route || route.points.length < 2) return;

    // Advance along real road polyline vertices smoothly (about ~18-24 ticks per trip)
    const stepSize = Math.max(1, Math.ceil(route.points.length / 22));
    const nextIdx = Math.min(route.points.length - 1, route.index + stepSize);
    route.index = nextIdx;
    const [nextLat, nextLng] = route.points[nextIdx];

    await this.db.query(
      `UPDATE ambulances SET lat = $2, lng = $3, updated_at = NOW() WHERE id = $1`,
      [req.ambulance.id, nextLat, nextLng],
    );

    const reachedEnd = nextIdx >= route.points.length - 1;

    // As soon as ambulance reaches the patient's house along real roads,
    // automatically switch to picked_up and fetch the real road route back to the hospital!
    if (route.phase === 'to_house' && reachedEnd) {
      await this.db.query(
        `UPDATE ambulance_requests SET status = 'picked_up', updated_at = NOW() WHERE id = $1 AND status IN ('accepted', 'on_the_way')`,
        [requestId],
      );
      this.roadRoutes.delete(requestId);
      await this.ensureRoadRoute(requestId);
    }

    // As soon as ambulance reaches the hospital along real roads with the patient,
    // automatically mark arrived and FREE the ambulance for the next allocation!
    if (route.phase === 'to_hospital' && reachedEnd) {
      await this.db.query(
        `UPDATE ambulance_requests SET status = 'arrived', updated_at = NOW() WHERE id = $1`,
        [requestId],
      );
      await this.db.query(
        `UPDATE ambulances SET status = 'available', updated_at = NOW() WHERE id = $1`,
        [req.ambulance.id],
      );
      this.clearGpsLoop(requestId);
      this.roadRoutes.delete(requestId);
    }

    const updatedView = await this.getRequestById(requestId);
    if (updatedView) {
      eventBus.emit('ambulance_location', {
        ambulanceId: req.ambulance.id,
        lat: nextLat,
        lng: nextLng,
        requestId,
      });
      eventBus.emit('ambulance_update', updatedView);
      if (route.phase === 'to_hospital' && reachedEnd) {
        eventBus.emit('hospital_alert', updatedView);
      }
    }
  }

  async resumeActiveGpsLoops(): Promise<void> {
    const active = await this.db.query<{ id: string }>(
      `SELECT id FROM ambulance_requests WHERE status IN ('accepted', 'on_the_way', 'picked_up') AND ambulance_id IS NOT NULL`,
    );
    for (const row of active.rows) {
      this.startGpsSimulation(row.id);
    }
  }

  async freeAmbulanceRequest(
    requestId: string,
  ): Promise<{ ok: true; request: AmbulanceRequestView } | { ok: false; code: number; error: string }> {
    const existing = await this.db.query<{ status: AmbulanceRequestStatus; ambulance_id: string | null }>(
      `SELECT status, ambulance_id FROM ambulance_requests WHERE id = $1`,
      [requestId],
    );
    const row = existing.rows[0];
    if (!row) {
      return { ok: false, code: 404, error: 'Ambulance request not found.' };
    }
    this.clearTimer(requestId);
    this.clearHospitalAckTimer(requestId);
    this.clearGpsLoop(requestId);
    this.roadRoutes.delete(requestId);

    await this.db.query(
      `UPDATE ambulance_requests SET status = 'arrived', updated_at = NOW() WHERE id = $1`,
      [requestId],
    );
    if (row.ambulance_id) {
      await this.db.query(
        `UPDATE ambulances SET status = 'available', updated_at = NOW() WHERE id = $1`,
        [row.ambulance_id],
      );
    }
    const view = (await this.getRequestById(requestId))!;
    eventBus.emit('ambulance_update', view);
    eventBus.emit('hospital_alert', view);
    return { ok: true, request: view };
  }

  private clearTimer(requestId: string): void {
    const existing = this.timers.get(requestId);
    if (existing) {
      clearTimeout(existing);
      this.timers.delete(requestId);
    }
  }

  private async pickBestAvailableAmbulance(
    pickupLat: number,
    pickupLng: number,
    excludedIds: string[],
  ): Promise<string | null> {
    const res = await this.db.query<{
      id: string;
      lat: number;
      lng: number;
      has_paramedic: boolean;
    }>(
      `SELECT a.id, a.lat, a.lng, a.has_paramedic
       FROM ambulances a
       WHERE a.status = 'available'
         AND NOT EXISTS (
           SELECT 1 FROM ambulance_requests ar
           WHERE ar.ambulance_id = a.id
             AND ar.status IN ('accepted', 'on_the_way', 'picked_up')
         )`,
    );

    const eligible = res.rows
      .filter((a) => !excludedIds.includes(a.id))
      .map((a) => ({
        ...a,
        dist: haversineKm(pickupLat, pickupLng, a.lat, a.lng),
      }));

    if (eligible.length === 0) return null;

    // Prefer paramedic-staffed ambulance if within 2.5km of closest unit
    eligible.sort((a, b) => {
      const effectiveA = a.dist - (a.has_paramedic ? 2.5 : 0);
      const effectiveB = b.dist - (b.has_paramedic ? 2.5 : 0);
      return effectiveA - effectiveB;
    });

    return eligible[0].id;
  }

  async pickBestEmergencyHospital(
    lat: number,
    lng: number,
    options?: {
      redFlagReason?: string | null;
      excludeHospitalIds?: string[];
      requestedHospitalId?: string;
    },
  ): Promise<string | null> {
    const res = await this.db.query<{
      id: string;
      lat: number;
      lng: number;
      emergency_capable: boolean;
      emergency_beds_available: number;
      specialties: string[];
      availability_updated_at: string | Date;
    }>(
      `SELECT id, lat, lng, emergency_capable, emergency_beds_available, specialties, availability_updated_at
       FROM hospitals
       WHERE emergency_capable = TRUE`,
    );

    const excluded = new Set(options?.excludeHospitalIds || []);
    const candidates = res.rows.filter((h) => !excluded.has(h.id));
    if (candidates.length === 0) return null;

    // If caller explicitly selected an ER-capable hospital with open ER beds, honor it
    if (options?.requestedHospitalId) {
      const explicit = candidates.find(
        (h) => h.id === options.requestedHospitalId && h.emergency_capable && h.emergency_beds_available > 0,
      );
      if (explicit) return explicit.id;
    }

    const neededSpecialty = inferEmergencySpecialty(options?.redFlagReason);
    const nowMs = Date.now();

    // Rank ER-capable hospitals by:
    // - ER bed availability (35%): open ER beds required/strongly preferred
    // - Specialty & Trauma capability (25%): matches emergency type + Emergency & Trauma
    // - Travel time (25%): shorter travel time preferred
    // - ER data freshness (15%): recently verified ER capacity over stale records
    const scored = candidates.map((h) => {
      const distKm = haversineKm(lat, lng, h.lat, h.lng);
      const travelMins = estimateTravelMins(distKm);
      const travelScore = Math.max(0, Math.min(1, 1 - travelMins / 45));

      const bedScore =
        h.emergency_beds_available > 0 ? Math.min(1, 0.4 + h.emergency_beds_available / 10) : 0;

      const hasTrauma = h.specialties.some((s) => s.toLowerCase() === 'emergency & trauma');
      const hasClinicalSpec = neededSpecialty
        ? h.specialties.some((s) => s.toLowerCase() === neededSpecialty.toLowerCase())
        : true;
      const capabilityScore =
        hasTrauma && hasClinicalSpec ? 1.0 : hasClinicalSpec ? 0.7 : hasTrauma ? 0.55 : 0.2;

      const updatedMinsAgo = Math.max(
        0,
        Math.round((nowMs - new Date(h.availability_updated_at).getTime()) / 60_000),
      );
      const freshnessScore = updatedMinsAgo <= config.staleThresholdMins ? 1.0 : 0.2;

      const totalScore =
        0.35 * bedScore + 0.25 * capabilityScore + 0.25 * travelScore + 0.15 * freshnessScore;

      return { id: h.id, totalScore, distKm };
    });

    scored.sort((a, b) => b.totalScore - a.totalScore || a.distKm - b.distKm);
    return scored[0].id;
  }

  private scheduleHospitalAckCheck(requestId: string): void {
    this.clearHospitalAckTimer(requestId);
    const timer = setTimeout(() => {
      void this.rerouteUnacknowledgedHospital(requestId).catch(() => {});
    }, this.timeoutMs);
    timer.unref?.();
    this.hospitalAckTimers.set(requestId, timer);
  }

  async rerouteUnacknowledgedHospital(requestId: string): Promise<AmbulanceRequestView | null> {
    this.clearHospitalAckTimer(requestId);

    const res = await this.db.query<{
      status: AmbulanceRequestStatus;
      destination_hospital_id: string | null;
      hospital_acknowledged: boolean;
      pickup_lat: number;
      pickup_lng: number;
      red_flag_reason: string;
    }>(
      `SELECT status, destination_hospital_id, hospital_acknowledged, pickup_lat, pickup_lng, red_flag_reason
       FROM ambulance_requests WHERE id = $1`,
      [requestId],
    );

    const row = res.rows[0];
    if (
      !row ||
      row.hospital_acknowledged ||
      row.status === 'arrived' ||
      row.status === 'cancelled'
    ) {
      return null;
    }

    const prevExcluded = this.unacknowledgedHospitals.get(requestId) || [];
    if (row.destination_hospital_id && !prevExcluded.includes(row.destination_hospital_id)) {
      prevExcluded.push(row.destination_hospital_id);
      this.unacknowledgedHospitals.set(requestId, prevExcluded);
    }

    const nextHospitalId = await this.pickBestEmergencyHospital(
      Number(row.pickup_lat),
      Number(row.pickup_lng),
      {
        redFlagReason: row.red_flag_reason,
        excludeHospitalIds: prevExcluded,
      },
    );

    if (!nextHospitalId || nextHospitalId === row.destination_hospital_id) {
      return null;
    }

    await this.db.query(
      `UPDATE ambulance_requests
       SET destination_hospital_id = $2,
           hospital_alerted = TRUE,
           hospital_acknowledged = FALSE,
           updated_at = NOW()
       WHERE id = $1 AND hospital_acknowledged = FALSE`,
      [requestId, nextHospitalId],
    );

    // If ambulance is heading to hospital, reset cached road route so it reroutes to the new hospital
    const cached = this.roadRoutes.get(requestId);
    if (cached && cached.phase === 'to_hospital') {
      this.roadRoutes.delete(requestId);
      void this.ensureRoadRoute(requestId).catch(() => {});
    }

    this.scheduleHospitalAckCheck(requestId);

    const view = await this.getRequestById(requestId);
    if (view) {
      eventBus.emit('ambulance_update', view);
      eventBus.emit('hospital_alert', view);
    }
    return view;
  }

  async getRequestById(requestId: string): Promise<AmbulanceRequestView | null> {
    const res = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM ambulance_requests WHERE id = $1`,
      [requestId],
    );
    if (res.rows.length === 0) return null;
    return this.hydrateRequest(res.rows[0]);
  }

  async listRequests(filters?: {
    ambulanceId?: string;
    hospitalId?: string;
    activeOnly?: boolean;
  }): Promise<AmbulanceRequestView[]> {
    const res = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM ambulance_requests ORDER BY created_at DESC LIMIT 50`,
    );
    const hydrated = await Promise.all(res.rows.map((r) => this.hydrateRequest(r)));
    return hydrated.filter((req) => {
      if (filters?.activeOnly && (req.status === 'arrived' || req.status === 'cancelled')) {
        return false;
      }
      if (filters?.ambulanceId) {
        const isMine =
          req.ambulance?.id === filters.ambulanceId ||
          req.offeredAmbulance?.id === filters.ambulanceId;
        if (!isMine) return false;
      }
      if (filters?.hospitalId && req.destinationHospital?.id !== filters.hospitalId) {
        return false;
      }
      return true;
    });
  }

  private async hydrateRequest(row: Record<string, unknown>): Promise<AmbulanceRequestView> {
    const pickupLat = Number(row.pickup_lat);
    const pickupLng = Number(row.pickup_lng);

    let ambulance: AmbulanceRequestView['ambulance'] = null;
    if (row.ambulance_id) {
      const aRes = await this.db.query<{
        id: string;
        vehicle_number: string;
        operator_name: string;
        driver_name: string;
        phone: string;
        has_paramedic: boolean;
        ambulance_type: string;
        lat: number;
        lng: number;
      }>(`SELECT * FROM ambulances WHERE id = $1`, [row.ambulance_id]);
      if (aRes.rows[0]) {
        const a = aRes.rows[0];
        const dist = haversineKm(pickupLat, pickupLng, a.lat, a.lng);
        ambulance = {
          id: a.id,
          vehicleNumber: a.vehicle_number,
          operatorName: a.operator_name,
          driverName: a.driver_name,
          phone: a.phone,
          hasParamedic: a.has_paramedic,
          ambulanceType: a.ambulance_type,
          lat: Number(a.lat),
          lng: Number(a.lng),
          distanceKm: dist,
          etaMinutes: Math.max(1, Math.round((dist / 28) * 60)),
        };
      }
    }

    let offeredAmbulance: AmbulanceRequestView['offeredAmbulance'] = null;
    if (row.offered_to_ambulance_id) {
      const oRes = await this.db.query<{
        id: string;
        vehicle_number: string;
        operator_name: string;
        driver_name: string;
        has_paramedic: boolean;
        ambulance_type: string;
        lat: number;
        lng: number;
      }>(`SELECT * FROM ambulances WHERE id = $1`, [row.offered_to_ambulance_id]);
      if (oRes.rows[0]) {
        const a = oRes.rows[0];
        offeredAmbulance = {
          id: a.id,
          vehicleNumber: a.vehicle_number,
          operatorName: a.operator_name,
          driverName: a.driver_name,
          hasParamedic: a.has_paramedic,
          ambulanceType: a.ambulance_type,
          lat: Number(a.lat),
          lng: Number(a.lng),
          distanceKm: haversineKm(pickupLat, pickupLng, a.lat, a.lng),
        };
      }
    }

    let destinationHospital: AmbulanceRequestView['destinationHospital'] = null;
    if (row.destination_hospital_id) {
      const hRes = await this.db.query<{
        id: string;
        name: string;
        area: string;
        phone: string;
        lat: number;
        lng: number;
      }>(`SELECT id, name, area, phone, lat, lng FROM hospitals WHERE id = $1`, [
        row.destination_hospital_id,
      ]);
      if (hRes.rows[0]) {
        const h = hRes.rows[0];
        destinationHospital = {
          id: h.id,
          name: h.name,
          area: h.area,
          phone: h.phone,
          lat: Number(h.lat),
          lng: Number(h.lng),
          distanceKm: haversineKm(pickupLat, pickupLng, h.lat, h.lng),
        };
      }
    }

    const cachedRoute = this.roadRoutes.get(String(row.id));
    const routeCoordinates: [number, number][] =
      cachedRoute && cachedRoute.points.length >= 2
        ? cachedRoute.points.slice(cachedRoute.index)
        : [];

    return {
      id: String(row.id),
      status: row.status as AmbulanceRequestStatus,
      callerName: (row.caller_name as string | null) ?? null,
      callerPhone: (row.caller_phone as string | null) ?? null,
      pickupLat,
      pickupLng,
      pickupLandmark: String(row.pickup_landmark),
      redFlagReason: String(row.red_flag_reason),
      escalationCount: Number(row.escalation_count || 0),
      rejectedAmbulanceIds: (row.rejected_ambulance_ids as string[]) || [],
      offerExpiresAt: row.offer_expires_at ? new Date(String(row.offer_expires_at)).toISOString() : null,
      hospitalAlerted: Boolean(row.hospital_alerted),
      hospitalAcknowledged: Boolean(row.hospital_acknowledged),
      createdAt: new Date(String(row.created_at)).toISOString(),
      updatedAt: new Date(String(row.updated_at)).toISOString(),
      ambulance,
      offeredAmbulance,
      destinationHospital,
      routeCoordinates,
    };
  }

  private scheduleEscalation(requestId: string): void {
    this.clearTimer(requestId);
    const timer = setTimeout(() => {
      void this.escalateRequest(requestId).catch(() => {});
    }, this.timeoutMs);
    timer.unref?.();
    this.timers.set(requestId, timer);
  }

  async createRequest(input: {
    pickupLat: number;
    pickupLng: number;
    pickupLandmark: string;
    callerName?: string;
    callerPhone?: string;
    redFlagReason?: string;
    destinationHospitalId?: string;
    autoAssign?: boolean;
  }): Promise<AmbulanceRequestView> {
    const id = `amb-req-${crypto.randomBytes(4).toString('hex')}`;
    const destinationHospitalId = await this.pickBestEmergencyHospital(
      input.pickupLat,
      input.pickupLng,
      {
        redFlagReason: input.redFlagReason,
        requestedHospitalId: input.destinationHospitalId,
      },
    );

    const firstAmbulanceId = await this.pickBestAvailableAmbulance(
      input.pickupLat,
      input.pickupLng,
      [],
    );

    const immediateAssign = Boolean(input.autoAssign && firstAmbulanceId);
    const offerExpiresAt =
      !immediateAssign && firstAmbulanceId
        ? new Date(Date.now() + this.timeoutMs).toISOString()
        : null;

    await this.db.query(
      `INSERT INTO ambulance_requests
       (id, ambulance_id, offered_to_ambulance_id, destination_hospital_id, caller_name, caller_phone,
        pickup_lat, pickup_lng, pickup_landmark, red_flag_reason, status, offer_expires_at, hospital_alerted)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,TRUE)`,
      [
        id,
        immediateAssign ? firstAmbulanceId : null,
        immediateAssign ? null : firstAmbulanceId,
        destinationHospitalId,
        input.callerName?.trim() || null,
        input.callerPhone?.trim() || null,
        input.pickupLat,
        input.pickupLng,
        input.pickupLandmark.trim() || 'Live GPS Location',
        input.redFlagReason?.trim() || 'Emergency Ambulance Confirmed',
        immediateAssign ? 'on_the_way' : 'requested',
        offerExpiresAt,
      ],
    );

    if (immediateAssign && firstAmbulanceId) {
      await this.db.query(
        `UPDATE ambulances SET status = 'busy', updated_at = NOW() WHERE id = $1`,
        [firstAmbulanceId],
      );
      this.startGpsSimulation(id);
    } else if (firstAmbulanceId) {
      this.scheduleEscalation(id);
    }

    if (destinationHospitalId) {
      this.scheduleHospitalAckCheck(id);
    }

    const view = (await this.getRequestById(id))!;
    eventBus.emit('ambulance_update', view);
    eventBus.emit('hospital_alert', view);
    return view;
  }

  async escalateRequest(requestId: string): Promise<AmbulanceRequestView | null> {
    this.clearTimer(requestId);

    const res = await this.db.query<{
      status: string;
      offered_to_ambulance_id: string | null;
      rejected_ambulance_ids: string[];
      pickup_lat: number;
      pickup_lng: number;
    }>(
      `SELECT status, offered_to_ambulance_id, rejected_ambulance_ids, pickup_lat, pickup_lng
       FROM ambulance_requests WHERE id = $1`,
      [requestId],
    );

    const row = res.rows[0];
    if (!row || row.status !== 'requested') {
      return null;
    }

    const rejected = [...(row.rejected_ambulance_ids || [])];
    if (row.offered_to_ambulance_id && !rejected.includes(row.offered_to_ambulance_id)) {
      rejected.push(row.offered_to_ambulance_id);
    }

    const nextAmbulanceId = await this.pickBestAvailableAmbulance(
      row.pickup_lat,
      row.pickup_lng,
      rejected,
    );

    const nextExpiresAt = nextAmbulanceId
      ? new Date(Date.now() + this.timeoutMs).toISOString()
      : null;

    await this.db.query(
      `UPDATE ambulance_requests
       SET offered_to_ambulance_id = $2,
           rejected_ambulance_ids = $3,
           escalation_count = escalation_count + 1,
           offer_expires_at = $4,
           updated_at = NOW()
       WHERE id = $1 AND status = 'requested'`,
      [requestId, nextAmbulanceId, rejected, nextExpiresAt],
    );

    if (nextAmbulanceId) {
      this.scheduleEscalation(requestId);
    }

    const view = await this.getRequestById(requestId);
    if (view) {
      eventBus.emit('ambulance_update', view);
    }
    return view;
  }

  async acceptRequest(
    requestId: string,
    ambulanceId: string,
  ): Promise<{ ok: true; request: AmbulanceRequestView } | { ok: false; code: number; error: string }> {
    const existing = await this.db.query<{ status: string }>(
      `SELECT status FROM ambulance_requests WHERE id = $1`,
      [requestId],
    );
    if (!existing.rows[0]) {
      return { ok: false, code: 404, error: 'Ambulance request not found.' };
    }
    if (existing.rows[0].status !== 'requested') {
      return {
        ok: false,
        code: 409,
        error: `Request is already ${existing.rows[0].status} and cannot be accepted again.`,
      };
    }

    try {
      // Protected by DB unique index `one_active_request_per_ambulance`
      const updated = await this.db.query<{ id: string }>(
        `UPDATE ambulance_requests
         SET ambulance_id = $2,
             offered_to_ambulance_id = NULL,
             offer_expires_at = NULL,
             status = 'accepted',
             updated_at = NOW()
         WHERE id = $1 AND status = 'requested'
         RETURNING id`,
        [requestId, ambulanceId],
      );

      if (updated.rows.length === 0) {
        return { ok: false, code: 409, error: 'Request was already claimed by another ambulance.' };
      }

      await this.db.query(
        `UPDATE ambulances SET status = 'busy', updated_at = NOW() WHERE id = $1`,
        [ambulanceId],
      );

      this.clearTimer(requestId);
      this.startGpsSimulation(requestId);
      const view = (await this.getRequestById(requestId))!;
      eventBus.emit('ambulance_update', view);
      eventBus.emit('hospital_alert', view);
      return { ok: true, request: view };
    } catch (err: unknown) {
      const pgCode = (err as { code?: string })?.code;
      if (pgCode === '23505') {
        return {
          ok: false,
          code: 409,
          error: 'This ambulance already has an active emergency request. Complete it before accepting another.',
        };
      }
      throw err;
    }
  }

  async declineRequest(requestId: string, ambulanceId: string): Promise<AmbulanceRequestView | null> {
    const rowRes = await this.db.query<{ offered_to_ambulance_id: string | null; status: string }>(
      `SELECT offered_to_ambulance_id, status FROM ambulance_requests WHERE id = $1`,
      [requestId],
    );
    const row = rowRes.rows[0];
    if (!row || row.status !== 'requested') return null;
    if (row.offered_to_ambulance_id !== ambulanceId) {
      // Record rejection anyway if offered
      await this.db.query(
        `UPDATE ambulance_requests
         SET rejected_ambulance_ids = array_append(rejected_ambulance_ids, $2)
         WHERE id = $1`,
        [requestId, ambulanceId],
      );
    }
    return this.escalateRequest(requestId);
  }

  async updateStatus(
    requestId: string,
    nextStatus: AmbulanceRequestStatus,
    actorAmbulanceId?: string,
  ): Promise<{ ok: true; request: AmbulanceRequestView } | { ok: false; code: number; error: string }> {
    const existing = await this.db.query<{ status: AmbulanceRequestStatus; ambulance_id: string | null }>(
      `SELECT status, ambulance_id FROM ambulance_requests WHERE id = $1`,
      [requestId],
    );
    const row = existing.rows[0];
    if (!row) {
      return { ok: false, code: 404, error: 'Ambulance request not found.' };
    }

    if (actorAmbulanceId && row.ambulance_id && row.ambulance_id !== actorAmbulanceId) {
      return { ok: false, code: 403, error: 'Only the assigned ambulance can update this request.' };
    }

    const allowed = ALLOWED_TRANSITIONS[row.status] || [];
    if (!allowed.includes(nextStatus)) {
      return {
        ok: false,
        code: 400,
        error: `Invalid state transition from "${row.status}" to "${nextStatus}".`,
      };
    }

    await this.db.query(
      `UPDATE ambulance_requests SET status = $2, updated_at = NOW() WHERE id = $1`,
      [requestId, nextStatus],
    );

    if (nextStatus === 'on_the_way' || nextStatus === 'picked_up') {
      this.startGpsSimulation(requestId);
    }

    if (nextStatus === 'arrived' || nextStatus === 'cancelled') {
      this.clearTimer(requestId);
      this.clearHospitalAckTimer(requestId);
      this.clearGpsLoop(requestId);
      if (row.ambulance_id) {
        await this.db.query(
          `UPDATE ambulances SET status = 'available', updated_at = NOW() WHERE id = $1`,
          [row.ambulance_id],
        );
      }
    }

    const view = (await this.getRequestById(requestId))!;
    eventBus.emit('ambulance_update', view);
    eventBus.emit('hospital_alert', view);
    return { ok: true, request: view };
  }

  async acknowledgeHospitalAlert(
    requestId: string,
    acknowledgingHospitalId?: string,
  ): Promise<{ ok: true; request: AmbulanceRequestView } | { ok: false; code: number; error: string }> {
    const reqRes = await this.db.query<{
      id: string;
      destination_hospital_id: string | null;
      status: AmbulanceRequestStatus;
    }>(
      `SELECT id, destination_hospital_id, status FROM ambulance_requests WHERE id = $1`,
      [requestId],
    );
    const existing = reqRes.rows[0];
    if (!existing) {
      return { ok: false, code: 404, error: 'Ambulance request not found.' };
    }

    const targetHospitalId = acknowledgingHospitalId || existing.destination_hospital_id;
    if (targetHospitalId) {
      const hospRes = await this.db.query<{ emergency_capable: boolean }>(
        `SELECT emergency_capable FROM hospitals WHERE id = $1`,
        [targetHospitalId],
      );
      if (!hospRes.rows[0]) {
        return { ok: false, code: 404, error: 'Hospital not found.' };
      }
      if (!hospRes.rows[0].emergency_capable) {
        return {
          ok: false,
          code: 400,
          error: 'Only ER-capable hospitals can acknowledge and receive emergency ambulances.',
        };
      }
    }

    this.clearHospitalAckTimer(requestId);
    this.unacknowledgedHospitals.delete(requestId);

    const destinationChanged =
      Boolean(targetHospitalId) && targetHospitalId !== existing.destination_hospital_id;

    await this.db.query(
      `UPDATE ambulance_requests
       SET destination_hospital_id = COALESCE($2, destination_hospital_id),
           hospital_alerted = TRUE,
           hospital_acknowledged = TRUE,
           updated_at = NOW()
       WHERE id = $1`,
      [requestId, targetHospitalId ?? null],
    );

    if (destinationChanged) {
      const cached = this.roadRoutes.get(requestId);
      if (cached && cached.phase === 'to_hospital') {
        this.roadRoutes.delete(requestId);
        void this.ensureRoadRoute(requestId).catch(() => {});
      }
    }

    const view = (await this.getRequestById(requestId))!;
    eventBus.emit('hospital_alert', view);
    eventBus.emit('ambulance_update', view);
    return { ok: true, request: view };
  }
}
