import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Ambulance,
  CheckCircle2,
  ClipboardList,
  Lock,
  MapPin,
  PhoneCall,
  RefreshCw,
  Search,
  Send,
  Stethoscope,
} from 'lucide-react';
import { api } from '../api';
import type {
  AmbulanceRequest,
  AmbulanceUnit,
  Appointment,
  AuthUser,
  Landmark,
  RankedHospital,
} from '../types';
import { AmbulanceTrackerMap, lastFourDigits } from './AmbulanceTrackerMap';

type AdminTab = 'ambulances' | 'doctors' | 'patients';

interface Props {
  user: AuthUser;
  token: string;
  landmarks: Landmark[];
  refreshSignal: number;
  onDataUpdated: () => void;
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
}

export function HospitalDashboard({
  user,
  token,
  landmarks,
  refreshSignal,
  onDataUpdated,
}: Props) {
  const [activeTab, setActiveTab] = useState<AdminTab>('ambulances');

  const [hospital, setHospital] = useState<RankedHospital | null>(null);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [ambulances, setAmbulances] = useState<AmbulanceUnit[]>([]);
  const [ambulanceRequests, setAmbulanceRequests] = useState<AmbulanceRequest[]>([]);
  const [pendingSosRequests, setPendingSosRequests] = useState<AmbulanceRequest[]>([]);

  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);
  const [erBeds, setErBeds] = useState<number>(6);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [freeingId, setFreeingId] = useState<string | null>(null);
  const [allocatingId, setAllocatingId] = useState<string | null>(null);
  const [acknowledgingId, setAcknowledgingId] = useState<string | null>(null);

  // Patient records search
  const [patientSearch, setPatientSearch] = useState('');

  // Dispatch Ambulance form
  const [selectedAmbulanceId, setSelectedAmbulanceId] = useState<string>('auto');
  const [pickupLandmarkId, setPickupLandmarkId] = useState<string>(landmarks[0]?.id || '');
  const [callerName, setCallerName] = useState('');
  const [callerPhone, setCallerPhone] = useState('');
  const [emergencyReason, setEmergencyReason] = useState('Emergency patient pickup');
  const [sendingAmbulance, setSendingAmbulance] = useState(false);
  const [dispatchError, setDispatchError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!user.hospitalId) return;
    try {
      const [hospRes, apptRes, ambRes, reqRes] = await Promise.all([
        api.getHospitals({ lat: 12.9352, lng: 77.6245, includeStale: true }),
        api.getAppointments({ hospitalId: user.hospitalId }, token),
        api.getAmbulances(),
        api.listAmbulanceRequests({ activeOnly: true }),
      ]);
      const mine = hospRes.hospitals.find((h) => h.id === user.hospitalId) || null;
      setHospital(mine);
      if (mine) setErBeds(mine.emergencyBedsAvailable);
      setAppointments(apptRes.appointments);
      setAmbulances(ambRes.ambulances);

      const pending = reqRes.requests.filter((r) => r.status === 'requested');
      const going = reqRes.requests.filter(
        (r) => r.ambulance && r.status !== 'arrived' && r.status !== 'cancelled',
      );
      setPendingSosRequests(pending);
      setAmbulanceRequests(going);
      setSelectedRequestId((prev) => {
        if (prev && going.some((r) => r.id === prev)) return prev;
        return going[0]?.id ?? null;
      });
    } catch {
      // handled gracefully
    }
  }, [user.hospitalId, token]);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshSignal]);

  useEffect(() => {
    if (!pickupLandmarkId && landmarks.length > 0) {
      setPickupLandmarkId(landmarks[0].id);
    }
  }, [landmarks, pickupLandmarkId]);

  const freeAmbulances = ambulances.filter((a) => a.status === 'available');
  const hospitalDoctors = hospital?.doctors || [];
  const selectedRequest =
    ambulanceRequests.find((r) => r.id === selectedRequestId) || ambulanceRequests[0] || null;

  const handleRefreshAvailability = async () => {
    setRefreshing(true);
    setNotice(null);
    try {
      await api.refreshHospitalAvailability(token, erBeds);
      setNotice('Hospital ER beds and doctor availability refreshed.');
      await loadData();
      onDataUpdated();
    } finally {
      setRefreshing(false);
    }
  };

  const handleDispatchAmbulance = async (e: React.FormEvent) => {
    e.preventDefault();
    setDispatchError(null);
    setNotice(null);

    const chosenUnit =
      selectedAmbulanceId === 'auto'
        ? freeAmbulances[0]
        : freeAmbulances.find((a) => a.id === selectedAmbulanceId);

    if (!chosenUnit) {
      setDispatchError('No free ambulances available right now.');
      return;
    }

    const lm = landmarks.find((l) => l.id === pickupLandmarkId) || landmarks[0];
    setSendingAmbulance(true);
    try {
      const created = await api.createAmbulanceRequest({
        pickupLat: lm?.lat ?? 12.9352,
        pickupLng: lm?.lng ?? 77.6245,
        pickupLandmark: lm?.name || 'Koramangala, Bengaluru',
        callerName: callerName.trim() || undefined,
        callerPhone: callerPhone.trim() || undefined,
        redFlagReason: emergencyReason.trim() || 'Emergency Dispatch',
        destinationHospitalId: user.hospitalId || undefined,
      });

      await api.acceptAmbulanceRequest(created.request.id, token, chosenUnit.id);
      await api.updateAmbulanceStatus(created.request.id, 'on_the_way', token);

      setSelectedRequestId(created.request.id);
      setNotice(
        `Ambulance #${lastFourDigits(chosenUnit.vehicleNumber)} dispatched to ${lm?.name || 'patient location'}.`,
      );
      setCallerName('');
      setCallerPhone('');
      setSelectedAmbulanceId('auto');
      await loadData();
      onDataUpdated();
    } catch (err) {
      setDispatchError(err instanceof Error ? err.message : 'Failed to dispatch ambulance.');
    } finally {
      setSendingAmbulance(false);
    }
  };

  const handleAllocateSos = async (req: AmbulanceRequest) => {
    const unit = freeAmbulances[0];
    if (!unit) {
      setDispatchError('No free ambulances available. Click "Make Ambulance Free" on a finished trip first.');
      return;
    }
    setAllocatingId(req.id);
    setDispatchError(null);
    setNotice(null);
    try {
      await api.acceptAmbulanceRequest(req.id, token, unit.id);
      await api.updateAmbulanceStatus(req.id, 'on_the_way', token);
      setSelectedRequestId(req.id);
      setNotice(
        `Allocated Ambulance #${lastFourDigits(unit.vehicleNumber)} to ${req.callerName || 'SOS Patient'}. Live road tracking started.`,
      );
      await loadData();
      onDataUpdated();
    } catch (err) {
      setDispatchError(err instanceof Error ? err.message : 'Failed to allocate ambulance.');
    } finally {
      setAllocatingId(null);
    }
  };

  const handleAcknowledgeEr = async (req: AmbulanceRequest) => {
    setAcknowledgingId(req.id);
    setDispatchError(null);
    setNotice(null);
    try {
      await api.acknowledgeHospitalAlert(req.id, token);
      setNotice(
        `ER Alert acknowledged for ${req.callerName || 'Emergency Patient'} — destination locked to ${hospital?.name || 'your hospital'}.`,
      );
      await loadData();
      onDataUpdated();
    } catch (err) {
      setDispatchError(err instanceof Error ? err.message : 'Failed to acknowledge ER alert.');
    } finally {
      setAcknowledgingId(null);
    }
  };

  const handleMakeAmbulanceFree = async (req: AmbulanceRequest) => {
    setFreeingId(req.id);
    setNotice(null);
    try {
      await api.freeAmbulanceRequest(req.id, token);
      const num = req.ambulance ? `#${lastFourDigits(req.ambulance.vehicleNumber)}` : 'Ambulance';
      setNotice(`${num} is now FREE and ready for the next dispatch.`);
      await loadData();
      onDataUpdated();
    } finally {
      setFreeingId(null);
    }
  };

  const handleCompleteAppointment = async (id: string) => {
    await api.completeAppointment(id, token);
    await loadData();
    onDataUpdated();
  };

  const filteredAppointments = appointments.filter((a) => {
    if (!patientSearch.trim()) return true;
    const q = patientSearch.toLowerCase();
    return (
      a.patientName.toLowerCase().includes(q) ||
      a.patientPhone.toLowerCase().includes(q) ||
      a.doctorName.toLowerCase().includes(q) ||
      a.specialty.toLowerCase().includes(q) ||
      (a.notes || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Header + ER Beds */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wide text-[#924A31]">
            Hospital Administration · {hospital?.name || user.name}
          </p>
          <h1 className="mt-1 font-editorial text-3xl font-semibold tracking-tight text-[#1C1C19]">
            Hospital Admin Console
          </h1>
          <p className="mt-1 text-sm text-[#4E444B]">
            Track going ambulances, dispatch free units, and manage doctors &amp; patient records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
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
            className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl bg-[#32102F] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#4A2545] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Update Availability
          </button>
        </div>
      </div>

      {hospital?.isStale && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-[#B45309]/40 bg-[#FEF3C7] px-4 py-3 text-xs font-semibold text-[#78350F]">
          <AlertTriangle className="h-4 w-4 shrink-0 text-[#B45309]" />
          Availability was last updated {hospital.updatedMinsAgo} mins ago. Click &ldquo;Update Availability&rdquo; to refresh.
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-[#047857]/30 bg-[#ECFDF5] px-4 py-2.5 text-xs font-semibold text-[#065F46]">
          {notice}
        </div>
      )}

      {/* 4 Summary KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#D1C3CB] bg-white p-5">
          <p className="text-xs font-semibold text-[#4E444B]">Free Ambulances</p>
          <p className="mt-2 font-editorial text-3xl font-semibold tabular-nums text-[#047857]">
            {freeAmbulances.length}{' '}
            <span className="text-lg font-normal text-[#4E444B]">/ {ambulances.length} free</span>
          </p>
        </div>

        <div className="rounded-2xl border border-[#D1C3CB] bg-white p-5">
          <p className="text-xs font-semibold text-[#4E444B]">Ambulances Going Now</p>
          <p className="mt-2 font-editorial text-3xl font-semibold tabular-nums text-[#B91C1C]">
            {ambulanceRequests.length}
          </p>
        </div>

        <div className="rounded-2xl border border-[#D1C3CB] bg-white p-5">
          <p className="text-xs font-semibold text-[#4E444B]">Doctors on Roster</p>
          <p className="mt-2 font-editorial text-3xl font-semibold tabular-nums text-[#32102F]">
            {hospitalDoctors.length}
          </p>
        </div>

        <div className="rounded-2xl border border-[#D1C3CB] bg-white p-5">
          <p className="text-xs font-semibold text-[#4E444B]">Patient Records</p>
          <p className="mt-2 font-editorial text-3xl font-semibold tabular-nums text-[#1C1C19]">
            {appointments.length}
          </p>
        </div>
      </div>

      {/* 3 Clean Section Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#D1C3CB] pb-3">
        {(
          [
            {
              id: 'ambulances',
              label: `Ambulances (${ambulanceRequests.length} Going · ${freeAmbulances.length} Free)`,
              icon: Ambulance,
            },
            {
              id: 'doctors',
              label: `Doctors Directory (${hospitalDoctors.length})`,
              icon: Stethoscope,
            },
            {
              id: 'patients',
              label: `Patient Records (${appointments.length})`,
              icon: ClipboardList,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition ${
                active
                  ? 'bg-[#32102F] text-white'
                  : 'border border-[#D1C3CB] bg-white text-[#4E444B] hover:bg-[#F0EDE8] hover:text-[#1C1C19]'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: AMBULANCES GOING NOW + SINGLE AMBULANCE LIVE TRACKER + DISPATCH */}
      {activeTab === 'ambulances' && (
        <div className="space-y-6">
          {/* Incoming Patient SOS Requests -> Allocate Button */}
          {pendingSosRequests.length > 0 && (
            <div className="rounded-2xl border-2 border-[#B91C1C] bg-[#FEE2E2]/70 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-[#B91C1C]">
                    Incoming Patient SOS Alert
                  </p>
                  <h2 className="font-editorial text-xl font-semibold text-[#7F1D1D]">
                    Ambulance Requested ({pendingSosRequests.length})
                  </h2>
                </div>
                <span className="rounded-full bg-white px-3 py-1 font-mono text-xs font-bold text-[#065F46]">
                  {freeAmbulances.length} Free Available
                </span>
              </div>

              <div className="space-y-3">
                {pendingSosRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#B91C1C]/30 bg-white p-4"
                  >
                    <div>
                      <p className="text-sm font-bold text-[#1C1C19]">
                        {req.callerName || 'Emergency Patient'}{' '}
                        {req.callerPhone ? (
                          <span className="font-mono text-xs font-normal text-[#4E444B]">
                            ({req.callerPhone})
                          </span>
                        ) : null}
                      </p>
                      <p className="mt-0.5 text-xs font-semibold text-[#B91C1C]">
                        {req.redFlagReason}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-[#4E444B]">
                        <MapPin className="h-3.5 w-3.5 text-[#924A31]" />
                        {req.pickupLandmark} · GPS: {req.pickupLat.toFixed(4)}, {req.pickupLng.toFixed(4)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {!req.hospitalAcknowledged ? (
                        <button
                          type="button"
                          disabled={acknowledgingId === req.id}
                          onClick={() => void handleAcknowledgeEr(req)}
                          className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#047857] px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#065F46] disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          {acknowledgingId === req.id ? 'Acknowledging...' : 'Acknowledge ER Alert'}
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-3 py-1.5 text-xs font-bold text-[#065F46]">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          ER Acknowledged ({req.destinationHospital?.name})
                        </span>
                      )}

                      <button
                        type="button"
                        disabled={allocatingId === req.id || freeAmbulances.length === 0}
                        onClick={() => void handleAllocateSos(req)}
                        className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl bg-[#B91C1C] px-5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#991B1B] disabled:opacity-50"
                      >
                        <Ambulance className="h-4 w-4" />
                        {allocatingId === req.id
                          ? 'Allocating...'
                          : freeAmbulances.length > 0
                            ? `Allocate (#${lastFourDigits(freeAmbulances[0].vehicleNumber)})`
                            : 'No Free Ambulance'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Left: List of Ambulances Going Now */}
            <div className="rounded-2xl border border-[#D1C3CB] bg-white p-5 lg:col-span-5">
              <div className="flex items-center justify-between border-b border-[#D1C3CB]/60 pb-3">
                <div>
                  <p className="text-xs font-semibold text-[#B91C1C]">Active Fleet</p>
                  <h2 className="font-editorial text-xl font-semibold text-[#1C1C19]">
                    Ambulances Going Now
                  </h2>
                </div>
                <span className="rounded-full bg-[#FEE2E2] px-2.5 py-1 font-mono text-xs font-bold text-[#7F1D1D]">
                  {ambulanceRequests.length} Active
                </span>
              </div>

              {ambulanceRequests.length === 0 ? (
                <div className="mt-4 rounded-xl bg-[#F6F3EE] p-6 text-center text-xs text-[#4E444B]">
                  No ambulances are currently out on a trip. All {freeAmbulances.length} ambulances are free.
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  {ambulanceRequests.map((req) => {
                    const last4 = req.ambulance ? lastFourDigits(req.ambulance.vehicleNumber) : '----';
                    const isSelected = selectedRequest?.id === req.id;
                    const returning = req.status === 'picked_up';
                    return (
                      <div
                        key={req.id}
                        onClick={() => setSelectedRequestId(req.id)}
                        className={`cursor-pointer rounded-xl border p-4 transition ${
                          isSelected
                            ? 'border-[#32102F] bg-[#FCF9F4] ring-2 ring-[#32102F]/15'
                            : 'border-[#D1C3CB] bg-white hover:bg-[#F6F3EE]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 font-mono text-base font-bold text-[#1C1C19]">
                            <span
                              className={`flex h-8 w-8 items-center justify-center rounded-lg text-xs text-white ${
                                returning ? 'bg-[#047857]' : 'bg-[#B91C1C]'
                              }`}
                            >
                              🚑
                            </span>
                            Ambulance #{last4}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              returning
                                ? 'bg-[#ECFDF5] text-[#065F46]'
                                : 'bg-[#FEE2E2] text-[#7F1D1D]'
                            }`}
                          >
                            {returning ? 'Returning to Hospital' : 'Going to House'}
                          </span>
                        </div>

                        <p className="mt-2 text-xs font-semibold text-[#1C1C19]">
                          {req.callerName || 'Emergency Patient'} · {req.redFlagReason}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1 text-[11px] text-[#4E444B]">
                          <MapPin className="h-3 w-3 shrink-0 text-[#924A31]" />
                          {req.pickupLandmark}
                        </p>

                        <div className="mt-3 flex items-center justify-between border-t border-[#D1C3CB]/50 pt-2.5">
                          <span className="font-mono text-[11px] text-[#4E444B]">
                            {req.ambulance
                              ? `GPS: ${req.ambulance.lat.toFixed(4)}, ${req.ambulance.lng.toFixed(4)}`
                              : ''}
                          </span>
                          <button
                            type="button"
                            disabled={freeingId === req.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleMakeAmbulanceFree(req);
                            }}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#047857] px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-[#065F46] disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {freeingId === req.id ? 'Freeing...' : 'Make Ambulance Free'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right: Selected Ambulance Exact Live Tracking Map */}
            <div className="rounded-2xl border border-[#D1C3CB] bg-white p-5 lg:col-span-7">
              {selectedRequest && selectedRequest.ambulance ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-[#924A31]">
                        Live Tracking · Ambulance #{lastFourDigits(selectedRequest.ambulance.vehicleNumber)}
                      </p>
                      <h2 className="font-editorial text-xl font-semibold text-[#1C1C19]">
                        {selectedRequest.status === 'picked_up'
                          ? `Returning to ${selectedRequest.destinationHospital?.name || 'Hospital'}`
                          : `Heading to ${selectedRequest.callerName || 'Patient'}'s House`}
                      </h2>
                    </div>

                    <div className="flex items-center gap-2">
                      <a
                        href={`tel:${selectedRequest.ambulance.phone}`}
                        className="inline-flex items-center gap-1 rounded-xl border border-[#D1C3CB] bg-[#FCF9F4] px-3 py-1.5 text-xs font-semibold text-[#1C1C19] hover:bg-[#F0EDE8]"
                      >
                        <PhoneCall className="h-3.5 w-3.5 text-[#32102F]" />
                        {selectedRequest.ambulance.driverName}
                      </a>
                      <button
                        type="button"
                        disabled={freeingId === selectedRequest.id}
                        onClick={() => void handleMakeAmbulanceFree(selectedRequest)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#047857] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#065F46] disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Make Ambulance Free
                      </button>
                    </div>
                  </div>

                  {/* Current Location & House Coordinates Strip */}
                  <div className="grid gap-3 rounded-xl border border-[#D1C3CB]/70 bg-[#FCF9F4] p-3 text-xs sm:grid-cols-2">
                    <div>
                      <p className="text-[11px] font-semibold text-[#4E444B]">
                        Ambulance #{lastFourDigits(selectedRequest.ambulance.vehicleNumber)} Current GPS
                      </p>
                      <p className="mt-0.5 font-mono font-semibold text-[#1C1C19]">
                        {selectedRequest.ambulance.lat.toFixed(5)}, {selectedRequest.ambulance.lng.toFixed(5)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold text-[#4E444B]">
                        Exact House Location ({selectedRequest.callerName || 'Patient'})
                      </p>
                      <p className="mt-0.5 font-medium text-[#1C1C19]">
                        {selectedRequest.pickupLandmark}
                      </p>
                    </div>
                  </div>

                  <AmbulanceTrackerMap
                    centerLat={selectedRequest.ambulance.lat}
                    centerLng={selectedRequest.ambulance.lng}
                    trackedRequest={selectedRequest}
                    heightClass="h-80"
                  />
                </div>
              ) : (
                <div className="flex h-full min-h-[340px] flex-col items-center justify-center rounded-xl bg-[#F6F3EE] p-8 text-center">
                  <Ambulance className="h-10 w-10 text-[#924A31]" />
                  <p className="mt-3 font-editorial text-lg font-semibold text-[#1C1C19]">
                    Select a Going Ambulance to Track
                  </p>
                  <p className="mt-1 max-w-sm text-xs text-[#4E444B]">
                    Dispatch an ambulance below or select one from the list to view its live route to the patient&apos;s house and back to the hospital.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Dedicated Free Ambulances Section (Each Free Ambulance Displayed Individually) */}
          <div className="rounded-2xl border border-[#D1C3CB] bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D1C3CB]/60 pb-3">
              <div>
                <p className="text-xs font-semibold text-[#047857]">Ready for Allocation</p>
                <h2 className="font-editorial text-xl font-semibold text-[#1C1C19]">
                  Free Ambulances Now ({freeAmbulances.length})
                </h2>
              </div>
              <span className="text-xs text-[#4E444B]">
                Ambulances returning to the hospital automatically appear here once they arrive.
              </span>
            </div>

            {freeAmbulances.length === 0 ? (
              <div className="mt-4 rounded-xl bg-[#FEF3C7] p-4 text-xs font-semibold text-[#78350F]">
                All ambulances are currently on active trips. They will automatically appear here as soon as they reach the hospital (or click &ldquo;Make Ambulance Free&rdquo;).
              </div>
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {freeAmbulances.map((amb) => {
                  const last4 = lastFourDigits(amb.vehicleNumber);
                  const isPicked = selectedAmbulanceId === amb.id;
                  return (
                    <button
                      key={amb.id}
                      type="button"
                      onClick={() => setSelectedAmbulanceId(amb.id)}
                      className={`flex cursor-pointer flex-col justify-between rounded-xl border p-4 text-left transition ${
                        isPicked
                          ? 'border-[#047857] bg-[#ECFDF5]/60 ring-2 ring-[#047857]/20'
                          : 'border-[#D1C3CB] bg-[#FCF9F4] hover:border-[#047857]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-mono text-base font-bold text-[#1C1C19]">
                          <span>🚑</span>#{last4}
                        </span>
                        <span className="rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-bold text-[#065F46]">
                          FREE
                        </span>
                      </div>
                      <div className="mt-2.5 space-y-0.5 text-xs">
                        <p className="font-semibold text-[#1C1C19]">{amb.driverName}</p>
                        <p className="text-[11px] text-[#4E444B]">{amb.ambulanceType}</p>
                        <p className="font-mono text-[11px] text-[#4E444B]">{amb.phone}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Clean Dispatch Ambulance Card */}
          <div className="rounded-2xl border border-[#D1C3CB] bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D1C3CB]/60 pb-3">
              <div>
                <p className="text-xs font-semibold text-[#B91C1C]">New Emergency Dispatch</p>
                <h2 className="font-editorial text-xl font-semibold text-[#1C1C19]">
                  Dispatch Ambulance
                </h2>
              </div>
              <span className="rounded-full bg-[#ECFDF5] px-3 py-1 font-mono text-xs font-bold text-[#065F46]">
                {freeAmbulances.length} Free Available
              </span>
            </div>

            <form
              onSubmit={handleDispatchAmbulance}
              className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
            >
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#1C1C19]">
                  Free Ambulance
                </label>
                <select
                  value={selectedAmbulanceId}
                  onChange={(e) => setSelectedAmbulanceId(e.target.value)}
                  className="w-full rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] px-3 py-2 text-xs font-medium text-[#1C1C19] focus:border-[#32102F] focus:bg-white focus:outline-none"
                >
                  <option value="auto">Auto ({freeAmbulances.length} free)</option>
                  {freeAmbulances.map((a) => (
                    <option key={a.id} value={a.id}>
                      Ambulance #{lastFourDigits(a.vehicleNumber)} ({a.driverName})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#1C1C19]">
                  Patient House / Location
                </label>
                <select
                  value={pickupLandmarkId}
                  onChange={(e) => setPickupLandmarkId(e.target.value)}
                  className="w-full rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] px-3 py-2 text-xs font-medium text-[#1C1C19] focus:border-[#32102F] focus:bg-white focus:outline-none"
                >
                  {landmarks.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#1C1C19]">
                  Patient Name
                </label>
                <input
                  type="text"
                  value={callerName}
                  onChange={(e) => setCallerName(e.target.value)}
                  placeholder="e.g., Kiran Rao"
                  className="w-full rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] px-3 py-2 text-xs focus:border-[#32102F] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#1C1C19]">
                  Emergency Reason
                </label>
                <input
                  type="text"
                  required
                  value={emergencyReason}
                  onChange={(e) => setEmergencyReason(e.target.value)}
                  placeholder="Chest pain, accident..."
                  className="w-full rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] px-3 py-2 text-xs focus:border-[#32102F] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={sendingAmbulance || freeAmbulances.length === 0}
                  className="flex min-h-[38px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#B91C1C] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#991B1B] disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  {sendingAmbulance ? 'Dispatching...' : 'Dispatch Ambulance'}
                </button>
              </div>
            </form>

            {dispatchError && (
              <p className="mt-3 rounded-xl bg-[#FEE2E2] px-3 py-2 text-xs font-semibold text-[#7F1D1D]">
                {dispatchError}
              </p>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: DOCTORS DIRECTORY */}
      {activeTab === 'doctors' && (
        <div className="overflow-hidden rounded-2xl border border-[#D1C3CB] bg-white">
          <div className="border-b border-[#D1C3CB] px-6 py-4">
            <h2 className="font-editorial text-xl font-semibold text-[#1C1C19]">
              Doctors at {hospital?.name || 'Hospital'}
            </h2>
            <p className="mt-0.5 text-xs text-[#4E444B]">
              Specializations, consultation fees, booked patient counts, and live slot availability.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#D1C3CB] bg-[#F6F3EE] text-[#4E444B]">
                <tr>
                  <th className="px-5 py-3.5 font-semibold">Doctor</th>
                  <th className="px-5 py-3.5 font-semibold">Specialization</th>
                  <th className="px-5 py-3.5 font-semibold">Fee</th>
                  <th className="px-5 py-3.5 font-semibold">Booked Patients</th>
                  <th className="px-5 py-3.5 font-semibold">Open Slots</th>
                  <th className="px-5 py-3.5 font-semibold">Next Slot</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D1C3CB]/50">
                {hospitalDoctors.map((doc) => {
                  const bookedCount = appointments.filter(
                    (a) => a.doctorId === doc.id && a.status !== 'cancelled',
                  ).length;
                  return (
                    <tr key={doc.id} className="hover:bg-[#FCF9F4]">
                      <td className="px-5 py-3.5">
                        <div className="font-semibold text-[#1C1C19]">{doc.name}</div>
                        <div className="text-[11px] text-[#4E444B]">{doc.qualification}</div>
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="rounded-full bg-[#EEDEE7] px-2.5 py-0.5 font-semibold text-[#32102F]">
                          {doc.specialty}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 font-mono font-semibold text-[#1C1C19]">
                        ₹{doc.consultationFeeInr}
                      </td>
                      <td className="px-5 py-3.5 font-mono font-semibold text-[#32102F]">
                        {bookedCount}
                      </td>
                      <td className="px-5 py-3.5 font-mono font-semibold text-[#047857]">
                        {doc.availableSlotCount}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-[#4E444B]">
                        {doc.nextSlot ? doc.nextSlot.label : 'Full'}
                      </td>
                    </tr>
                  );
                })}
                {hospitalDoctors.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-5 py-8 text-center text-[#4E444B]">
                      No doctors found for this hospital.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: PATIENT RECORDS */}
      {activeTab === 'patients' && (
        <div className="overflow-hidden rounded-2xl border border-[#D1C3CB] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D1C3CB] px-6 py-4">
            <div>
              <h2 className="font-editorial text-xl font-semibold text-[#1C1C19]">
                Patient Appointment Records
              </h2>
              <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-[#047857]">
                <Lock className="h-3.5 w-3.5" /> Authorized DPDP decrypted clinical notes
              </p>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#4E444B]" />
              <input
                type="text"
                value={patientSearch}
                onChange={(e) => setPatientSearch(e.target.value)}
                placeholder="Search patient, doctor, symptoms..."
                className="w-full rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] py-2 pl-9 pr-3 text-xs focus:border-[#32102F] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#D1C3CB] bg-[#F6F3EE] text-[#4E444B]">
                <tr>
                  <th className="px-5 py-3.5 font-semibold">Time Slot</th>
                  <th className="px-5 py-3.5 font-semibold">Patient</th>
                  <th className="px-5 py-3.5 font-semibold">Doctor &amp; Specialty</th>
                  <th className="px-5 py-3.5 font-semibold">Symptoms / Record Note</th>
                  <th className="px-5 py-3.5 font-semibold">Status</th>
                  <th className="px-5 py-3.5 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D1C3CB]/50">
                {filteredAppointments.map((a) => (
                  <tr key={a.id} className="hover:bg-[#FCF9F4]">
                    <td className="px-5 py-3.5 font-mono tabular-nums text-[#1C1C19]">
                      {formatTime(a.slotStart)}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="font-semibold text-[#1C1C19]">{a.patientName}</div>
                      <div className="font-mono text-[11px] text-[#4E444B]">{a.patientPhone}</div>
                    </td>
                    <td className="px-5 py-3.5 font-medium text-[#1C1C19]">
                      {a.doctorName}
                      <span className="block text-[11px] text-[#4E444B]">{a.specialty}</span>
                    </td>
                    <td className="max-w-xs px-5 py-3.5 text-[#4E444B]">{a.notes || '—'}</td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                          a.status === 'confirmed'
                            ? 'bg-[#EEDEE7] text-[#32102F]'
                            : a.status === 'completed'
                              ? 'bg-[#ECFDF5] text-[#065F46]'
                              : 'bg-[#F0EDE8] text-[#4E444B]'
                        }`}
                      >
                        {a.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      {a.status === 'confirmed' ? (
                        <button
                          type="button"
                          onClick={() => void handleCompleteAppointment(a.id)}
                          className="cursor-pointer rounded-lg border border-[#D1C3CB] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#32102F] hover:bg-[#EEDEE7]"
                        >
                          Mark Done
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#80747B]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
                {filteredAppointments.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-5 py-8 text-center text-[#4E444B]">
                      No patient records match your search.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
