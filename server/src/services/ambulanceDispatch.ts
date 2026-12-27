import crypto from 'node:crypto';
import type { Database } from '../db/client.js';
import { config } from '../config.js';
import { haversineKm } from './ranking.js';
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
    distanceKm: number;
  } | null;
  offeredAmbulance: {
    id: string;
    vehicleNumber: string;
    operatorName: string;
    driverName: string;
    hasParamedic: boolean;
    ambulanceType: string;
    distanceKm: number;
  } | null;
  destinationHospital: {
    id: string;
    name: string;
    area: string;
    phone: string;
    distanceKm: number;
  } | null;
}

export class AmbulanceDispatchService {
  private timers = new Map<string, NodeJS.Timeout>();

  constructor(
    private db: Database,
    private timeoutMs: number = config.escalationTimeoutMs,
  ) {}

  clearAllTimers(): void {
    for (const t of this.timers.values()) {
      clearTimeout(t);
    }
    this.timers.clear();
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

  private async pickNearestEmergencyHospital(lat: number, lng: number): Promise<string | null> {
    const res = await this.db.query<{ id: string; lat: number; lng: number }>(
      `SELECT id, lat, lng FROM hospitals WHERE emergency_capable = TRUE`,
    );
    if (res.rows.length === 0) return null;
    const sorted = res.rows
      .map((h) => ({ id: h.id, dist: haversineKm(lat, lng, h.lat, h.lng) }))
      .sort((a, b) => a.dist - b.dist);
    return sorted[0].id;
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
        ambulance = {
          id: a.id,
          vehicleNumber: a.vehicle_number,
          operatorName: a.operator_name,
          driverName: a.driver_name,
          phone: a.phone,
          hasParamedic: a.has_paramedic,
          ambulanceType: a.ambulance_type,
          distanceKm: haversineKm(pickupLat, pickupLng, a.lat, a.lng),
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
          distanceKm: haversineKm(pickupLat, pickupLng, h.lat, h.lng),
        };
      }
    }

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
  }): Promise<AmbulanceRequestView> {
    const id = `amb-req-${crypto.randomBytes(4).toString('hex')}`;
    const destinationHospitalId =
      input.destinationHospitalId ||
      (await this.pickNearestEmergencyHospital(input.pickupLat, input.pickupLng));

    const firstAmbulanceId = await this.pickBestAvailableAmbulance(
      input.pickupLat,
      input.pickupLng,
      [],
    );

    const offerExpiresAt = firstAmbulanceId
      ? new Date(Date.now() + this.timeoutMs).toISOString()
      : null;

    await this.db.query(
      `INSERT INTO ambulance_requests
       (id, offered_to_ambulance_id, destination_hospital_id, caller_name, caller_phone,
        pickup_lat, pickup_lng, pickup_landmark, red_flag_reason, status, offer_expires_at, hospital_alerted)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'requested',$10,TRUE)`,
      [
        id,
        firstAmbulanceId,
        destinationHospitalId,
        input.callerName?.trim() || null,
        input.callerPhone?.trim() || null,
        input.pickupLat,
        input.pickupLng,
        input.pickupLandmark.trim() || 'Pinned GPS location',
        input.redFlagReason?.trim() || 'One-tap Emergency SOS',
        offerExpiresAt,
      ],
    );

    if (firstAmbulanceId) {
      this.scheduleEscalation(id);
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

    if (nextStatus === 'arrived' || nextStatus === 'cancelled') {
      this.clearTimer(requestId);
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

  async acknowledgeHospitalAlert(requestId: string): Promise<AmbulanceRequestView | null> {
    await this.db.query(
      `UPDATE ambulance_requests SET hospital_acknowledged = TRUE, updated_at = NOW() WHERE id = $1`,
      [requestId],
    );
    const view = await this.getRequestById(requestId);
    if (view) {
      eventBus.emit('hospital_alert', view);
      eventBus.emit('ambulance_update', view);
    }
    return view;
  }
}
