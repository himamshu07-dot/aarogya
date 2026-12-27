import { useCallback, useEffect, useState } from 'react';
import {
  Ambulance,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  MapPin,
  ShieldCheck,
  Siren,
  XCircle,
} from 'lucide-react';
import { api } from '../api';
import type { AmbulanceRequest, AmbulanceUnit, AuthUser } from '../types';

interface Props {
  user: AuthUser;
  token: string;
  refreshSignal: number;
  onDataUpdated: () => void;
}

export function AmbulanceConsole({ user, token, refreshSignal, onDataUpdated }: Props) {
  const [fleet, setFleet] = useState<AmbulanceUnit[]>([]);
  const [requests, setRequests] = useState<AmbulanceRequest[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  const loadData = useCallback(async () => {
    try {
      const [fleetRes, reqRes] = await Promise.all([
        api.getAmbulances(),
        api.listAmbulanceRequests({ activeOnly: true }),
      ]);
      setFleet(fleetRes.ambulances);
      setRequests(reqRes.requests);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData, refreshSignal]);

  const myUnit = fleet.find((a) => a.id === user.ambulanceId) || null;
  const myActiveJob = requests.find(
    (r) => r.ambulance?.id === user.ambulanceId && r.status !== 'arrived' && r.status !== 'cancelled',
  );
  const offeredToMe = requests.filter(
    (r) => r.status === 'requested' && r.offeredAmbulance?.id === user.ambulanceId,
  );
  const otherOpen = requests.filter(
    (r) => r.status === 'requested' && r.offeredAmbulance?.id !== user.ambulanceId,
  );

  const handleAccept = async (reqId: string) => {
    setBusyId(reqId);
    setError(null);
    try {
      await api.acceptAmbulanceRequest(reqId, token);
      await loadData();
      onDataUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not accept dispatch.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDecline = async (reqId: string) => {
    setBusyId(reqId);
    setError(null);
    try {
      await api.declineAmbulanceRequest(reqId, token);
      await loadData();
      onDataUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not decline dispatch.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAdvance = async (reqId: string, nextStatus: string) => {
    setBusyId(reqId);
    setError(null);
    try {
      await api.updateAmbulanceStatus(reqId, nextStatus, token);
      await loadData();
      onDataUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status.');
    } finally {
      setBusyId(null);
    }
  };

  const nextStepAction: Record<string, { next: string; label: string } | undefined> = {
    accepted: { next: 'on_the_way', label: 'Mark: On the Way to Patient' },
    on_the_way: { next: 'picked_up', label: 'Mark: Patient Picked Up' },
    picked_up: { next: 'arrived', label: 'Mark: Arrived at Destination Hospital' },
  };

  return (
    <div className="space-y-5">
      {/* Unit Header */}
      <div className="rounded-2xl border border-[#D1C3CB] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF3C7] px-3 py-0.5 text-xs font-semibold text-[#78350F]">
              <Ambulance className="h-3.5 w-3.5" />
              Ambulance Operator Console (1 Active Request Max)
            </span>
            <h2 className="mt-1.5 font-editorial text-2xl font-semibold text-[#1C1C19]">
              {myUnit ? `${myUnit.vehicleNumber} · ${myUnit.operatorName}` : user.name}
            </h2>
            {myUnit && (
              <p className="mt-0.5 text-xs text-[#4E444B]">
                Driver: {myUnit.driverName} · Base: {myUnit.baseArea} ·{' '}
                <strong>{myUnit.hasParamedic ? 'Trained Paramedic ALS' : 'Basic BLS'}</strong>
              </p>
            )}
          </div>

          {myUnit && (
            <span
              className={`rounded-full px-3.5 py-1.5 font-mono text-xs font-bold uppercase ${
                myUnit.status === 'available'
                  ? 'bg-[#ECFDF5] text-[#065F46]'
                  : 'bg-[#FEE2E2] text-[#7F1D1D]'
              }`}
            >
              Unit Status: {myUnit.status}
            </span>
          )}
        </div>

        {error && (
          <div className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800">
            {error}
          </div>
        )}
      </div>

      {/* Active Assigned Mission */}
      {myActiveJob && (
        <div className="rounded-2xl border-2 border-teal-600 bg-white p-5 shadow-md">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-700 px-3 py-1 text-xs font-bold uppercase text-white">
              Active Emergency Mission · {myActiveJob.status.replace(/_/g, ' ')}
            </span>
            <span className="text-xs font-semibold text-slate-500">{myActiveJob.id}</span>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl bg-slate-50 p-3.5">
              <p className="flex items-center gap-1 text-xs font-bold uppercase text-slate-500">
                <MapPin className="h-3.5 w-3.5 text-red-600" /> Pickup Point
              </p>
              <p className="mt-1 text-sm font-bold text-slate-900">{myActiveJob.pickupLandmark}</p>
              <p className="text-xs text-slate-600">
                Coords: {myActiveJob.pickupLat.toFixed(4)}, {myActiveJob.pickupLng.toFixed(4)}
              </p>
              <p className="mt-1 text-xs font-semibold text-red-700">
                Emergency: {myActiveJob.redFlagReason}
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 p-3.5">
              <p className="flex items-center gap-1 text-xs font-bold uppercase text-slate-500">
                <Building2 className="h-3.5 w-3.5 text-teal-700" /> Destination Hospital
              </p>
              <p className="mt-1 text-sm font-bold text-slate-900">
                {myActiveJob.destinationHospital?.name || 'Nearest ER'}
              </p>
              <p className="text-xs text-slate-600">
                {myActiveJob.destinationHospital?.area} · {myActiveJob.destinationHospital?.phone}
              </p>
              <p className="mt-1 text-xs font-semibold text-emerald-700">
                {myActiveJob.hospitalAcknowledged
                  ? 'Hospital ER acknowledged & ready'
                  : 'Hospital ER pre-alert sent'}
              </p>
            </div>
          </div>

          {nextStepAction[myActiveJob.status] && (
            <button
              type="button"
              disabled={busyId === myActiveJob.id}
              onClick={() =>
                handleAdvance(myActiveJob.id, nextStepAction[myActiveJob.status]!.next)
              }
              className="mt-4 flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-3 text-sm font-extrabold text-white shadow-sm hover:bg-teal-800 disabled:opacity-50"
            >
              {nextStepAction[myActiveJob.status]!.label}
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      {/* Incoming Dispatch Offers for THIS Ambulance */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Siren className="h-5 w-5 text-red-700" />
          Incoming Offers Assigned to Your Unit ({offeredToMe.length})
        </h3>

        {offeredToMe.length === 0 ? (
          <p className="mt-3 rounded-xl bg-slate-50 p-4 text-xs text-slate-500">
            No pending dispatch offers for {myUnit?.vehicleNumber || 'this unit'}. Trigger an emergency request in the Patient tab to test live dispatch & 30s escalation!
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {offeredToMe.map((req) => {
              const secs = req.offerExpiresAt
                ? Math.max(0, Math.ceil((new Date(req.offerExpiresAt).getTime() - nowMs) / 1000))
                : null;
              return (
                <div
                  key={req.id}
                  className="rounded-xl border-2 border-red-400 bg-red-50 p-4 shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-extrabold text-red-950">
                      EMERGENCY OFFER: {req.redFlagReason}
                    </span>
                    {secs !== null && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-700 px-2.5 py-1 text-xs font-extrabold text-white">
                        <Clock className="h-3.5 w-3.5" />
                        Escalates in {secs}s
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-xs text-red-900">
                    <strong>Pickup:</strong> {req.pickupLandmark} ({req.pickupLat.toFixed(4)},{' '}
                    {req.pickupLng.toFixed(4)})
                  </p>
                  <p className="text-xs text-red-900">
                    <strong>Destination:</strong> {req.destinationHospital?.name || 'Nearest ER'}
                  </p>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => handleAccept(req.id)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Accept Dispatch
                    </button>
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => handleDecline(req.id)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-red-300 bg-white px-4 py-2 text-xs font-bold text-red-800 hover:bg-red-100 disabled:opacity-50"
                    >
                      <XCircle className="h-4 w-4" />
                      Decline (Escalate to Next Unit)
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {otherOpen.length > 0 && (
          <div className="mt-4 border-t border-slate-100 pt-4">
            <p className="text-xs font-bold uppercase text-slate-500">
              Other Open Requests in Pilot Area (Claim if Available)
            </p>
            <div className="mt-2 space-y-2">
              {otherOpen.map((req) => (
                <div
                  key={req.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-slate-900">
                      {req.pickupLandmark} — {req.redFlagReason}
                    </p>
                    <p className="text-slate-500">
                      Currently offered to: {req.offeredAmbulance?.vehicleNumber || 'Escalated / Unassigned'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => handleAccept(req.id)}
                    className="cursor-pointer rounded-lg bg-teal-700 px-3 py-1.5 font-bold text-white hover:bg-teal-800"
                  >
                    Claim Request
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Fleet Status Overview */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="text-sm font-bold text-slate-900">Bengaluru Pilot Fleet Status</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {fleet.map((a) => (
            <div
              key={a.id}
              className={`rounded-xl border p-3 text-xs ${
                a.id === user.ambulanceId
                  ? 'border-teal-500 bg-teal-50/40'
                  : 'border-slate-200 bg-slate-50/60'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">{a.vehicleNumber}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                    a.status === 'available'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-red-100 text-red-800'
                  }`}
                >
                  {a.status}
                </span>
              </div>
              <p className="mt-1 text-slate-600">
                {a.operatorName} · {a.baseArea}
              </p>
              <p className="mt-1 inline-flex items-center gap-1 font-semibold text-slate-700">
                <ShieldCheck className="h-3.5 w-3.5 text-teal-700" />
                {a.hasParamedic ? a.ambulanceType : 'Basic (No Paramedic)'}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
