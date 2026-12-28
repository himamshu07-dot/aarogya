import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Ambulance,
  ArrowRight,
  BellOff,
  BellRing,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  Home,
  Navigation,
  PhoneCall,
  ShieldCheck,
  Siren,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { api } from '../api';
import type { AmbulanceRequest, AmbulanceUnit, AuthUser } from '../types';
import { AmbulanceTrackerMap, lastFourDigits } from './AmbulanceTrackerMap';

interface Props {
  user: AuthUser;
  token: string;
  refreshSignal: number;
  onDataUpdated: () => void;
}

/**
 * Plays a single two-tone emergency siren pulse via Web Audio API.
 */
function playSirenPulse(ctx: AudioContext) {
  const now = ctx.currentTime;

  const playTone = (freq: number, startOffset: number, duration: number) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, now + startOffset);

    gain.gain.setValueAtTime(0.001, now + startOffset);
    gain.gain.exponentialRampToValueAtTime(0.22, now + startOffset + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.18, now + startOffset + duration - 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + startOffset);
    osc.stop(now + startOffset + duration);
  };

  // Two-tone ambulance alarm: high-low-high
  playTone(880, 0, 0.32);
  playTone(660, 0.34, 0.32);
  playTone(880, 0.68, 0.28);
}

export function AmbulanceConsole({ user, token, refreshSignal, onDataUpdated }: Props) {
  const [fleet, setFleet] = useState<AmbulanceUnit[]>([]);
  const [requests, setRequests] = useState<AmbulanceRequest[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Emergency Alarm state
  const [alarmEnabled, setAlarmEnabled] = useState(true);
  const [alarmRinging, setAlarmRinging] = useState(false);
  const [alertingRequest, setAlertingRequest] = useState<AmbulanceRequest | null>(null);
  const [alarmNotice, setAlarmNotice] = useState<string | null>(null);
  const [audioBlocked, setAudioBlocked] = useState(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const alarmIntervalRef = useRef<number | null>(null);
  const acknowledgedIdsRef = useRef<Set<string>>(new Set());
  const initialActiveCapturedRef = useRef(false);
  const originalTitleRef = useRef<string>(typeof document !== 'undefined' ? document.title : 'SmartCare AI');

  const getAudioContext = useCallback((): AudioContext | null => {
    if (typeof window === 'undefined') return null;
    if (!audioCtxRef.current) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        audioCtxRef.current = new AC();
      }
    }
    return audioCtxRef.current;
  }, []);

  const stopAlarmLoop = useCallback(() => {
    if (alarmIntervalRef.current !== null) {
      window.clearInterval(alarmIntervalRef.current);
      alarmIntervalRef.current = null;
    }
    setAlarmRinging(false);
    setAudioBlocked(false);
    if (typeof document !== 'undefined') {
      document.title = originalTitleRef.current;
    }
  }, []);

  const triggerSingleAlarmPulse = useCallback(() => {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx
        .resume()
        .then(() => {
          setAudioBlocked(false);
          playSirenPulse(ctx);
        })
        .catch(() => {
          setAudioBlocked(true);
        });
    } else {
      setAudioBlocked(false);
      playSirenPulse(ctx);
    }
  }, [getAudioContext]);

  const startAlarmLoop = useCallback(
    (req: AmbulanceRequest) => {
      setAlertingRequest(req);
      setAlarmRinging(true);

      // Browser notification (best-effort if permitted)
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        try {
          new Notification('🚨 EMERGENCY AMBULANCE CALL', {
            body: `${req.redFlagReason} — Patient Home: ${req.pickupLandmark}`,
          });
        } catch {
          // ignore
        }
      }

      if (!alarmEnabled) return;

      if (alarmIntervalRef.current !== null) {
        window.clearInterval(alarmIntervalRef.current);
      }

      triggerSingleAlarmPulse();
      alarmIntervalRef.current = window.setInterval(() => {
        triggerSingleAlarmPulse();
      }, 1200);
    },
    [alarmEnabled, triggerSingleAlarmPulse],
  );

  const silenceAlarm = useCallback(
    (reqId?: string) => {
      if (reqId) {
        acknowledgedIdsRef.current.add(reqId);
      }
      if (alertingRequest) {
        acknowledgedIdsRef.current.add(alertingRequest.id);
      }
      stopAlarmLoop();
      setAlertingRequest(null);
    },
    [alertingRequest, stopAlarmLoop],
  );

  // Unlock AudioContext on any pointer/key interaction
  useEffect(() => {
    const unlock = () => {
      const ctx = getAudioContext();
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume().then(() => setAudioBlocked(false)).catch(() => {});
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [getAudioContext]);

  // Flash tab title while alarm is ringing
  useEffect(() => {
    if (!alarmRinging) return;
    let toggle = false;
    const t = window.setInterval(() => {
      toggle = !toggle;
      document.title = toggle ? '🚨 EMERGENCY CALL! · SmartCare AI' : '🚑 PICKUP NEEDED · SmartCare AI';
    }, 800);
    return () => {
      window.clearInterval(t);
      document.title = originalTitleRef.current;
    };
  }, [alarmRinging]);

  // Stop audio on unmount
  useEffect(() => {
    return () => {
      stopAlarmLoop();
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, [stopAlarmLoop]);

  // Stop sound immediately if user mutes alarm
  useEffect(() => {
    if (!alarmEnabled && alarmIntervalRef.current !== null) {
      window.clearInterval(alarmIntervalRef.current);
      alarmIntervalRef.current = null;
    }
  }, [alarmEnabled]);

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
    void loadData();
  }, [loadData, refreshSignal]);

  const myUnit = fleet.find((a) => a.id === user.ambulanceId) || null;
  const myActiveJob = requests.find(
    (r) => r.ambulance?.id === user.ambulanceId && r.status !== 'arrived' && r.status !== 'cancelled',
  );
  // Broadcast ALL open SOS calls (status === 'requested') to ALL ambulance drivers!
  const openSosCalls = requests.filter((r) => r.status === 'requested');

  // Detect any open SOS emergency call OR newly hospital-assigned mission and trigger the alarm for ALL drivers.
  // Once ANY ONE driver accepts (or it is cancelled), immediately stop the alarm for ALL drivers!
  useEffect(() => {
    // 1. If there is ANY open SOS call that this driver hasn't silenced/acknowledged yet -> RING ALARM!
    const unackedSos = openSosCalls.find((r) => !acknowledgedIdsRef.current.has(r.id));
    if (unackedSos) {
      setAlarmNotice(null);
      if (!alarmRinging || alertingRequest?.id !== unackedSos.id) {
        startAlarmLoop(unackedSos);
      }
      return;
    }

    // 2. Check if a NEW active job was directly assigned (e.g. Hospital Admin allocated this unit)
    if (!initialActiveCapturedRef.current) {
      if (fleet.length > 0) {
        initialActiveCapturedRef.current = true;
        if (myActiveJob) {
          // Don't blast alarm on page load for pre-existing demo trips already in progress
          acknowledgedIdsRef.current.add(myActiveJob.id);
        }
      }
    } else if (myActiveJob && !acknowledgedIdsRef.current.has(myActiveJob.id)) {
      setAlarmNotice(null);
      if (!alarmRinging || alertingRequest?.id !== myActiveJob.id) {
        startAlarmLoop(myActiveJob);
      }
      return;
    }

    // 3. If the alerting request is no longer open (another driver accepted it, or it was cancelled), STOP ALARM IMMEDIATELY!
    if (alarmRinging && alertingRequest) {
      const stillOpen = openSosCalls.some((r) => r.id === alertingRequest.id);
      const isMyNewJob = Boolean(myActiveJob && myActiveJob.id === alertingRequest.id);
      if (!stillOpen && !isMyNewJob) {
        const updatedReq = requests.find((r) => r.id === alertingRequest.id);
        if (updatedReq?.ambulance && updatedReq.ambulance.id !== user.ambulanceId) {
          setAlarmNotice(
            `Emergency call accepted by Ambulance #${lastFourDigits(updatedReq.ambulance.vehicleNumber)} (${updatedReq.ambulance.driverName}) — alarm stopped.`,
          );
        } else if (updatedReq?.status === 'cancelled' || !updatedReq) {
          setAlarmNotice('Emergency call was accepted or closed — alarm stopped.');
        }
        stopAlarmLoop();
        setAlertingRequest(null);
      }
    }
  }, [
    openSosCalls,
    myActiveJob,
    requests,
    fleet.length,
    user.ambulanceId,
    alarmRinging,
    alertingRequest,
    startAlarmLoop,
    stopAlarmLoop,
  ]);

  const handleAccept = async (reqId: string) => {
    silenceAlarm(reqId);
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
    silenceAlarm(reqId);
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
    silenceAlarm(reqId);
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

  const handleCopyCoords = (req: AmbulanceRequest) => {
    const text = `${req.pickupLat.toFixed(5)}, ${req.pickupLng.toFixed(5)}`;
    void navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(req.id);
    window.setTimeout(() => setCopiedId((prev) => (prev === req.id ? null : prev)), 2000);
  };

  const buildPatientHomeDirectionsUrl = (req: AmbulanceRequest) => {
    const originLat = myUnit?.lat ?? req.ambulance?.lat ?? req.offeredAmbulance?.lat;
    const originLng = myUnit?.lng ?? req.ambulance?.lng ?? req.offeredAmbulance?.lng;
    if (originLat !== undefined && originLng !== undefined) {
      return `https://www.google.com/maps/dir/?api=1&origin=${originLat},${originLng}&destination=${req.pickupLat},${req.pickupLng}&travelmode=driving`;
    }
    return `https://www.google.com/maps/dir/?api=1&destination=${req.pickupLat},${req.pickupLng}&travelmode=driving`;
  };

  const buildHospitalDirectionsUrl = (req: AmbulanceRequest) => {
    const hosp = req.destinationHospital;
    if (!hosp) return buildPatientHomeDirectionsUrl(req);
    const originLat = req.ambulance?.lat ?? myUnit?.lat;
    const originLng = req.ambulance?.lng ?? myUnit?.lng;
    if (originLat !== undefined && originLng !== undefined) {
      return `https://www.google.com/maps/dir/?api=1&origin=${originLat},${originLng}&destination=${hosp.lat},${hosp.lng}&travelmode=driving`;
    }
    return `https://www.google.com/maps/dir/?api=1&destination=${hosp.lat},${hosp.lng}&travelmode=driving`;
  };

  const nextStepAction: Record<string, { next: string; label: string } | undefined> = {
    accepted: { next: 'on_the_way', label: 'Mark: On the Way to Patient Home' },
    on_the_way: { next: 'picked_up', label: 'Mark: Patient Picked Up from Home' },
    picked_up: { next: 'arrived', label: 'Mark: Arrived at Destination Hospital' },
  };

  return (
    <div className="space-y-5">
      {/* FLASHING EMERGENCY ALARM BANNER */}
      {alarmRinging && alertingRequest && (
        <div className="animate-pulse rounded-2xl border-2 border-[#B91C1C] bg-[#B91C1C] p-5 text-white shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/20">
                <Siren className="h-7 w-7 text-white" />
              </div>
              <div>
                <p className="text-xs font-extrabold uppercase tracking-wider text-amber-200">
                  🚨 Incoming Emergency Call · Alarm Ringing
                </p>
                <h2 className="mt-0.5 text-xl font-extrabold">
                  {alertingRequest.redFlagReason}
                </h2>
                <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-semibold text-white/95">
                  <span className="inline-flex items-center gap-1">
                    <Home className="h-4 w-4 text-amber-200" />
                    Patient Home: {alertingRequest.pickupLandmark}
                  </span>
                  <span className="font-mono text-xs text-amber-100">
                    ({alertingRequest.pickupLat.toFixed(5)}, {alertingRequest.pickupLng.toFixed(5)})
                  </span>
                </p>
                {(alertingRequest.callerName || alertingRequest.callerPhone) && (
                  <p className="mt-1 text-xs text-white/90">
                    Patient: <strong>{alertingRequest.callerName || 'Emergency Caller'}</strong>
                    {alertingRequest.callerPhone ? ` · ${alertingRequest.callerPhone}` : ''}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {audioBlocked && (
                <button
                  type="button"
                  onClick={triggerSingleAlarmPulse}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-amber-300 px-3.5 py-2.5 text-xs font-extrabold text-[#1C1C19] shadow-sm hover:bg-amber-200"
                >
                  <Volume2 className="h-4 w-4" />
                  Tap to Play Siren
                </button>
              )}
              <button
                type="button"
                onClick={() => silenceAlarm(alertingRequest.id)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-xs font-extrabold text-[#B91C1C] shadow-sm hover:bg-red-50"
              >
                <BellOff className="h-4 w-4" />
                Silence Alarm
              </button>
              {alertingRequest.status === 'requested' && !myActiveJob && (
                <button
                  type="button"
                  disabled={busyId === alertingRequest.id}
                  onClick={() => handleAccept(alertingRequest.id)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#047857] px-4 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-[#065F46] disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Accept &amp; Stop Alarm for All
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Unit Header & Alarm Controls */}
      <div className="rounded-2xl border border-[#D1C3CB] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF3C7] px-3 py-0.5 text-xs font-semibold text-[#78350F]">
              <Ambulance className="h-3.5 w-3.5" />
              Ambulance Driver Console · Live Dispatch &amp; Alarm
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

          <div className="flex flex-wrap items-center gap-2">
            {/* Alarm Mute / Armed Toggle */}
            <button
              type="button"
              onClick={() => setAlarmEnabled((v) => !v)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                alarmEnabled
                  ? 'border-[#047857]/40 bg-[#ECFDF5] text-[#065F46]'
                  : 'border-[#D1C3CB] bg-[#F6F3EE] text-[#4E444B]'
              }`}
            >
              {alarmEnabled ? (
                <>
                  <BellRing className="h-3.5 w-3.5" />
                  Alarm Sound: ON
                </>
              ) : (
                <>
                  <VolumeX className="h-3.5 w-3.5" />
                  Alarm Muted
                </>
              )}
            </button>

            {/* Test Alarm Button */}
            <button
              type="button"
              onClick={() => triggerSingleAlarmPulse()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#D1C3CB] bg-white px-3 py-1.5 text-xs font-semibold text-[#32102F] transition hover:bg-[#EEDEE7]"
            >
              <Volume2 className="h-3.5 w-3.5" />
              Test Alarm
            </button>

            {myUnit && (
              <span
                className={`rounded-full px-3.5 py-1.5 font-mono text-xs font-bold uppercase ${
                  myUnit.status === 'available'
                    ? 'bg-[#ECFDF5] text-[#065F46]'
                    : 'bg-[#FEE2E2] text-[#7F1D1D]'
                }`}
              >
                Unit: {myUnit.status}
              </span>
            )}
          </div>
        </div>

        {alarmNotice && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-[#047857]/30 bg-[#ECFDF5] px-3.5 py-2.5 text-xs font-semibold text-[#065F46]">
            <span>✓ {alarmNotice}</span>
            <button
              type="button"
              onClick={() => setAlarmNotice(null)}
              className="cursor-pointer text-[11px] font-bold underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {error && (
          <div className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800">
            {error}
          </div>
        )}
      </div>

      {/* Incoming Emergency Calls Broadcast to ALL Ambulance Drivers */}
      <div className="rounded-2xl border border-[#D1C3CB] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 font-editorial text-lg font-semibold text-[#1C1C19]">
            <Siren className="h-5 w-5 text-[#B91C1C]" />
            Incoming Emergency Calls ({openSosCalls.length})
          </h3>
          <span className="rounded-full bg-[#F6F3EE] px-2.5 py-0.5 text-[11px] font-semibold text-[#4E444B]">
            Broadcast to all drivers · Stops for everyone once 1 driver accepts
          </span>
        </div>

        {openSosCalls.length === 0 ? (
          <p className="mt-3 rounded-xl bg-[#FCF9F4] p-4 text-xs text-[#4E444B]">
            Standing by for emergency calls for <strong>{myUnit?.vehicleNumber || 'your unit'}</strong>. As soon as a patient confirms SOS, all drivers receive the emergency alarm and the patient&apos;s home GPS location here automatically.
          </p>
        ) : (
          <div className="mt-3 space-y-4">
            {openSosCalls.map((req) => {
              const secs = req.offerExpiresAt
                ? Math.max(0, Math.ceil((new Date(req.offerExpiresAt).getTime() - nowMs) / 1000))
                : null;
              const isOfferedToMe = req.offeredAmbulance?.id === user.ambulanceId;
              return (
                <div
                  key={req.id}
                  className="space-y-4 rounded-2xl border-2 border-[#B91C1C] bg-[#FEE2E2]/40 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-base font-extrabold text-[#7F1D1D]">
                      🚨 EMERGENCY CALL: {req.redFlagReason}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {isOfferedToMe && (
                        <span className="rounded-full bg-[#32102F] px-2.5 py-1 text-[11px] font-bold text-white">
                          Nearest Unit Match
                        </span>
                      )}
                      {secs !== null && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#B91C1C] px-3 py-1 text-xs font-extrabold text-white">
                          <Clock className="h-3.5 w-3.5" />
                          Escalates in {secs}s
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Patient's Home Location + Caller Info */}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-[#B91C1C]/30 bg-white p-3.5">
                      <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#B91C1C]">
                        <Home className="h-4 w-4" />
                        Patient&apos;s Home Location
                      </p>
                      <p className="mt-1.5 text-sm font-bold text-[#1C1C19]">{req.pickupLandmark}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#4E444B]">
                        <span className="font-mono">
                          GPS: {req.pickupLat.toFixed(5)}, {req.pickupLng.toFixed(5)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyCoords(req)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#D1C3CB] px-1.5 py-0.5 text-[10px] font-semibold text-[#32102F] hover:bg-[#EEDEE7]"
                        >
                          <Copy className="h-3 w-3" />
                          {copiedId === req.id ? 'Copied!' : 'Copy'}
                        </button>
                      </div>
                      {req.offeredAmbulance && isOfferedToMe && (
                        <p className="mt-1.5 text-xs font-semibold text-[#065F46]">
                          Distance from your ambulance: {req.offeredAmbulance.distanceKm.toFixed(1)} km
                        </p>
                      )}
                    </div>

                    <div className="rounded-xl border border-[#D1C3CB] bg-white p-3.5">
                      <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#4E444B]">
                        <Building2 className="h-4 w-4 text-[#32102F]" />
                        Patient Contact &amp; Hospital
                      </p>
                      <p className="mt-1.5 text-sm font-bold text-[#1C1C19]">
                        {req.callerName || 'Emergency Patient'}
                      </p>
                      {req.callerPhone ? (
                        <a
                          href={`tel:${req.callerPhone}`}
                          className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-[#32102F] underline"
                        >
                          <PhoneCall className="h-3.5 w-3.5" />
                          {req.callerPhone}
                        </a>
                      ) : (
                        <p className="mt-0.5 text-xs text-[#4E444B]">No callback phone provided</p>
                      )}
                      <p className="mt-1.5 text-xs text-[#4E444B]">
                        Destination ER: <strong>{req.destinationHospital?.name || 'Nearest ER'}</strong>
                      </p>
                    </div>
                  </div>

                  {/* Live Map Preview to Patient's Home */}
                  <AmbulanceTrackerMap
                    centerLat={req.pickupLat}
                    centerLng={req.pickupLng}
                    trackedRequest={req}
                    heightClass="h-72"
                  />

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === req.id || Boolean(myActiveJob)}
                      onClick={() => handleAccept(req.id)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#047857] px-5 py-2.5 text-xs font-extrabold text-white shadow-xs hover:bg-[#065F46] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {myActiveJob ? 'Busy on Active Mission' : 'Accept Dispatch (Stops Alarm for All)'}
                    </button>
                    <a
                      href={buildPatientHomeDirectionsUrl(req)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#32102F] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#4A2545]"
                    >
                      <Navigation className="h-4 w-4" />
                      Navigate to Patient&apos;s Home
                    </a>
                    {isOfferedToMe && (
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => handleDecline(req.id)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-red-300 bg-white px-4 py-2.5 text-xs font-bold text-red-800 hover:bg-red-100 disabled:opacity-50"
                      >
                        <XCircle className="h-4 w-4" />
                        Decline
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Active Assigned Mission with Patient Home Location + Live Map */}
      {myActiveJob && (
        <div className="space-y-4 rounded-2xl border-2 border-[#047857] bg-white p-5 shadow-md">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#047857] px-3 py-1 text-xs font-bold uppercase text-white">
              Active Emergency Mission · {myActiveJob.status.replace(/_/g, ' ')}
            </span>
            <span className="font-mono text-xs font-semibold text-[#4E444B]">{myActiveJob.id}</span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-[#2563EB]/30 bg-[#EFF6FF]/60 p-4">
              <p className="flex items-center gap-1.5 text-xs font-bold uppercase text-[#1D4ED8]">
                <Home className="h-4 w-4" /> Patient&apos;s Home Location (Pickup)
              </p>
              <p className="mt-1.5 text-base font-bold text-[#1C1C19]">{myActiveJob.pickupLandmark}</p>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#4E444B]">
                <span className="font-mono">
                  GPS: {myActiveJob.pickupLat.toFixed(5)}, {myActiveJob.pickupLng.toFixed(5)}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopyCoords(myActiveJob)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#D1C3CB] bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#32102F] hover:bg-[#EEDEE7]"
                >
                  <Copy className="h-3 w-3" />
                  {copiedId === myActiveJob.id ? 'Copied!' : 'Copy'}
                </button>
              </div>
              {myActiveJob.ambulance && (
                <p className="mt-1 text-xs font-semibold text-[#1D4ED8]">
                  {myActiveJob.ambulance.distanceKm.toFixed(1)} km away · Est. {myActiveJob.ambulance.etaMinutes} min
                </p>
              )}
              <p className="mt-1.5 text-xs font-semibold text-[#B91C1C]">
                Emergency: {myActiveJob.redFlagReason}
              </p>
              {(myActiveJob.callerName || myActiveJob.callerPhone) && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[#1C1C19]">
                  <span>
                    Patient: <strong>{myActiveJob.callerName || 'Emergency Caller'}</strong>
                  </span>
                  {myActiveJob.callerPhone && (
                    <a
                      href={`tel:${myActiveJob.callerPhone}`}
                      className="inline-flex items-center gap-1 rounded-full bg-[#32102F] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#4A2545]"
                    >
                      <PhoneCall className="h-3 w-3" />
                      Call Patient
                    </a>
                  )}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[#D1C3CB] bg-[#FCF9F4] p-4">
              <p className="flex items-center gap-1.5 text-xs font-bold uppercase text-[#4E444B]">
                <Building2 className="h-4 w-4 text-[#32102F]" /> Destination Hospital
              </p>
              <p className="mt-1.5 text-base font-bold text-[#1C1C19]">
                {myActiveJob.destinationHospital?.name || 'Nearest ER'}
              </p>
              <p className="mt-0.5 text-xs text-[#4E444B]">
                {myActiveJob.destinationHospital?.area} · {myActiveJob.destinationHospital?.phone}
              </p>
              <p className="mt-2 text-xs font-semibold text-[#047857]">
                {myActiveJob.hospitalAcknowledged
                  ? '✓ Hospital ER acknowledged & preparing bay'
                  : '✓ Hospital ER pre-alert sent automatically'}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <a
                  href={
                    myActiveJob.status === 'picked_up'
                      ? buildHospitalDirectionsUrl(myActiveJob)
                      : buildPatientHomeDirectionsUrl(myActiveJob)
                  }
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#32102F] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#4A2545]"
                >
                  <Navigation className="h-3.5 w-3.5" />
                  {myActiveJob.status === 'picked_up'
                    ? 'Navigate to Hospital (Google Maps)'
                    : "Navigate to Patient's Home (Google Maps)"}
                </a>
              </div>
            </div>
          </div>

          {/* Live Road Route Map */}
          <AmbulanceTrackerMap
            centerLat={myActiveJob.pickupLat}
            centerLng={myActiveJob.pickupLng}
            trackedRequest={myActiveJob}
            heightClass="h-80"
          />

          {nextStepAction[myActiveJob.status] && (
            <button
              type="button"
              disabled={busyId === myActiveJob.id}
              onClick={() =>
                handleAdvance(myActiveJob.id, nextStepAction[myActiveJob.status]!.next)
              }
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#047857] px-5 py-3 text-sm font-extrabold text-white shadow-sm hover:bg-[#065F46] disabled:opacity-50"
            >
              {nextStepAction[myActiveJob.status]!.label}
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      {/* Fleet Status Overview */}
      <div className="rounded-2xl border border-[#D1C3CB] bg-white p-5">
        <h3 className="font-editorial text-base font-semibold text-[#1C1C19]">
          Bengaluru Pilot Fleet Status
        </h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {fleet.map((a) => (
            <div
              key={a.id}
              className={`rounded-xl border p-3 text-xs ${
                a.id === user.ambulanceId
                  ? 'border-[#32102F] bg-[#EEDEE7]/30'
                  : 'border-[#D1C3CB] bg-[#FCF9F4]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#1C1C19]">
                  #{lastFourDigits(a.vehicleNumber)} · {a.vehicleNumber}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                    a.status === 'available'
                      ? 'bg-[#ECFDF5] text-[#065F46]'
                      : 'bg-[#FEE2E2] text-[#7F1D1D]'
                  }`}
                >
                  {a.status}
                </span>
              </div>
              <p className="mt-1 text-[#4E444B]">
                {a.driverName} · {a.operatorName} · {a.baseArea}
              </p>
              <p className="mt-1 inline-flex items-center gap-1 font-semibold text-[#1C1C19]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#047857]" />
                {a.hasParamedic ? a.ambulanceType : 'Basic (No Paramedic)'}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
