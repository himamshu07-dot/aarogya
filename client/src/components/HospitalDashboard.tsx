import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Lock,
  RefreshCw,
  Siren,
} from 'lucide-react';
import { api } from '../api';
import type { AmbulanceRequest, Appointment, AuthUser, RankedHospital } from '../types';

interface Props {
  user: AuthUser;
  token: string;
  refreshSignal: number;
  onDataUpdated: () => void;
}

export function HospitalDashboard({ user, token, refreshSignal, onDataUpdated }: Props) {
  const [hospital, setHospital] = useState<RankedHospital | null>(null);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [alerts, setAlerts] = useState<AmbulanceRequest[]>([]);
  const [erBeds, setErBeds] = useState<number>(6);
  const [refreshing, setRefreshing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!user.hospitalId) return;
    try {
      const [hospRes, apptRes, reqRes] = await Promise.all([
        api.getHospitals({ lat: 12.9352, lng: 77.6245, includeStale: true }),
        api.getAppointments({ hospitalId: user.hospitalId }, token),
        api.listAmbulanceRequests({ hospitalId: user.hospitalId, activeOnly: true }),
      ]);
      const mine = hospRes.hospitals.find((h) => h.id === user.hospitalId) || null;
      setHospital(mine);
      if (mine) setErBeds(mine.emergencyBedsAvailable);
      setAppointments(apptRes.appointments);
      setAlerts(reqRes.requests);
    } catch {
      // handled gracefully
    }
  }, [user.hospitalId, token]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshSignal]);

  const handleRefreshAvailability = async () => {
    setRefreshing(true);
    setMessage(null);
    try {
      await api.refreshHospitalAvailability(token, erBeds);
      setMessage('Live doctor slots and ER bed count marked fresh right now!');
      await loadData();
      onDataUpdated();
    } finally {
      setRefreshing(false);
    }
  };

  const handleAcknowledge = async (reqId: string) => {
    await api.acknowledgeHospitalAlert(reqId, token);
    await loadData();
    onDataUpdated();
  };

  return (
    <div className="space-y-5">
      {/* Hospital Header & Freshness Control */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-100 px-2.5 py-0.5 text-xs font-bold text-teal-900">
              <Building2 className="h-3.5 w-3.5" />
              Hospital Admin Portal (Role-Restricted)
            </span>
            <h2 className="mt-1.5 text-xl font-bold text-slate-900">
              {hospital?.name || user.name}
            </h2>
            <p className="text-xs text-slate-500">
              Signed in as {user.email} · {hospital?.area}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-500">
                Open ER Beds
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={erBeds}
                onChange={(e) => setErBeds(Number(e.target.value))}
                className="mt-0.5 w-20 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-sm font-bold text-slate-900"
              />
            </div>
            <button
              type="button"
              disabled={refreshing}
              onClick={handleRefreshAvailability}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-teal-800 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh Live Availability Now
            </button>
          </div>
        </div>

        {hospital && (
          <div className="mt-4">
            {hospital.isStale ? (
              <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-950">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
                Your availability is flagged STALE (last updated {hospital.updatedMinsAgo} mins ago). Patients see a warning badge until you refresh!
              </div>
            ) : (
              <div className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900">
                <Clock className="h-3.5 w-3.5" />
                Availability status: FRESH (updated {hospital.updatedMinsAgo} min ago)
              </div>
            )}
          </div>
        )}

        {message && (
          <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
            {message}
          </p>
        )}
      </div>

      {/* Live Incoming Emergency Pre-Alerts */}
      <div className="rounded-2xl border border-red-200 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-base font-bold text-red-900">
            <Siren className="h-5 w-5 text-red-700" />
            Incoming Emergency Ambulance Pre-Alerts ({alerts.length})
          </h3>
          <span className="text-xs text-slate-500">Real-time SSE feed</span>
        </div>

        {alerts.length === 0 ? (
          <p className="mt-3 rounded-xl bg-slate-50 p-4 text-xs text-slate-500">
            No active incoming emergency ambulances for this hospital right now.
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {alerts.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 p-4"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-red-700 px-2.5 py-0.5 text-xs font-bold uppercase text-white">
                      {req.status.replace(/_/g, ' ')}
                    </span>
                    <span className="text-xs font-bold text-red-950">{req.redFlagReason}</span>
                  </div>
                  <p className="mt-1 text-xs text-red-900">
                    Pickup: <strong>{req.pickupLandmark}</strong> ·{' '}
                    {req.ambulance
                      ? `Ambulance ${req.ambulance.vehicleNumber} (${req.ambulance.hasParamedic ? 'Paramedic ALS' : 'Basic BLS'})`
                      : 'Dispatching ambulance...'}
                  </p>
                  {req.callerPhone && (
                    <p className="text-xs text-red-800">Caller: {req.callerName || 'Unknown'} ({req.callerPhone})</p>
                  )}
                </div>

                {req.hospitalAcknowledged ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-900">
                    <CheckCircle2 className="h-4 w-4" /> ER Bay Confirmed Ready
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleAcknowledge(req.id)}
                    className="cursor-pointer rounded-xl bg-red-700 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-red-800"
                  >
                    Acknowledge & Prepare ER Bay
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Appointments Roster (Decrypted notes visible to authorized hospital staff only) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <CalendarCheck className="h-5 w-5 text-teal-700" />
            Hospital Appointments Roster ({appointments.length})
          </h3>
          <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-700">
            <Lock className="h-3.5 w-3.5" /> Role-authorized decrypted patient notes
          </span>
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3 font-semibold">Slot</th>
                <th className="py-2 pr-3 font-semibold">Doctor</th>
                <th className="py-2 pr-3 font-semibold">Patient</th>
                <th className="py-2 pr-3 font-semibold">Decrypted Note</th>
                <th className="py-2 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {appointments.map((a) => (
                <tr key={a.id}>
                  <td className="py-2.5 pr-3 font-semibold text-slate-800">
                    {new Date(a.slotStart).toLocaleTimeString('en-IN', {
                      hour: 'numeric',
                      minute: '2-digit',
                      hour12: true,
                      timeZone: 'Asia/Kolkata',
                    })}
                  </td>
                  <td className="py-2.5 pr-3">
                    <div className="font-semibold text-slate-900">{a.doctorName}</div>
                    <div className="text-slate-500">{a.specialty}</div>
                  </td>
                  <td className="py-2.5 pr-3">
                    <div className="font-semibold text-slate-900">{a.patientName}</div>
                    <div className="text-slate-500">{a.patientPhone}</div>
                  </td>
                  <td className="py-2.5 pr-3 text-slate-600">{a.notes || '—'}</td>
                  <td className="py-2.5">
                    <span
                      className={`rounded-full px-2 py-0.5 font-bold uppercase ${
                        a.status === 'confirmed'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {a.status}
                    </span>
                  </td>
                </tr>
              ))}
              {appointments.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-500">
                    No appointments scheduled for this hospital yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
