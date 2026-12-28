import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ambulance,
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  LocateFixed,
  Lock,
  MapPin,
  Mic,
  MicOff,
  PhoneCall,
  Siren,
  Sparkles,
  Stethoscope,
  X,
} from 'lucide-react';
import { ApiError, api } from '../api';
import type {
  AiChatResponse,
  AmbulanceRequest,
  Appointment,
  AuthUser,
  DoctorSlot,
  HospitalDoctor,
  RankedHospital,
  SupportedLanguage,
  UserLocation,
} from '../types';
import { AmbulanceTrackerMap, lastFourDigits } from './AmbulanceTrackerMap';

type PatientStep = 'symptoms' | 'hospitals' | 'doctors';
type HospitalFilter = 'suggested' | 'all' | 'emergency';

interface Props {
  user: AuthUser;
  location: UserLocation;
  onLocationChange: (loc: UserLocation) => void;
  language: SupportedLanguage;
  onLanguageChange: (lang: SupportedLanguage) => void;
  refreshSignal: number;
  onBookingConfirmed: (booking: Appointment) => void;
}

const LANG_META: Record<
  SupportedLanguage,
  { label: string; locale: string; placeholder: string; quickSymptoms: string[] }
> = {
  en: {
    label: 'English',
    locale: 'en-IN',
    placeholder: 'Explain what you are feeling (e.g., fever for 2 days, knee pain, heart palpitations)...',
    quickSymptoms: [
      'Heart palpitations and high blood pressure for 2 days',
      'Fever and body ache for 2 days',
      'Knee and joint pain after twisting my ankle',
      'My 4 year old child has fever and cough',
      'Frequent headache and dizziness',
      'Ear pain and sore throat',
      'Skin rash and itching',
    ],
  },
  hi: {
    label: 'हिन्दी',
    locale: 'hi-IN',
    placeholder: 'अपने लक्षण बोलें या लिखें (जैसे: 2 दिन से बुखार, घुटने में दर्द, दिल की धड़कन तेज)...',
    quickSymptoms: [
      'पिछले दो दिन से दिल की धड़कन तेज चल रही है और बीपी हाई है',
      'मेरे छोटे बच्चे को कल से बुखार और खांसी है',
      'दो दिन से कान में दर्द और गले में खराश है',
      'घुटने और जोड़ों में दर्द है',
    ],
  },
  kn: {
    label: 'ಕನ್ನಡ',
    locale: 'kn-IN',
    placeholder: 'ನಿಮ್ಮ ಲಕ್ಷಣಗಳನ್ನು ಮಾತನಾಡಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ (ಉದಾ: ಜ್ವರ, ಮೊಣಕಾಲು ನೋವು)...',
    quickSymptoms: [
      'ಎರಡು ದಿನದಿಂದ ಎದೆ ಬಡಿತ ಜಾಸ್ತಿ ಇದೆ ಮತ್ತು ರಕ್ತದೊತ್ತಡ ಹೆಚ್ಚಾಗಿದೆ',
      'ನನ್ನ ಚಿಕ್ಕ ಮಗುವಿಗೆ ನಿನ್ನೆಯಿಂದ ಜ್ವರ ಮತ್ತು ಕೆಮ್ಮು ಇದೆ',
      'ನನಗೆ ಮೊಣಕಾಲು ನೋವು ಮತ್ತು ಬೆನ್ನು ನೋವು ಇದೆ',
    ],
  },
};

export function PatientWorkspace({
  user,
  location,
  onLocationChange,
  language,
  onLanguageChange,
  refreshSignal,
  onBookingConfirmed,
}: Props) {
  const [step, setStep] = useState<PatientStep>('symptoms');

  // Direct GPS Location state
  const [gpsStatus, setGpsStatus] = useState<'detecting' | 'live' | 'fallback'>('detecting');

  // Step 1: Symptoms & Mic
  const [symptomText, setSymptomText] = useState('');
  const [listening, setListening] = useState(false);
  const [micNotice, setMicNotice] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState<AiChatResponse | null>(null);
  const [emergencyDispatch, setEmergencyDispatch] = useState<AmbulanceRequest | null>(null);
  const [dispatchingSos, setDispatchingSos] = useState(false);
  const [cancellingSos, setCancellingSos] = useState(false);
  const [pendingSosConfirm, setPendingSosConfirm] = useState<{
    reason: string;
    destinationHospitalId?: string;
    hospitalName?: string;
  } | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const hasActiveSos = Boolean(
    emergencyDispatch &&
      emergencyDispatch.status !== 'cancelled' &&
      emergencyDispatch.status !== 'arrived',
  );

  // Step 2: Suggested Hospitals (ONLY hospitals)
  const [hospitalFilter, setHospitalFilter] = useState<HospitalFilter>('suggested');
  const [hospitals, setHospitals] = useState<RankedHospital[]>([]);
  const [loadingHospitals, setLoadingHospitals] = useState(false);
  const [hospitalError, setHospitalError] = useState<string | null>(null);

  // Step 3: Selected Hospital -> Doctors & Booking
  const [selectedHospitalId, setSelectedHospitalId] = useState<string | null>(null);
  const [showOtherDoctors, setShowOtherDoctors] = useState(false);

  // Booking Modal
  const [selectedBooking, setSelectedBooking] = useState<{
    hospital: RankedHospital;
    doctor: HospitalDoctor;
    slot: DoctorSlot;
  } | null>(null);
  const [bookingNotes, setBookingNotes] = useState('');
  const [consentGiven, setConsentGiven] = useState(true);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [conflictNextSlot, setConflictNextSlot] = useState<DoctorSlot | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<Appointment | null>(null);

  const suggestedSpecialty = aiAnalysis?.suggestedSpecialty || '';
  const selectedHospital = hospitals.find((h) => h.id === selectedHospitalId) || null;

  const fetchHospitals = async (filter: HospitalFilter, specialtyOverride?: string) => {
    setLoadingHospitals(true);
    setHospitalError(null);
    try {
      const spec =
        filter === 'suggested'
          ? (specialtyOverride ?? suggestedSpecialty) || undefined
          : filter === 'emergency'
            ? 'Emergency & Trauma'
            : undefined;
      const res = await api.getHospitals({
        specialty: spec,
        lat: location.lat,
        lng: location.lng,
        includeStale: true,
      });
      setHospitals(res.hospitals);
    } catch (err) {
      setHospitalError(err instanceof Error ? err.message : 'Unable to load hospitals.');
    } finally {
      setLoadingHospitals(false);
    }
  };

  // Automatically capture patient's direct GPS location on login
  const detectDirectGps = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('fallback');
      return;
    }
    setGpsStatus('detecting');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        onLocationChange({
          lat,
          lng,
          landmark: `Live GPS (${lat}, ${lng})`,
          source: 'gps',
        });
        setGpsStatus('live');
      },
      () => {
        setGpsStatus('fallback');
      },
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 30000 },
    );
  }, [onLocationChange]);

  useEffect(() => {
    detectDirectGps();
  }, [detectDirectGps]);

  // Restore any existing active SOS for this patient so they cannot trigger duplicate SOS calls
  useEffect(() => {
    api
      .listAmbulanceRequests({ activeOnly: true })
      .then((res) => {
        const mine = res.requests.find(
          (r) =>
            r.status !== 'cancelled' &&
            r.status !== 'arrived' &&
            ((user.phone && r.callerPhone === user.phone) ||
              (user.name && r.callerName === user.name)),
        );
        if (mine) {
          setEmergencyDispatch(mine);
        }
      })
      .catch(() => {});
  }, [user.name, user.phone]);

  // Keep slots & live single-ambulance tracking fresh on SSE refreshSignal
  useEffect(() => {
    if (step !== 'symptoms') {
      void fetchHospitals(hospitalFilter);
    }
    if (
      emergencyDispatch &&
      emergencyDispatch.status !== 'arrived' &&
      emergencyDispatch.status !== 'cancelled'
    ) {
      api
        .getAmbulanceRequest(emergencyDispatch.id)
        .then((res) => setEmergencyDispatch(res.request))
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshSignal]);

  const toggleMic = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((e: { results: { 0: { 0: { transcript: string } } } }) => void) | null;
        onerror: ((e: { error: string }) => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((e: { results: { 0: { 0: { transcript: string } } } }) => void) | null;
        onerror: ((e: { error: string }) => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
    };

    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      setMicNotice('Voice input is not supported in this browser (use Chrome or Edge). You can type your symptoms below.');
      return;
    }

    try {
      const rec = new SR();
      rec.lang = LANG_META[language].locale;
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results[0]?.[0]?.transcript;
        if (transcript) {
          setSymptomText((prev) => (prev ? `${prev} ${transcript}` : transcript));
          setMicNotice(`Captured voice: "${transcript}"`);
        }
      };
      rec.onerror = (ev) => {
        setMicNotice(`Microphone error (${ev.error}). You can type your symptoms instead.`);
        setListening(false);
      };
      rec.onend = () => {
        setListening(false);
      };
      recognitionRef.current = rec;
      setListening(true);
      setMicNotice(`Listening in ${LANG_META[language].label}... speak your symptoms clearly.`);
      rec.start();
    } catch {
      setListening(false);
      setMicNotice('Could not access microphone. Please type your symptoms below.');
    }
  };

  // If emergency red flag, automatically load ONLY emergency-capable operator hospitals
  const [emergencyHospitals, setEmergencyHospitals] = useState<RankedHospital[]>([]);
  const [loadingEmergencyHospitals, setLoadingEmergencyHospitals] = useState(false);

  const handleAnalyzeSymptoms = async (overrideText?: string) => {
    const text = (overrideText ?? symptomText).trim();
    if (!text) return;

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
    }

    setAnalyzing(true);
    setMicNotice(null);
    setEmergencyDispatch(null);

    try {
      const res = await api.sendAiChat({
        language,
        lat: location.lat,
        lng: location.lng,
        messages: [{ role: 'user', content: text }],
      });
      setAiAnalysis(res);
      setBookingNotes(text);

      const isHighPriorityEmergency = res.redFlagTriggered || res.urgency === 'emergency';

      if (isHighPriorityEmergency) {
        detectDirectGps();
        setLoadingEmergencyHospitals(true);
        try {
          const hospRes = await api.getHospitals({
            specialty: 'Emergency & Trauma',
            lat: location.lat,
            lng: location.lng,
            includeStale: true,
          });
          setEmergencyHospitals(hospRes.hospitals.filter((h) => h.emergencyCapable));
        } finally {
          setLoadingEmergencyHospitals(false);
        }
      } else {
        const filterToUse: HospitalFilter = res.suggestedSpecialty ? 'suggested' : 'all';
        setHospitalFilter(filterToUse);
        await fetchHospitals(filterToUse, res.suggestedSpecialty || undefined);
      }
    } catch (err) {
      setMicNotice(
        err instanceof Error ? err.message : 'Unable to analyze symptoms right now. Please try again.',
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleOpenSuggestedHospitals = async (filter: HospitalFilter) => {
    setHospitalFilter(filter);
    setSelectedHospitalId(null);
    setStep('hospitals');
    await fetchHospitals(filter);
  };

  const handleSelectHospital = (hospital: RankedHospital) => {
    setSelectedHospitalId(hospital.id);
    setShowOtherDoctors(false);
    setConfirmedBooking(null);
    setStep('doctors');
  };

  const openSosConfirmation = (
    reasonOverride?: string,
    destinationHospitalId?: string,
    hospitalName?: string,
  ) => {
    if (hasActiveSos || dispatchingSos) return;
    setPendingSosConfirm({
      reason:
        reasonOverride || aiAnalysis?.redFlagReason || symptomText || 'One-Tap Patient SOS Request',
      destinationHospitalId,
      hospitalName,
    });
  };

  const handleRequestAmbulance = async (
    reasonOverride?: string,
    destinationHospitalId?: string,
  ) => {
    if (hasActiveSos || dispatchingSos) return;
    setDispatchingSos(true);
    try {
      const res = await api.createAmbulanceRequest({
        pickupLat: location.lat,
        pickupLng: location.lng,
        pickupLandmark:
          location.source === 'gps'
            ? `Direct GPS (${location.lat}, ${location.lng})`
            : location.landmark,
        callerName: user.name,
        callerPhone: user.phone,
        redFlagReason:
          reasonOverride || aiAnalysis?.redFlagReason || symptomText || 'One-Tap Patient SOS Request',
        destinationHospitalId,
        autoAssign: false,
      });
      setEmergencyDispatch(res.request);
      setPendingSosConfirm(null);
    } finally {
      setDispatchingSos(false);
    }
  };

  const handleCancelAmbulance = async () => {
    if (!emergencyDispatch) return;
    setCancellingSos(true);
    try {
      const res = await api.cancelAmbulanceRequest(emergencyDispatch.id);
      setEmergencyDispatch(res.request);
    } finally {
      setCancellingSos(false);
    }
  };

  const handleConfirmBooking = async (overrideSlot?: DoctorSlot) => {
    if (!selectedBooking) return;
    if (!consentGiven) {
      setBookingError('Please confirm consent before booking.');
      return;
    }

    const slotToBook = overrideSlot || selectedBooking.slot;
    setBookingBusy(true);
    setBookingError(null);
    setConflictNextSlot(null);

    try {
      const res = await api.createAppointment({
        doctorId: selectedBooking.doctor.id,
        slotStart: slotToBook.slotStart,
        patientName: user.name,
        patientPhone: user.phone,
        notes: bookingNotes.trim() || symptomText.trim() || undefined,
        triageLogId: aiAnalysis?.triageLogId || undefined,
        consentGiven: true,
      });
      setConfirmedBooking(res.booking);
      setSelectedBooking(null);
      onBookingConfirmed(res.booking);
      await fetchHospitals(hospitalFilter);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setBookingError(err.message);
        const nextSlot = (err.data.nextAvailableSlot as DoctorSlot | null) || null;
        setConflictNextSlot(nextSlot);
        await fetchHospitals(hospitalFilter);
      } else {
        setBookingError(err instanceof Error ? err.message : 'Booking failed.');
      }
    } finally {
      setBookingBusy(false);
    }
  };

  const firstName = user.name.split(' ')[0];

  // Separate symptom-matched doctors vs other doctors for Step 3
  const matchedDoctors = selectedHospital
    ? suggestedSpecialty
      ? selectedHospital.doctors.filter(
          (d) => d.specialty.toLowerCase() === suggestedSpecialty.toLowerCase(),
        )
      : selectedHospital.doctors
    : [];
  const otherDoctors = selectedHospital
    ? suggestedSpecialty
      ? selectedHospital.doctors.filter(
          (d) => d.specialty.toLowerCase() !== suggestedSpecialty.toLowerCase(),
        )
      : []
    : [];

  return (
    <div className="space-y-6">
      {/* Clean 3-Step Progress Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#D1C3CB] bg-white px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          {(
            [
              { id: 'symptoms', num: 1, label: 'Explain Symptoms' },
              { id: 'hospitals', num: 2, label: 'Suggested Hospitals' },
              { id: 'doctors', num: 3, label: 'Doctors & Specialization' },
            ] as const
          ).map((s, idx) => {
            const active = step === s.id;
            const clickable =
              s.id === 'symptoms' ||
              (s.id === 'hospitals' && (hospitals.length > 0 || Boolean(aiAnalysis))) ||
              (s.id === 'doctors' && Boolean(selectedHospital));
            return (
              <div key={s.id} className="flex items-center gap-2">
                {idx > 0 && <span className="text-[#D1C3CB]">→</span>}
                <button
                  type="button"
                  disabled={!clickable}
                  onClick={() => clickable && setStep(s.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 transition ${
                    active
                      ? 'bg-[#32102F] text-white'
                      : clickable
                        ? 'cursor-pointer bg-[#F6F3EE] text-[#1C1C19] hover:bg-[#EEDEE7]'
                        : 'bg-[#F6F3EE]/60 text-[#80747B]'
                  }`}
                >
                  <span className="font-mono text-[11px]">{s.num}.</span>
                  {s.label}
                </button>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={detectDirectGps}
            title="Refresh direct GPS location"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#D1C3CB] bg-[#FCF9F4] px-3 py-1.5 text-xs font-medium text-[#1C1C19] hover:bg-[#EEDEE7]"
          >
            <LocateFixed
              className={`h-3.5 w-3.5 ${
                gpsStatus === 'live'
                  ? 'text-[#047857]'
                  : gpsStatus === 'detecting'
                    ? 'animate-spin text-[#924A31]'
                    : 'text-[#924A31]'
              }`}
            />
            {gpsStatus === 'live'
              ? `Live GPS (${location.lat}, ${location.lng})`
              : gpsStatus === 'detecting'
                ? 'Detecting GPS...'
                : location.landmark}
          </button>

          <button
            type="button"
            disabled={dispatchingSos || hasActiveSos}
            onClick={() => openSosConfirmation('Direct Patient SOS Emergency')}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold text-white shadow-xs transition ${
              hasActiveSos
                ? 'cursor-not-allowed bg-[#047857] opacity-90'
                : 'cursor-pointer bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-50'
            }`}
          >
            <Siren className="h-3.5 w-3.5" />
            {dispatchingSos
              ? 'Sending SOS...'
              : hasActiveSos
                ? 'SOS Active · Ambulance Alerted'
                : 'SOS · Request Ambulance'}
          </button>
        </div>
      </div>

      {/* Live Active SOS / Ambulance Tracking Banner (Shown immediately when Patient clicks SOS) */}
      {emergencyDispatch && emergencyDispatch.status !== 'cancelled' && !aiAnalysis?.redFlagTriggered && (
        <div className="rounded-2xl border-2 border-[#B91C1C] bg-[#FEE2E2]/50 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span
                className={`inline-flex h-10 w-10 items-center justify-center rounded-xl text-white ${
                  emergencyDispatch.status === 'picked_up'
                    ? 'bg-[#047857]'
                    : 'bg-[#B91C1C]'
                }`}
              >
                <Ambulance className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-bold text-[#1C1C19]">
                  {emergencyDispatch.status === 'arrived'
                    ? `Arrived Safely at ${emergencyDispatch.destinationHospital?.name || 'Hospital'} · Ambulance Freed`
                    : emergencyDispatch.ambulance
                      ? emergencyDispatch.status === 'picked_up'
                        ? `Ambulance #${lastFourDigits(emergencyDispatch.ambulance.vehicleNumber)} · Bringing You Back to Hospital`
                        : `Ambulance #${lastFourDigits(emergencyDispatch.ambulance.vehicleNumber)} · Coming to Your House`
                      : 'SOS Request Sent to Hospital · Waiting for Ambulance Allocation...'}
                </p>
                <p className="text-xs text-[#4E444B]">
                  {emergencyDispatch.ambulance
                    ? `Driver: ${emergencyDispatch.ambulance.driverName} · Current GPS: ${emergencyDispatch.ambulance.lat.toFixed(5)}, ${emergencyDispatch.ambulance.lng.toFixed(5)}`
                    : `Your live GPS (${emergencyDispatch.pickupLat.toFixed(5)}, ${emergencyDispatch.pickupLng.toFixed(5)}) has been sent to ${emergencyDispatch.destinationHospital?.name || 'the Hospital Portal'}.`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {emergencyDispatch.ambulance && (
                <a
                  href={`tel:${emergencyDispatch.ambulance.phone}`}
                  className="inline-flex items-center gap-1 rounded-xl bg-[#32102F] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#4A2545]"
                >
                  <PhoneCall className="h-3.5 w-3.5" />
                  Call Driver
                </a>
              )}
              <button
                type="button"
                disabled={cancellingSos}
                onClick={handleCancelAmbulance}
                className="cursor-pointer rounded-xl border border-[#B91C1C]/40 bg-white px-3.5 py-2 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEE2E2] disabled:opacity-50"
              >
                {cancellingSos ? 'Cancelling...' : 'Cancel SOS'}
              </button>
            </div>
          </div>

          <AmbulanceTrackerMap
            centerLat={location.lat}
            centerLng={location.lng}
            trackedRequest={emergencyDispatch.ambulance ? emergencyDispatch : null}
            previewPatientLocation={
              !emergencyDispatch.ambulance
                ? {
                    lat: emergencyDispatch.pickupLat,
                    lng: emergencyDispatch.pickupLng,
                    label: emergencyDispatch.pickupLandmark,
                  }
                : null
            }
            heightClass="h-80"
          />
        </div>
      )}

      {/* STEP 1: SYMPTOMS + MIC */}
      {step === 'symptoms' && (
        <div className="mx-auto max-w-3xl space-y-5">
          <div className="rounded-2xl border border-[#D1C3CB] bg-white p-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#924A31]">Step 1 · Symptom Intake</p>
                <h1 className="mt-1 font-editorial text-2xl font-semibold text-[#1C1C19] sm:text-3xl">
                  Hello {firstName}, what symptoms are you experiencing?
                </h1>
                <p className="mt-1.5 text-sm text-[#4E444B]">
                  Tap the microphone to explain your symptoms by voice, or type them below.
                </p>
              </div>

              {/* Language selector for Mic & Analysis */}
              <div className="inline-flex rounded-full border border-[#D1C3CB] bg-[#F6F3EE] p-1">
                {(['en', 'hi', 'kn'] as SupportedLanguage[]).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => onLanguageChange(code)}
                    className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition ${
                      language === code
                        ? 'bg-[#32102F] text-white'
                        : 'text-[#4E444B] hover:text-[#1C1C19]'
                    }`}
                  >
                    {LANG_META[code].label}
                  </button>
                ))}
              </div>
            </div>

            {/* Prominent Mic + Symptom Textbox */}
            <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-stretch">
              <button
                type="button"
                onClick={toggleMic}
                className={`flex min-h-[112px] shrink-0 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border px-6 py-4 text-xs font-semibold transition sm:w-44 ${
                  listening
                    ? 'animate-pulse border-[#B91C1C] bg-[#B91C1C] text-white shadow-md'
                    : 'border-[#32102F]/30 bg-[#EEDEE7]/70 text-[#32102F] hover:bg-[#EEDEE7]'
                }`}
              >
                {listening ? (
                  <>
                    <MicOff className="h-7 w-7" />
                    <span>Listening...</span>
                    <span className="text-[11px] font-normal opacity-90">Tap to stop</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-7 w-7" />
                    <span>Speak Symptoms</span>
                    <span className="text-[11px] font-normal opacity-80">
                      Mic ({LANG_META[language].label})
                    </span>
                  </>
                )}
              </button>

              <div className="flex flex-1 flex-col">
                <textarea
                  rows={4}
                  value={symptomText}
                  onChange={(e) => setSymptomText(e.target.value)}
                  placeholder={LANG_META[language].placeholder}
                  className="h-full w-full resize-none rounded-2xl border border-[#D1C3CB] bg-[#FCF9F4] p-4 text-sm text-[#1C1C19] focus:border-[#32102F] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {micNotice && (
              <p className="mt-3 rounded-xl bg-[#EEDEE7]/60 px-3.5 py-2 text-xs font-medium text-[#32102F]">
                {micNotice}
              </p>
            )}

            {/* Quick Symptom Suggestions */}
            <div className="mt-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#4E444B]">
                Or tap a common symptom
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {LANG_META[language].quickSymptoms.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSymptomText(s)}
                    className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                      symptomText === s
                        ? 'border-[#32102F] bg-[#EEDEE7] text-[#32102F]'
                        : 'border-[#D1C3CB] bg-white text-[#4E444B] hover:border-[#32102F] hover:text-[#1C1C19]'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            {/* Primary Analyze Button */}
            <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-[#D1C3CB]/60 pt-5">
              <button
                type="button"
                disabled={analyzing || !symptomText.trim()}
                onClick={() => void handleAnalyzeSymptoms()}
                className="inline-flex min-h-[46px] cursor-pointer items-center gap-2 rounded-xl bg-[#32102F] px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-[#4A2545] disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4" />
                {analyzing ? 'Checking Symptoms...' : 'Analyze Symptoms'}
              </button>

              <button
                type="button"
                onClick={() => void handleOpenSuggestedHospitals('all')}
                className="inline-flex min-h-[46px] cursor-pointer items-center gap-2 rounded-xl border border-[#D1C3CB] bg-white px-5 py-2.5 text-sm font-semibold text-[#1C1C19] transition hover:bg-[#F0EDE8]"
              >
                <Building2 className="h-4 w-4 text-[#924A31]" />
                View All Hospitals
              </button>
            </div>
          </div>

          {/* Analysis Result & Hospital Suggestion Buttons */}
          {aiAnalysis && (
            <div
              className={`rounded-2xl border p-6 ${
                aiAnalysis.redFlagTriggered
                  ? 'border-[#B91C1C] bg-[#FEE2E2]/80'
                  : 'border-[#D1C3CB] bg-white'
              }`}
            >
              {aiAnalysis.redFlagTriggered ? (
                <div className="space-y-4">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-[#B91C1C]" />
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide text-[#B91C1C]">
                        Emergency Detected · Immediate Ambulance Available
                      </p>
                      <h2 className="mt-0.5 font-editorial text-xl font-semibold text-[#7F1D1D]">
                        {aiAnalysis.redFlagReason || 'Possible Emergency Symptoms Detected'}
                      </h2>
                      <p className="mt-1.5 text-sm leading-relaxed text-[#7F1D1D]">
                        {aiAnalysis.reply}
                      </p>
                    </div>
                  </div>

                  {/* Direct GPS Location Badge */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#B91C1C]/30 bg-white px-4 py-2.5 text-xs">
                    <span className="inline-flex items-center gap-2 font-semibold text-[#1C1C19]">
                      <LocateFixed className="h-4 w-4 text-[#2563EB]" />
                      Direct Pickup GPS:{' '}
                      <span className="font-mono text-[#32102F]">
                        {location.lat.toFixed(5)}, {location.lng.toFixed(5)}
                      </span>
                      <span className="rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[10px] font-semibold text-[#065F46]">
                        {gpsStatus === 'live' ? 'Live Google Maps GPS' : 'Auto-Located'}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={detectDirectGps}
                      className="cursor-pointer font-semibold text-[#32102F] underline"
                    >
                      Refresh GPS
                    </button>
                  </div>

                  {!emergencyDispatch || emergencyDispatch.status === 'cancelled' ? (
                    <div className="space-y-4">
                      {/* High-Priority Emergency: Show ONLY Emergency Operator Hospitals -> Clicking directly calls ambulance (NO slot booking!) */}
                      <div className="rounded-xl border border-[#B91C1C] bg-white p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold text-[#7F1D1D]">
                              High-Priority Emergency · Choose an Emergency Operator Hospital
                            </p>
                            <p className="mt-0.5 text-xs text-[#4E444B]">
                              Selecting any emergency hospital below will directly call an ambulance to your GPS location — no appointment slot needed.
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <a
                              href="tel:112"
                              className="inline-flex items-center gap-1 rounded-xl border border-[#B91C1C] bg-white px-3 py-1.5 text-xs font-bold text-[#B91C1C] hover:bg-[#FEE2E2]"
                            >
                              <PhoneCall className="h-3.5 w-3.5" /> 112
                            </a>
                            <a
                              href="tel:108"
                              className="inline-flex items-center gap-1 rounded-xl border border-[#D1C3CB] bg-[#FCF9F4] px-3 py-1.5 text-xs font-bold text-[#1C1C19] hover:bg-[#F0EDE8]"
                            >
                              <PhoneCall className="h-3.5 w-3.5" /> 108
                            </a>
                          </div>
                        </div>

                        {loadingEmergencyHospitals ? (
                          <p className="mt-3 text-xs text-[#4E444B]">
                            Loading 24×7 emergency operator hospitals near your GPS...
                          </p>
                        ) : (
                          <div className="mt-3 grid gap-3 sm:grid-cols-2">
                            {emergencyHospitals.map((h) => (
                              <button
                                key={h.id}
                                type="button"
                                disabled={dispatchingSos || hasActiveSos}
                                onClick={() =>
                                  openSosConfirmation(
                                    aiAnalysis.redFlagReason || symptomText || 'High-Priority Emergency',
                                    h.id,
                                    h.name,
                                  )
                                }
                                className="flex cursor-pointer flex-col justify-between rounded-xl border border-[#B91C1C]/40 bg-[#FCF9F4] p-3.5 text-left transition hover:border-[#B91C1C] hover:bg-[#FEE2E2]/40 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <div>
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="rounded-full bg-[#FEE2E2] px-2.5 py-0.5 text-[11px] font-bold text-[#7F1D1D]">
                                      24×7 ER · {h.emergencyBedsAvailable} beds
                                    </span>
                                    <span className="font-mono text-xs text-[#4E444B]">
                                      {h.distanceKm} km
                                    </span>
                                  </div>
                                  <p className="mt-2 font-editorial text-base font-semibold text-[#1C1C19]">
                                    {h.name}
                                  </p>
                                  <p className="mt-0.5 text-[11px] text-[#4E444B]">{h.area}</p>
                                </div>
                                <div className="mt-3 flex items-center justify-between border-t border-[#D1C3CB]/60 pt-2.5 text-xs font-bold text-[#B91C1C]">
                                  <span className="inline-flex items-center gap-1">
                                    <Siren className="h-3.5 w-3.5" />
                                    {dispatchingSos ? 'Calling Ambulance...' : 'Call Ambulance Here'}
                                  </span>
                                  <ArrowRight className="h-3.5 w-3.5" />
                                </div>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Preview Google Maps with Patient's Exact House GPS Location */}
                      <AmbulanceTrackerMap
                        centerLat={location.lat}
                        centerLng={location.lng}
                        previewPatientLocation={{
                          lat: location.lat,
                          lng: location.lng,
                          label: location.landmark,
                        }}
                        heightClass="h-64"
                      />
                    </div>
                  ) : (
                    /* Live Single-Ambulance Tracking View (House -> Hospital) */
                    <div className="space-y-4">
                      <div className="rounded-2xl border border-[#047857]/40 bg-white p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`inline-flex h-9 w-9 items-center justify-center rounded-xl text-white ${
                                emergencyDispatch.status === 'picked_up'
                                  ? 'bg-[#047857]'
                                  : 'bg-[#B91C1C]'
                              }`}
                            >
                              <Ambulance className="h-4 w-4" />
                            </span>
                            <div>
                              <p className="text-sm font-bold text-[#1C1C19]">
                                {emergencyDispatch.ambulance
                                  ? emergencyDispatch.status === 'picked_up'
                                    ? `Ambulance #${lastFourDigits(emergencyDispatch.ambulance.vehicleNumber)} · Heading to Hospital`
                                    : `Ambulance #${lastFourDigits(emergencyDispatch.ambulance.vehicleNumber)} · Coming to Your House`
                                  : 'Assigning Nearest Free Ambulance...'}
                              </p>
                              <p className="text-xs text-[#4E444B]">
                                {emergencyDispatch.status === 'picked_up'
                                  ? `En route to ${emergencyDispatch.destinationHospital?.name || 'Hospital ER'}`
                                  : `Live tracking toward your house · ER: ${emergencyDispatch.destinationHospital?.name || 'Nearest Hospital'}`}
                              </p>
                            </div>
                          </div>

                          {emergencyDispatch.ambulance && (
                            <div className="flex items-center gap-2">
                              <span
                                className={`rounded-full px-3 py-1 font-mono text-xs font-bold ${
                                  emergencyDispatch.status === 'picked_up'
                                    ? 'bg-[#ECFDF5] text-[#065F46]'
                                    : 'bg-[#FEE2E2] text-[#7F1D1D]'
                                }`}
                              >
                                {emergencyDispatch.status === 'picked_up'
                                  ? 'Picked Up · Going to Hospital'
                                  : `ETA ~${emergencyDispatch.ambulance.etaMinutes} min · ${emergencyDispatch.ambulance.distanceKm} km`}
                              </span>
                              <a
                                href={`tel:${emergencyDispatch.ambulance.phone}`}
                                className="inline-flex items-center gap-1 rounded-xl bg-[#32102F] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4A2545]"
                              >
                                <PhoneCall className="h-3.5 w-3.5" />
                                Call Driver
                              </a>
                            </div>
                          )}
                        </div>

                        {emergencyDispatch.ambulance && (
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#D1C3CB]/60 pt-3 text-xs text-[#4E444B]">
                            <span>
                              Driver:{' '}
                              <strong className="text-[#1C1C19]">
                                {emergencyDispatch.ambulance.driverName}
                              </strong>{' '}
                              · Ambulance{' '}
                              <strong className="font-mono text-[#1C1C19]">
                                #{lastFourDigits(emergencyDispatch.ambulance.vehicleNumber)}
                              </strong>
                            </span>
                            <span className="font-mono text-[11px]">
                              Current GPS: {emergencyDispatch.ambulance.lat.toFixed(5)},{' '}
                              {emergencyDispatch.ambulance.lng.toFixed(5)}
                            </span>
                            <button
                              type="button"
                              disabled={cancellingSos}
                              onClick={handleCancelAmbulance}
                              className="cursor-pointer font-semibold text-[#B91C1C] hover:underline disabled:opacity-50"
                            >
                              {cancellingSos ? 'Cancelling...' : 'Cancel Dispatch'}
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Live Moving Single-Ambulance Map (Ambulance -> House, then House -> Hospital) */}
                      <AmbulanceTrackerMap
                        centerLat={location.lat}
                        centerLng={location.lng}
                        trackedRequest={emergencyDispatch.ambulance ? emergencyDispatch : null}
                        previewPatientLocation={
                          !emergencyDispatch.ambulance
                            ? {
                                lat: emergencyDispatch.pickupLat,
                                lng: emergencyDispatch.pickupLng,
                                label: emergencyDispatch.pickupLandmark,
                              }
                            : null
                        }
                        heightClass="h-80"
                      />
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-[#EEDEE7] px-3 py-1 text-xs font-semibold text-[#32102F]">
                        Suggested Specialization: {aiAnalysis.suggestedSpecialty || 'General Medicine'}
                      </span>
                      {aiAnalysis.urgency && (
                        <span className="rounded-full bg-[#ECFDF5] px-3 py-1 text-xs font-semibold capitalize text-[#065F46]">
                          {aiAnalysis.urgency} Priority
                        </span>
                      )}
                    </div>
                  </div>

                  <p className="text-sm leading-relaxed text-[#1C1C19]">{aiAnalysis.reply}</p>

                  {/* Dedicated Hospital Suggestion Buttons (ONLY Hospitals) */}
                  <div className="flex flex-wrap items-center gap-3 border-t border-[#D1C3CB]/60 pt-4">
                    <button
                      type="button"
                      onClick={() => void handleOpenSuggestedHospitals('suggested')}
                      className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-[#32102F] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#4A2545]"
                    >
                      <Building2 className="h-4 w-4" />
                      Suggested Hospitals for {aiAnalysis.suggestedSpecialty || 'Your Symptoms'}
                      <ArrowRight className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleOpenSuggestedHospitals('all')}
                      className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-[#D1C3CB] bg-[#FCF9F4] px-4 py-2.5 text-xs font-semibold text-[#1C1C19] hover:bg-[#F0EDE8]"
                    >
                      All Nearby Hospitals
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleOpenSuggestedHospitals('emergency')}
                      className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-[#B91C1C]/30 bg-[#FEE2E2]/50 px-4 py-2.5 text-xs font-semibold text-[#7F1D1D] hover:bg-[#FEE2E2]"
                    >
                      24×7 Emergency Hospitals
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* STEP 2: SUGGESTED HOSPITALS ONLY */}
      {step === 'hospitals' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <button
                type="button"
                onClick={() => setStep('symptoms')}
                className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-[#924A31] hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Symptoms
              </button>
              <h2 className="mt-1 font-editorial text-2xl font-semibold text-[#1C1C19] sm:text-3xl">
                {hospitalFilter === 'suggested' && suggestedSpecialty
                  ? `Suggested Hospitals for ${suggestedSpecialty}`
                  : hospitalFilter === 'emergency'
                    ? '24×7 Emergency Hospitals'
                    : 'Nearby Hospitals'}
              </h2>
              <p className="mt-1 text-sm text-[#4E444B]">
                Select a hospital below to view its doctors and specialization matching your symptoms.
              </p>
            </div>

            {/* Hospital Suggestion Filter Buttons */}
            <div className="flex flex-wrap gap-2">
              {suggestedSpecialty && (
                <button
                  type="button"
                  onClick={() => void handleOpenSuggestedHospitals('suggested')}
                  className={`cursor-pointer rounded-full px-4 py-2 text-xs font-semibold transition ${
                    hospitalFilter === 'suggested'
                      ? 'bg-[#32102F] text-white'
                      : 'border border-[#D1C3CB] bg-white text-[#4E444B] hover:bg-[#F0EDE8]'
                  }`}
                >
                  Suggested ({suggestedSpecialty})
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleOpenSuggestedHospitals('all')}
                className={`cursor-pointer rounded-full px-4 py-2 text-xs font-semibold transition ${
                  hospitalFilter === 'all'
                    ? 'bg-[#32102F] text-white'
                    : 'border border-[#D1C3CB] bg-white text-[#4E444B] hover:bg-[#F0EDE8]'
                }`}
              >
                All Hospitals
              </button>
              <button
                type="button"
                onClick={() => void handleOpenSuggestedHospitals('emergency')}
                className={`cursor-pointer rounded-full px-4 py-2 text-xs font-semibold transition ${
                  hospitalFilter === 'emergency'
                    ? 'bg-[#B91C1C] text-white'
                    : 'border border-[#B91C1C]/30 bg-[#FEE2E2]/50 text-[#7F1D1D] hover:bg-[#FEE2E2]'
                }`}
              >
                Emergency Only
              </button>
            </div>
          </div>

          {hospitalError && (
            <div className="rounded-xl border border-[#B91C1C]/30 bg-[#FEE2E2] p-4 text-sm text-[#7F1D1D]">
              {hospitalError}
            </div>
          )}

          {loadingHospitals ? (
            <div className="rounded-2xl border border-[#D1C3CB] bg-white p-10 text-center text-sm text-[#4E444B]">
              Finding the best matching hospitals near you...
            </div>
          ) : hospitals.length === 0 ? (
            <div className="rounded-2xl border border-[#D1C3CB] bg-white p-10 text-center text-sm text-[#4E444B]">
              No hospitals found for this filter. Try viewing All Hospitals.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {hospitals.map((h, idx) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => handleSelectHospital(h)}
                  className="flex cursor-pointer flex-col justify-between rounded-2xl border border-[#D1C3CB] bg-white p-5 text-left transition hover:border-[#32102F] hover:shadow-sm"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-full bg-[#EEDEE7] px-3 py-0.5 font-mono text-xs font-semibold tabular-nums text-[#32102F]">
                        #{idx + 1} Match · {Math.round(h.score * 100)}%
                      </span>
                      <div className="flex items-center gap-2">
                        {h.emergencyCapable && (
                          <span className="rounded-full bg-[#FEE2E2] px-2.5 py-0.5 text-[11px] font-semibold text-[#7F1D1D]">
                            24×7 ER ({h.emergencyBedsAvailable} beds)
                          </span>
                        )}
                        <span className="font-mono text-xs text-[#4E444B]">{h.distanceKm} km</span>
                      </div>
                    </div>

                    <h3 className="mt-3 font-editorial text-xl font-semibold text-[#1C1C19]">
                      {h.name}
                    </h3>
                    <p className="mt-1 flex items-start gap-1.5 text-xs text-[#4E444B]">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#924A31]" />
                      {h.address}
                    </p>
                    <p className="mt-2 text-xs font-medium text-[#32102F]">{h.reasonSummary}</p>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-[#D1C3CB]/60 pt-3.5">
                    <span className="inline-flex items-center gap-1 text-xs text-[#047857]">
                      <Clock className="h-3.5 w-3.5" />
                      {h.nextAvailableSlotLabel
                        ? `Next slot: ${h.nextAvailableSlotLabel}`
                        : 'Check availability'}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#32102F]">
                      Select Hospital
                      <ArrowRight className="h-4 w-4" />
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* STEP 3: SELECTED HOSPITAL -> DOCTORS & SPECIALIZATION ACCORDING TO SYMPTOMS */}
      {step === 'doctors' && selectedHospital && (
        <div className="space-y-5">
          {/* Selected Hospital Summary Bar */}
          <div className="rounded-2xl border border-[#D1C3CB] bg-white p-5">
            <button
              type="button"
              onClick={() => setStep('hospitals')}
              className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-[#924A31] hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Suggested Hospitals
            </button>

            <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="font-editorial text-2xl font-semibold text-[#1C1C19]">
                  {selectedHospital.name}
                </h2>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-[#4E444B]">
                  <MapPin className="h-3.5 w-3.5 text-[#924A31]" />
                  {selectedHospital.address} · {selectedHospital.distanceKm} km away
                </p>
              </div>
              <a
                href={`tel:${selectedHospital.phone}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#D1C3CB] bg-[#FCF9F4] px-3.5 py-2 text-xs font-semibold text-[#1C1C19] hover:bg-[#F0EDE8]"
              >
                <PhoneCall className="h-3.5 w-3.5 text-[#32102F]" />
                {selectedHospital.phone}
              </a>
            </div>
          </div>

          {confirmedBooking && (
            <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-[#047857]/40 bg-[#ECFDF5] p-5">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-[#047857]" />
                <div>
                  <h3 className="font-editorial text-lg font-semibold text-[#065F46]">
                    Appointment Confirmed
                  </h3>
                  <p className="mt-1 text-sm text-[#065F46]">
                    Booked with <strong>{confirmedBooking.doctorName}</strong> ({confirmedBooking.specialty}) at{' '}
                    <strong>{confirmedBooking.hospitalName}</strong> for{' '}
                    <span className="font-mono font-semibold tabular-nums">
                      {new Date(confirmedBooking.slotStart).toLocaleTimeString('en-IN', {
                        hour: 'numeric',
                        minute: '2-digit',
                        hour12: true,
                        timeZone: 'Asia/Kolkata',
                      })}
                    </span>
                    .
                  </p>
                  <p className="mt-1 font-mono text-xs text-[#047857]">
                    Booking ID: {confirmedBooking.id}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmedBooking(null)}
                className="cursor-pointer rounded-lg p-1 text-[#047857] hover:bg-white/60"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Doctors Matching Symptoms */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-editorial text-xl font-semibold text-[#1C1C19]">
                {suggestedSpecialty
                  ? `Recommended ${suggestedSpecialty} Doctors`
                  : 'Available Doctors & Specializations'}
              </h3>
              {symptomText && (
                <span className="rounded-full bg-[#F6F3EE] px-3 py-1 text-xs text-[#4E444B]">
                  Based on: &ldquo;{symptomText.slice(0, 60)}
                  {symptomText.length > 60 ? '...' : ''}&rdquo;
                </span>
              )}
            </div>

            {matchedDoctors.length === 0 ? (
              <div className="rounded-2xl border border-[#D1C3CB] bg-white p-6 text-sm text-[#4E444B]">
                No doctors listed specifically under <strong>{suggestedSpecialty}</strong> at this hospital right now.
                {otherDoctors.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowOtherDoctors(true)}
                    className="ml-2 cursor-pointer font-semibold text-[#32102F] underline"
                  >
                    View all {otherDoctors.length} specialists here
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {matchedDoctors.map((doc) => (
                  <DoctorCard
                    key={doc.id}
                    doctor={doc}
                    onSelectSlot={(slot) => {
                      setSelectedBooking({ hospital: selectedHospital, doctor: doc, slot });
                      setBookingError(null);
                      setConflictNextSlot(null);
                      setConsentGiven(true);
                    }}
                  />
                ))}
              </div>
            )}

            {/* Optional toggle for other specializations at the same hospital */}
            {otherDoctors.length > 0 && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setShowOtherDoctors((v) => !v)}
                  className="cursor-pointer text-xs font-semibold text-[#32102F] hover:underline"
                >
                  {showOtherDoctors
                    ? 'Hide other specializations at this hospital'
                    : `Show ${otherDoctors.length} other specialist(s) at ${selectedHospital.name}`}
                </button>

                {showOtherDoctors && (
                  <div className="mt-3 space-y-3">
                    {otherDoctors.map((doc) => (
                      <DoctorCard
                        key={doc.id}
                        doctor={doc}
                        onSelectSlot={(slot) => {
                          setSelectedBooking({ hospital: selectedHospital, doctor: doc, slot });
                          setBookingError(null);
                          setConflictNextSlot(null);
                          setConsentGiven(true);
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Clean Streamlined Booking Confirmation Modal */}
      {selectedBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1C19]/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-[#D1C3CB] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between border-b border-[#D1C3CB]/60 pb-3">
              <div>
                <h3 className="flex items-center gap-2 font-editorial text-xl font-semibold text-[#1C1C19]">
                  <CalendarCheck2 className="h-5 w-5 text-[#32102F]" />
                  Confirm Appointment
                </h3>
                <p className="mt-0.5 text-xs text-[#4E444B]">
                  Slot will be reserved immediately for {user.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBooking(null)}
                className="cursor-pointer rounded-lg p-1 text-[#4E444B] hover:bg-[#F0EDE8]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 rounded-xl border border-[#D1C3CB]/70 bg-[#F6F3EE] p-4 text-sm">
              <p className="font-semibold text-[#1C1C19]">{selectedBooking.doctor.name}</p>
              <p className="text-xs text-[#4E444B]">
                {selectedBooking.doctor.specialty} · {selectedBooking.hospital.name}
              </p>
              <p className="mt-2 font-mono text-xs font-bold tabular-nums text-[#32102F]">
                Time: {selectedBooking.slot.label} · Fee: ₹{selectedBooking.doctor.consultationFeeInr}
              </p>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 flex items-center justify-between text-xs font-semibold text-[#1C1C19]">
                  <span>Symptoms / Note for Doctor</span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#047857]">
                    <Lock className="h-3 w-3" /> Encrypted
                  </span>
                </label>
                <textarea
                  rows={2}
                  value={bookingNotes}
                  onChange={(e) => setBookingNotes(e.target.value)}
                  placeholder="Describe your symptoms briefly..."
                  className="w-full rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] px-3 py-2 text-sm focus:border-[#32102F] focus:bg-white focus:outline-none"
                />
              </div>

              <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-[#D1C3CB] bg-[#FCF9F4] p-3 text-xs text-[#4E444B]">
                <input
                  type="checkbox"
                  checked={consentGiven}
                  onChange={(e) => setConsentGiven(e.target.checked)}
                  className="mt-0.5 rounded border-[#D1C3CB] accent-[#32102F]"
                />
                <span>
                  I consent under the <strong className="text-[#1C1C19]">DPDP Act 2023</strong> to share my booking details and symptom note with{' '}
                  <strong>{selectedBooking.hospital.name}</strong>.
                </span>
              </label>

              {bookingError && (
                <div className="rounded-xl border border-[#B91C1C]/30 bg-[#FEE2E2] p-3 text-xs text-[#7F1D1D]">
                  <p className="font-semibold">{bookingError}</p>
                  {conflictNextSlot && (
                    <button
                      type="button"
                      disabled={bookingBusy}
                      onClick={() => void handleConfirmBooking(conflictNextSlot)}
                      className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#32102F] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#4A2545]"
                    >
                      Book Next Free Slot ({conflictNextSlot.label})
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedBooking(null)}
                className="cursor-pointer rounded-xl border border-[#D1C3CB] px-4 py-2 text-sm font-semibold text-[#4E444B] hover:bg-[#F0EDE8]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={bookingBusy}
                onClick={() => void handleConfirmBooking()}
                className="min-h-[44px] cursor-pointer rounded-xl bg-[#32102F] px-5 py-2 text-sm font-semibold text-white hover:bg-[#4A2545] disabled:opacity-50"
              >
                {bookingBusy ? 'Booking...' : `Confirm (${selectedBooking.slot.label})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SOS Emergency Confirmation Modal (One-time SOS with explicit Confirm button) */}
      {pendingSosConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1C19]/55 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border-2 border-[#B91C1C] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FEE2E2] text-[#B91C1C]">
                  <Siren className="h-6 w-6" />
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-[#B91C1C]">
                    Confirm Emergency SOS
                  </p>
                  <h3 className="font-editorial text-xl font-semibold text-[#1C1C19]">
                    Call an Ambulance Now?
                  </h3>
                </div>
              </div>
              <button
                type="button"
                disabled={dispatchingSos}
                onClick={() => setPendingSosConfirm(null)}
                className="cursor-pointer rounded-lg p-1.5 text-[#4E444B] hover:bg-[#F0EDE8]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5 rounded-xl border border-[#B91C1C]/25 bg-[#FCF9F4] p-4 text-xs text-[#1C1C19]">
              <p>
                <span className="font-semibold text-[#4E444B]">Emergency:</span>{' '}
                <strong>{pendingSosConfirm.reason}</strong>
              </p>
              <p>
                <span className="font-semibold text-[#4E444B]">Your Home / Pickup Location:</span>{' '}
                <strong>{location.landmark}</strong>{' '}
                <span className="font-mono text-[#4E444B]">
                  ({location.lat.toFixed(5)}, {location.lng.toFixed(5)})
                </span>
              </p>
              {pendingSosConfirm.hospitalName && (
                <p>
                  <span className="font-semibold text-[#4E444B]">Destination Hospital:</span>{' '}
                  <strong>{pendingSosConfirm.hospitalName}</strong>
                </p>
              )}
              <p className="pt-1 text-[11px] leading-relaxed text-[#7F1D1D]">
                Once confirmed, all ambulance drivers will be notified immediately with an emergency alarm and your home location. You can only send one active SOS request at a time.
              </p>
            </div>

            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={dispatchingSos}
                onClick={() => setPendingSosConfirm(null)}
                className="cursor-pointer rounded-xl border border-[#D1C3CB] bg-white px-4 py-2.5 text-sm font-semibold text-[#4E444B] hover:bg-[#F0EDE8] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={dispatchingSos || hasActiveSos}
                onClick={() =>
                  void handleRequestAmbulance(
                    pendingSosConfirm.reason,
                    pendingSosConfirm.destinationHospitalId,
                  )
                }
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-[#B91C1C] px-5 py-2.5 text-sm font-extrabold text-white shadow-sm hover:bg-[#991B1B] disabled:opacity-50"
              >
                <Siren className="h-4 w-4" />
                {dispatchingSos ? 'Alerting Drivers...' : 'Confirm SOS'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function DoctorCard({
  doctor,
  onSelectSlot,
}: {
  doctor: HospitalDoctor;
  onSelectSlot: (slot: DoctorSlot) => void;
}) {
  return (
    <div className="rounded-2xl border border-[#D1C3CB] bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EEDEE7] text-[#32102F]">
            <Stethoscope className="h-5 w-5" />
          </div>
          <div>
            <h4 className="font-sans text-base font-semibold text-[#1C1C19]">{doctor.name}</h4>
            <p className="text-xs text-[#4E444B]">
              <strong className="text-[#32102F]">{doctor.specialty}</strong> · {doctor.qualification}
            </p>
          </div>
        </div>

        <div className="text-right">
          <p className="font-mono text-base font-bold tabular-nums text-[#1C1C19]">
            ₹{doctor.consultationFeeInr}
          </p>
          <p className="text-xs text-[#047857]">{doctor.availableSlotCount} open slots</p>
        </div>
      </div>

      <div className="mt-4 border-t border-[#D1C3CB]/60 pt-3.5">
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#4E444B]">
          Select an appointment time
        </p>
        <div className="flex flex-wrap gap-2">
          {doctor.slots.slice(0, 8).map((slot) => (
            <button
              key={slot.slotStart}
              type="button"
              disabled={!slot.available}
              onClick={() => onSelectSlot(slot)}
              className={`min-h-[38px] rounded-xl border px-3.5 py-1.5 font-mono text-xs font-semibold tabular-nums transition ${
                slot.available
                  ? 'cursor-pointer border-[#D1C3CB] bg-[#FCF9F4] text-[#1C1C19] hover:border-[#32102F] hover:bg-[#32102F] hover:text-white'
                  : 'cursor-not-allowed border-[#E5E2DD] bg-[#F0EDE8] text-[#80747B] line-through'
              }`}
            >
              {slot.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
