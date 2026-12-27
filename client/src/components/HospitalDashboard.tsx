import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Ambulance,
  CheckCircle2,
  Lock,
  RefreshCw,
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
      setMessage('Live doctor slots and ER bed count marked FRESH right now.');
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
    <div className="space-y-8">
      {/* Editorial Title Row + Primary Refresh CTA */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wide text-[#924A31]">
            Live ER Capacity &amp; Appointments Console · {hospital?.name || user.name}
          </p>
          <h2 className="mt-1 font-editorial text-3xl font-semibold tracking-tight text-[#1C1C19]">
            Hospital Admin Dashboard
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 rounded-xl border border-[#D1C3CB] bg-white px-3 py-2">
            <label className="text-xs font-semibold text-[#4E444B]">Open ER Beds</label>
            <input
              type="number"
              min={0}
              max={100}
              value={erBeds}
              onChange={(e) => setErBeds(Number(e.target.value))}
              className="w-16 rounded-lg border border-[#D1C3CB] bg-[#F6F3EE] px-2 py-1 font-mono text-sm font-semibold tabular-nums text-[#1C1C19] focus:border-[#32102F] focus:outline-none"
            />
          </div>
          <button
            type="button"
            disabled={refreshing}
            onClick={handleRefreshAvailability}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-[#32102F] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#4A2545] disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh Live Availability Now
          </button>
        </div>
      </div>

      {hospital?.isStale && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-[#B45309]/40 bg-[#FEF3C7] px-4 py-3 text-xs font-semibold text-[#78350F]">
          <AlertTriangle className="h-4 w-4 shrink-0 text-[#B45309]" />
          Your availability is flagged STALE (last updated {hospital.updatedMinsAgo} mins ago). Patients see a warning badge until you refresh!
        </div>
      )}

      {message && (
        <div className="rounded-xl border border-[#047857]/30 bg-[#ECFDF5] px-4 py-2.5 text-xs font-semibold text-[#065F46]">
          {message}
        </div>
      )}

      {/* 4 Editorial KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#D1C3CB] bg-white p-5">
          <p className="text-xs font-semibold text-[#4E444B]">Availability Freshness</p>
          <div className="mt-3">
            {hospital?.isStale ? (
              <span className="inline-flex rounded-full bg-[#FEF3C7] px-3 py-1 font-mono text-xs font-semibold tabular-nums text-[#78350F]">
                STALE · {hospital.updatedMinsAgo}m ago
              </span>
            ) : (
              <span className="inline-flex rounded-full bg-[#ECFDF5] px-3 py-1 font-mono text-xs font-semibold tabular-nums text-[#065F46]">
                FRESH · {hospital?.updatedMinsAgo ?? 0}m ago
              </span>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-[#D1C3CB] bg-white p-5">
          <p className="text-xs font-semibold text-[#4E444B]">Open ER Beds</p>
          <p className="mt-2 font-editorial text-3xl font-semibold tabular-nums text-[#1C1C19]">
            {hospital?.emergencyBedsAvailable ?? erBeds}{' '}
            <span className="text-xl text-[#4E444B]">/ 14</span>
          </p>
        </div>

        <div className="rounded-2xl border border-[#D1C3CB] bg-white p-5">
          <p className="text-xs font-semibold text-[#4E444B]">Active Emergency Pre-Alerts</p>
          <p className="mt-2 font-editorial text-3xl font-semibold tabular-nums text-[#B91C1C]">
            {alerts.length}
          </p>
        </div>

        <div className="rounded-2xl border border-[#D1C3CB] bg-white p-5">
          <p className="text-xs font-semibold text-[#4E444B]">Today&apos;s Bookings</p>
          <p className="mt-2 font-editorial text-3xl font-semibold tabular-nums text-[#32102F]">
            {appointments.length}
          </p>
        </div>
      </div>

      {/* Incoming Emergency Pre-Alert Section */}
      <section className="space-y-3">
        <h3 className="font-editorial text-xl font-semibold text-[#1C1C19]">
          Incoming Emergency Pre-Alert
        </h3>
        {alerts.length === 0 ? (
          <div className="rounded-2xl border border-[#D1C3CB] bg-white p-5 text-xs text-[#4E444B]">
            No active incoming emergency ambulances for {hospital?.name || 'this hospital'} right now.
          </div>
        ) : (
          <div className="space-y-3">
            {alerts.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#B91C1C] bg-[#FEE2E2]/70 p-5"
              >
                <div className="flex items-start gap-3">
                  <Ambulance className="mt-0.5 h-5 w-5 shrink-0 text-[#B91C1C]" />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[#7F1D1D]">
                        {req.ambulance
                          ? `ALS Ambulance ${req.ambulance.vehicleNumber}`
                          : 'Incoming Ambulance Dispatch'}{' '}
                        · {req.status.replace(/_/g, ' ').toUpperCase()}
                      </span>
                      <span className="rounded-full bg-[#B91C1C] px-2.5 py-0.5 text-[11px] font-bold text-white">
                        {req.redFlagReason}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#7F1D1D]">
                      Pickup: <strong>{req.pickupLandmark}</strong>
                      {req.ambulance
                        ? ` · ${req.ambulance.hasParamedic ? 'Paramedic onboard' : 'Basic transport'}`
                        : ''}
                      {req.callerName ? ` · Patient: ${req.callerName}` : ''}
                    </p>
                  </div>
                </div>

                {req.hospitalAcknowledged ? (
                  <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#ECFDF5] px-4 py-2 text-xs font-bold text-[#065F46]">
                    <CheckCircle2 className="h-4 w-4" /> ER Bay Confirmed Ready
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleAcknowledge(req.id)}
                    className="min-h-[42px] cursor-pointer rounded-xl bg-[#B91C1C] px-5 py-2 text-xs font-bold text-white transition hover:bg-[#991B1B]"
                  >
                    Acknowledge &amp; Prepare ER Bay
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Today's Atomic Appointments Table */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-editorial text-xl font-semibold text-[#1C1C19]">
            Today&apos;s Atomic Appointments
          </h3>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#047857]">
            <Lock className="h-3.5 w-3.5" /> Role-authorized decrypted notes (DPDP)
          </span>
        </div>

        <div className="overflow-hidden rounded-2xl border border-[#D1C3CB] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#D1C3CB] bg-[#F6F3EE] text-[#4E444B]">
                <tr>
                  <th className="px-5 py-3.5 font-semibold">Slot</th>
                  <th className="px-5 py-3.5 font-semibold">Patient</th>
                  <th className="px-5 py-3.5 font-semibold">Doctor</th>
                  <th className="px-5 py-3.5 font-semibold">Decrypted Note (DPDP)</th>
                  <th className="px-5 py-3.5 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D1C3CB]/50">
                {appointments.map((a) => (
                  <tr key={a.id} className="hover:bg-[#FCF9F4]">
                    <td className="px-5 py-3.5 font-mono tabular-nums text-[#1C1C19]">
                      {new Date(a.slotStart).toLocaleTimeString('en-IN', {
                        hour: 'numeric',
                        minute: '2-digit',
                        hour12: true,
                        timeZone: 'Asia/Kolkata',
                      })}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="font-semibold text-[#1C1C19]">{a.patientName}</div>
                      <div className="font-mono text-[11px] text-[#4E444B]">{a.patientPhone}</div>
                    </td>
                    <td className="px-5 py-3.5 font-medium text-[#1C1C19]">
                      {a.doctorName}
                      <span className="block text-[11px] text-[#4E444B]">{a.specialty}</span>
                    </td>
                    <td className="px-5 py-3.5 text-[#4E444B]">{a.notes || '—'}</td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex rounded-full px-3 py-1 text-[11px] font-semibold ${
                          a.status === 'confirmed'
                            ? 'bg-[#ECFDF5] text-[#065F46]'
                            : a.status === 'completed'
                              ? 'bg-[#EEDEE7] text-[#32102F]'
                              : 'bg-[#F0EDE8] text-[#4E444B]'
                        }`}
                      >
                        {a.status === 'confirmed' ? 'Locked' : a.status}
                      </span>
                    </td>
                  </tr>
                ))}
                {appointments.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-5 py-8 text-center text-[#4E444B]">
                      No appointments scheduled for this hospital yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
