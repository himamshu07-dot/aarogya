import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Ambulance,
  Building2,
  CheckCircle2,
  Clock,
  PhoneCall,
  ShieldCheck,
  Siren,
  XCircle,
} from 'lucide-react';
import { api } from '../api';
import type { AmbulanceRequest, Landmark, UserLocation } from '../types';
import { LocationSelector } from './LocationSelector';

const QUICK_REASONS = [
  'One-tap Emergency SOS',
  'Chest pain or pressure',
  'Road accident / heavy bleeding',
  'Severe breathing difficulty',
  'Unconscious / seizure / stroke signs',
];

const STEPS: { key: AmbulanceRequest['status']; label: string }[] = [
  { key: 'requested', label: 'Requested' },
  { key: 'accepted', label: 'Accepted' },
  { key: 'on_the_way', label: 'On the Way' },
  { key: 'picked_up', label: 'Picked Up' },
  { key: 'arrived', label: 'Arrived' },
];

interface Props {
  initialReason?: string | null;
  defaultCallerName?: string;
  defaultCallerPhone?: string;
  location: UserLocation;
  landmarks: Landmark[];
  onLocationChange: (loc: UserLocation) => void;
  activeRequest: AmbulanceRequest | null;
  onRequestChange: (req: AmbulanceRequest | null) => void;
}

export function EmergencyFlow({
  initialReason,
  defaultCallerName = '',
  defaultCallerPhone = '',
  location,
  landmarks,
  onLocationChange,
  activeRequest,
  onRequestChange,
}: Props) {
  const [reason, setReason] = useState(initialReason || QUICK_REASONS[0]);
  const [callerPhone, setCallerPhone] = useState(defaultCallerPhone);
  const [callerName, setCallerName] = useState(defaultCallerName);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  useEffect(() => {
    if (initialReason) setReason(initialReason);
  }, [initialReason]);

  useEffect(() => {
    if (defaultCallerName) setCallerName(defaultCallerName);
    if (defaultCallerPhone) setCallerPhone(defaultCallerPhone);
  }, [defaultCallerName, defaultCallerPhone]);

  // Countdown for 30s auto-escalation window
  useEffect(() => {
    if (!activeRequest?.offerExpiresAt || activeRequest.status !== 'requested') {
      setSecondsLeft(null);
      return;
    }
    const update = () => {
      const diff = Math.max(
        0,
        Math.ceil((new Date(activeRequest.offerExpiresAt!).getTime() - Date.now()) / 1000),
      );
      setSecondsLeft(diff);
    };
    update();
    const t = setInterval(update, 500);
    return () => clearInterval(t);
  }, [activeRequest?.offerExpiresAt, activeRequest?.status]);

  const handleDispatch = async () => {
    setSending(true);
    setError(null);
    try {
      const res = await api.createAmbulanceRequest({
        pickupLat: location.lat,
        pickupLng: location.lng,
        pickupLandmark: location.landmark || `Pinned (${location.lat}, ${location.lng})`,
        callerName: callerName.trim() || undefined,
        callerPhone: callerPhone.trim() || undefined,
        redFlagReason: reason,
      });
      onRequestChange(res.request);
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message} — Please call 112 or 108 immediately.`
          : 'Network error — Please call 112 or 108 immediately.',
      );
    } finally {
      setSending(false);
    }
  };

  const handleCancel = async () => {
    if (!activeRequest) return;
    try {
      const res = await api.cancelAmbulanceRequest(activeRequest.id);
      onRequestChange(res.request);
    } catch {
      // ignore
    }
  };

  const currentStepIdx = activeRequest
    ? STEPS.findIndex((s) => s.key === activeRequest.status)
    : -1;

  return (
    <div className="space-y-4">
      {/* Direct Public Emergency Call Card (always accessible) */}
      <div className="rounded-2xl border-2 border-red-300 bg-red-50 p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Siren className="mt-0.5 h-6 w-6 shrink-0 text-red-700" />
            <div>
              <h2 className="text-base font-extrabold text-red-950">
                Emergency Path — Zero Login, Zero Payment, Zero Delay
              </h2>
              <p className="text-xs text-red-900">
                SmartCare AI supports India's public emergency services and never replaces them. Call 112 or 108 directly at any time.
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <a
              href="tel:112"
              className="inline-flex items-center gap-1.5 rounded-xl bg-red-700 px-4 py-2 text-sm font-bold text-white shadow-xs hover:bg-red-800"
            >
              <PhoneCall className="h-4 w-4" />
              Call 112
            </a>
            <a
              href="tel:108"
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-sm font-bold text-slate-950 shadow-xs hover:bg-amber-300"
            >
              <PhoneCall className="h-4 w-4" />
              Call 108
            </a>
          </div>
        </div>
      </div>

      {activeRequest && activeRequest.status !== 'cancelled' ? (
        /* Live Ambulance Tracker */
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold uppercase text-red-800">
                <Ambulance className="h-3.5 w-3.5" />
                Live Dispatch · {activeRequest.id}
              </span>
              <h3 className="mt-1.5 text-xl font-bold text-slate-900">
                Status:{' '}
                <span className="text-red-700">
                  {activeRequest.status.replace(/_/g, ' ').toUpperCase()}
                </span>
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                Pickup: <strong>{activeRequest.pickupLandmark}</strong> · Reason: {activeRequest.redFlagReason}
              </p>
            </div>

            <div className="flex gap-2">
              {activeRequest.status === 'arrived' ? (
                <button
                  type="button"
                  onClick={() => onRequestChange(null)}
                  className="cursor-pointer rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800"
                >
                  Start New Request
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleCancel}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Cancel Request
                </button>
              )}
            </div>
          </div>

          {/* 5-Stage Progress Stepper */}
          <div className="mt-5 grid grid-cols-5 gap-2">
            {STEPS.map((st, idx) => {
              const reached = currentStepIdx >= idx;
              return (
                <div key={st.key} className="text-center">
                  <div
                    className={`mx-auto flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${
                      reached ? 'bg-teal-700 text-white' : 'bg-slate-200 text-slate-500'
                    }`}
                  >
                    {reached ? <CheckCircle2 className="h-4 w-4" /> : idx + 1}
                  </div>
                  <p
                    className={`mt-1.5 text-[11px] font-semibold ${
                      reached ? 'text-teal-900' : 'text-slate-400'
                    }`}
                  >
                    {st.label}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Pending Acceptance & Auto-Escalation Status */}
          {activeRequest.status === 'requested' && (
            <div className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-amber-950">
                  <Clock className="h-4 w-4 animate-spin text-amber-700" />
                  {activeRequest.offeredAmbulance ? (
                    <span>
                      Awaiting acceptance from {activeRequest.offeredAmbulance.vehicleNumber} (
                      {activeRequest.offeredAmbulance.operatorName})
                    </span>
                  ) : (
                    <span>No private ambulance accepted yet — please call 112 or 108 immediately!</span>
                  )}
                </div>
                {secondsLeft !== null && (
                  <span className="rounded-full bg-amber-200 px-3 py-1 text-xs font-extrabold text-amber-950">
                    Auto-escalating in {secondsLeft}s
                  </span>
                )}
              </div>

              {activeRequest.escalationCount > 0 && (
                <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-red-800">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Escalated {activeRequest.escalationCount} time(s) after no operator response. Backup numbers 112 and 108 are ready above.
                </p>
              )}
              <p className="mt-2 text-xs text-amber-900">
                Tip for Demo: Switch to <strong>Ambulance Operator</strong> in the header to accept and advance this live dispatch!
              </p>
            </div>
          )}

          {/* Assigned Ambulance & Pre-Alerted Hospital Details */}
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Assigned Ambulance
              </p>
              {activeRequest.ambulance ? (
                <div className="mt-2 space-y-1 text-sm">
                  <p className="font-bold text-slate-900">
                    {activeRequest.ambulance.vehicleNumber} · {activeRequest.ambulance.operatorName}
                  </p>
                  <p className="text-xs text-slate-600">
                    Driver: {activeRequest.ambulance.driverName} ·{' '}
                    <a href={`tel:${activeRequest.ambulance.phone}`} className="font-semibold text-teal-700 underline">
                      {activeRequest.ambulance.phone}
                    </a>
                  </p>
                  <div className="pt-1">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        activeRequest.ambulance.hasParamedic
                          ? 'bg-emerald-100 text-emerald-900'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {activeRequest.ambulance.hasParamedic
                        ? `Trained Paramedic On Board (${activeRequest.ambulance.ambulanceType})`
                        : `Basic Transport — No Paramedic (${activeRequest.ambulance.ambulanceType})`}
                    </span>
                  </div>
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-500">
                  Waiting for driver confirmation (auto-escalates every 30s to next nearest unit).
                </p>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Destination Hospital Pre-Alert
              </p>
              {activeRequest.destinationHospital ? (
                <div className="mt-2 space-y-1 text-sm">
                  <p className="flex items-center gap-1.5 font-bold text-slate-900">
                    <Building2 className="h-4 w-4 text-teal-700" />
                    {activeRequest.destinationHospital.name}
                  </p>
                  <p className="text-xs text-slate-600">
                    {activeRequest.destinationHospital.area} · {activeRequest.destinationHospital.distanceKm} km away ·{' '}
                    {activeRequest.destinationHospital.phone}
                  </p>
                  <div className="pt-1">
                    {activeRequest.hospitalAcknowledged ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-900">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Hospital ER Acknowledged & Preparing Bay
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-bold text-sky-900">
                        <Siren className="h-3.5 w-3.5" />
                        Hospital ER Pre-Alerted Automatically
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-500">Assigning nearest ER-capable hospital...</p>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* Fast 1-Tap Dispatch Form */
        <div className="space-y-4">
          <LocationSelector
            location={location}
            landmarks={landmarks}
            onChange={onLocationChange}
            defaultMapOpen
          />

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="text-base font-bold text-slate-900">
              Confirm Emergency Details (All Fields Optional)
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              You can tap Dispatch immediately — nearest paramedic-equipped ambulance & ER hospital will be alerted at once.
            </p>

            <div className="mt-3 flex flex-wrap gap-2">
              {QUICK_REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReason(r)}
                  className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    reason === r
                      ? 'border-red-700 bg-red-700 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-red-50'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <input
                type="tel"
                value={callerPhone}
                onChange={(e) => setCallerPhone(e.target.value)}
                placeholder="Callback phone (optional, e.g. +91-98450...)"
                className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-red-600 focus:outline-none"
              />
              <input
                type="text"
                value={callerName}
                onChange={(e) => setCallerName(e.target.value)}
                placeholder="Patient / Caller name (optional)"
                className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-red-600 focus:outline-none"
              />
            </div>

            {error && (
              <div className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800">
                {error}
              </div>
            )}

            <button
              type="button"
              disabled={sending}
              onClick={handleDispatch}
              className="mt-5 flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-red-700 px-6 py-3.5 text-base font-extrabold text-white shadow-md transition hover:bg-red-800 disabled:opacity-50"
            >
              <Ambulance className="h-5 w-5" />
              {sending ? 'Dispatching Nearest Ambulance...' : 'Dispatch Nearest Ambulance & Alert Hospital Now'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
