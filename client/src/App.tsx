import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bot,
  CalendarDays,
  ClipboardList,
  Hospital,
  Info,
  LogOut,
  Mic,
  ShieldCheck,
  Siren,
} from 'lucide-react';
import { api } from './api';
import type {
  AmbulanceRequest,
  AuthUser,
  Landmark,
  SupportedLanguage,
  TriageResult,
  UserLocation,
} from './types';
import { EmergencyBanner } from './components/EmergencyBanner';
import { TriageFlow } from './components/TriageFlow';
import { HospitalExplorer } from './components/HospitalExplorer';
import { EmergencyFlow } from './components/EmergencyFlow';
import { MyBookings } from './components/MyBookings';
import { HospitalDashboard } from './components/HospitalDashboard';
import { AmbulanceConsole } from './components/AmbulanceConsole';
import { DoctorPortal } from './components/DoctorPortal';
import { PatientAuthModal } from './components/PatientAuthModal';
import { PatientPhoneHub } from './components/PatientPhoneHub';
import { AiCareAgent } from './components/AiCareAgent';

type PatientTab = 'hub' | 'ai' | 'triage' | 'hospitals' | 'emergency' | 'bookings';

const DEFAULT_LOCATION: UserLocation = {
  lat: 12.9352,
  lng: 77.6245,
  landmark: 'Sony World Signal, Koramangala',
  source: 'landmark',
};

const STORAGE_TOKEN_KEY = 'smartcare_auth_token';

export function App() {
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [landmarks, setLandmarks] = useState<Landmark[]>([]);
  const [location, setLocation] = useState<UserLocation>(DEFAULT_LOCATION);
  const [language, setLanguage] = useState<SupportedLanguage>('en');

  // Role & Auth state
  const [demoAccounts, setDemoAccounts] = useState<AuthUser[]>([]);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authInitialRole, setAuthInitialRole] = useState<
    'patient' | 'doctor' | 'hospital_admin' | 'ambulance_operator'
  >('patient');

  // Patient journey state
  const [patientTab, setPatientTab] = useState<PatientTab>('hub');
  const [suggestedSpecialty, setSuggestedSpecialty] = useState<string>('');
  const [triageLogId, setTriageLogId] = useState<string | undefined>(undefined);
  const [emergencyReason, setEmergencyReason] = useState<string | null>(null);
  const [activeEmergency, setActiveEmergency] = useState<AmbulanceRequest | null>(null);
  const [lastBookedPhone, setLastBookedPhone] = useState('+91-99001-12233');
  const [refreshSignal, setRefreshSignal] = useState(0);

  const applyAuthenticatedSession = (token: string, user: AuthUser) => {
    setAuthToken(token);
    setCurrentUser(user);
    try {
      localStorage.setItem(STORAGE_TOKEN_KEY, token);
    } catch {
      // ignore
    }
    if (user.role === 'patient') {
      if (user.phone) setLastBookedPhone(user.phone);
      const prof = user.patientProfile;
      if (prof?.savedLat && prof?.savedLng && prof?.savedLandmark) {
        setLocation({
          lat: prof.savedLat,
          lng: prof.savedLng,
          landmark: prof.savedLandmark,
          source: 'landmark',
        });
      }
    }
  };

  const clearSession = () => {
    setCurrentUser(null);
    setAuthToken(null);
    try {
      localStorage.removeItem(STORAGE_TOKEN_KEY);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    const goOffline = () => setIsOffline(true);
    const goOnline = () => setIsOffline(false);
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, []);

  useEffect(() => {
    api
      .getLandmarks()
      .then((res) => setLandmarks(res.landmarks))
      .catch(() => setIsOffline(true));
    api
      .getDemoAccounts()
      .then((res) => setDemoAccounts(res.accounts))
      .catch(() => {});

    try {
      const savedToken = localStorage.getItem(STORAGE_TOKEN_KEY);
      if (savedToken) {
        api
          .getMe(savedToken)
          .then((res) => applyAuthenticatedSession(savedToken, res.user))
          .catch(() => localStorage.removeItem(STORAGE_TOKEN_KEY));
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const es = new EventSource('/api/events');
    es.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data) as { type: string; payload?: unknown };
        if (msg.type === 'ambulance_update' && msg.payload) {
          const updated = msg.payload as AmbulanceRequest;
          setActiveEmergency((prev) => (prev && prev.id === updated.id ? updated : prev));
          setRefreshSignal((n) => n + 1);
        } else if (
          msg.type === 'hospital_alert' ||
          msg.type === 'appointment_update' ||
          msg.type === 'availability_update'
        ) {
          setRefreshSignal((n) => n + 1);
        }
      } catch {
        // ignore keep-alive
      }
    };
    return () => es.close();
  }, []);

  const handleQuickRoleSwitch = async (
    targetRole: 'patient' | 'doctor' | 'hospital_admin' | 'ambulance_operator',
  ) => {
    if (targetRole === 'patient') {
      if (currentUser?.role !== 'patient') {
        const defaultPatient = demoAccounts.find((a) => a.id === 'user-patient-1');
        if (defaultPatient) {
          const res = await api.demoSwitch(defaultPatient.id);
          applyAuthenticatedSession(res.token, res.user);
        } else {
          clearSession();
        }
      }
      return;
    }
    const account = demoAccounts.find((a) => a.role === targetRole);
    if (account) {
      const res = await api.demoSwitch(account.id);
      applyAuthenticatedSession(res.token, res.user);
    } else {
      setAuthInitialRole(targetRole);
      setShowAuthModal(true);
    }
  };

  const handleDemoAccountSelect = async (userId: string) => {
    if (!userId) {
      clearSession();
      return;
    }
    const res = await api.demoSwitch(userId);
    applyAuthenticatedSession(res.token, res.user);
  };

  const handleEmergencyTriggered = (reason: string) => {
    if (currentUser && currentUser.role !== 'patient') {
      clearSession();
    }
    setEmergencyReason(reason);
    setPatientTab('emergency');
  };

  const handleRoutineRecommendation = (res: TriageResult) => {
    setSuggestedSpecialty(res.suggestedSpecialty);
    setTriageLogId(res.triageLogId);
    setPatientTab('hospitals');
  };

  const activePortalRole = currentUser?.role || 'patient';
  const signedInPatient = currentUser?.role === 'patient' ? currentUser : null;

  const portalBadgeLabel =
    activePortalRole === 'doctor'
      ? 'Doctor Portal'
      : activePortalRole === 'hospital_admin'
        ? 'Hospital Admin'
        : activePortalRole === 'ambulance_operator'
          ? 'Ambulance Driver'
          : 'Bengaluru Pilot';

  return (
    <div className="min-h-screen bg-[#FCF9F4] pb-20 text-[#1C1C19] sm:pb-12">
      {/* Persistent Static Crimson Emergency Bar */}
      <EmergencyBanner
        isOffline={isOffline}
        compact={activePortalRole !== 'patient'}
        hasActiveEmergency={Boolean(
          activeEmergency &&
            activeEmergency.status !== 'cancelled' &&
            activeEmergency.status !== 'arrived',
        )}
        onOpenEmergency={() => {
          if (currentUser && currentUser.role !== 'patient') {
            clearSession();
          }
          setPatientTab('emergency');
        }}
      />

      {/* Warm Editorial Alabaster Header */}
      <header className="border-b border-[#D1C3CB] bg-white">
        <div className="mx-auto flex max-w-[1160px] flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          {/* Brand Mark */}
          <button
            type="button"
            onClick={() => {
              if (activePortalRole === 'patient') setPatientTab('hub');
            }}
            className="flex cursor-pointer items-center gap-2.5 text-left"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#32102F] text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-editorial text-xl font-semibold tracking-tight text-[#1C1C19]">
                SmartCare AI
              </span>
              <span
                className={`rounded-full px-3 py-0.5 text-xs font-semibold ${
                  activePortalRole === 'patient'
                    ? 'bg-[#F0EDE8] text-[#4E444B]'
                    : 'bg-[#EEDEE7] text-[#32102F]'
                }`}
              >
                {portalBadgeLabel}
              </span>
            </div>
          </button>

          {/* Right Controls: Language Pill + Account Pill + Sign In / Out */}
          <div className="flex flex-wrap items-center gap-2.5">
            {activePortalRole === 'patient' && (
              <div className="inline-flex items-center rounded-full border border-[#D1C3CB] bg-[#F6F3EE] p-1">
                {(['en', 'hi', 'kn'] as SupportedLanguage[]).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setLanguage(code)}
                    className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition ${
                      language === code
                        ? 'bg-[#32102F] text-white'
                        : 'text-[#4E444B] hover:text-[#1C1C19]'
                    }`}
                  >
                    {code === 'en' ? 'English' : code === 'hi' ? 'हिन्दी' : 'ಕನ್ನಡ'}
                  </button>
                ))}
              </div>
            )}

            {currentUser ? (
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-2 rounded-full border border-[#D1C3CB] bg-[#F6F3EE] px-3.5 py-1.5 font-mono text-xs font-medium text-[#1C1C19]">
                  <span className="h-2 w-2 rounded-full bg-[#047857]" />
                  {signedInPatient ? signedInPatient.phone : currentUser.name}
                </span>
                <button
                  type="button"
                  onClick={clearSession}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#D1C3CB] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C1C19] transition hover:bg-[#F0EDE8]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAuthInitialRole('patient');
                    setShowAuthModal(true);
                  }}
                  className="cursor-pointer rounded-xl bg-[#32102F] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#4A2545]"
                >
                  Patient Login
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthInitialRole('hospital_admin');
                    setShowAuthModal(true);
                  }}
                  className="cursor-pointer rounded-xl border border-[#D1C3CB] bg-white px-3.5 py-2 text-xs font-semibold text-[#1C1C19] transition hover:bg-[#F0EDE8]"
                >
                  Staff Sign In
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1160px] px-4 pt-8 sm:px-6">
        {/* Global Active View Role Switcher Bar (Patient | Doctor | Hospital Admin | Driver) */}
        <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
          {activePortalRole === 'patient' ? (
            <div>
              <p className="text-xs font-semibold text-[#924A31]">
                Patient Care Hub · {location.landmark}
              </p>
              <h1 className="mt-1 font-editorial text-3xl font-semibold leading-tight tracking-tight text-[#1C1C19] sm:text-4xl">
                Calm, verified care when
                <br className="hidden sm:inline" /> every minute matters.
              </h1>
              <p className="mt-2 max-w-xl text-sm text-[#4E444B]">
                Your medical ID is ready for one-tap ambulance dispatch, multilingual AI triage, and transparent hospital booking with zero paid placements.
              </p>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-[#4E444B]">Switch Demo Account:</span>
              <select
                aria-label="Demo Account Switcher"
                value={currentUser?.id || ''}
                onChange={(e) => handleDemoAccountSelect(e.target.value)}
                className="cursor-pointer rounded-xl border border-[#D1C3CB] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C1C19] focus:border-[#32102F] focus:outline-none"
              >
                <option value="">Guest Patient</option>
                {demoAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.role === 'patient'
                      ? '📱'
                      : a.role === 'doctor'
                        ? '🩺'
                        : a.role === 'hospital_admin'
                          ? '🏥'
                          : '🚑'}{' '}
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Segmented Active View Switcher */}
          <div>
            <p className="mb-1 text-[11px] font-semibold text-[#4E444B]">Active View</p>
            <div className="inline-flex rounded-xl border border-[#D1C3CB] bg-[#F0EDE8] p-1">
              {(
                [
                  { role: 'patient', label: 'Patient' },
                  { role: 'doctor', label: 'Doctor' },
                  { role: 'hospital_admin', label: 'Hospital Admin' },
                  { role: 'ambulance_operator', label: 'Driver' },
                ] as const
              ).map((item) => (
                <button
                  key={item.role}
                  type="button"
                  onClick={() => handleQuickRoleSwitch(item.role)}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    activePortalRole === item.role
                      ? 'bg-white text-[#32102F] shadow-xs'
                      : 'text-[#4E444B] hover:text-[#1C1C19]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Role-Specific Workspace */}
        {activePortalRole === 'doctor' && currentUser && authToken ? (
          <DoctorPortal
            user={currentUser}
            token={authToken}
            refreshSignal={refreshSignal}
            onDataUpdated={() => setRefreshSignal((n) => n + 1)}
          />
        ) : activePortalRole === 'hospital_admin' && currentUser && authToken ? (
          <HospitalDashboard
            user={currentUser}
            token={authToken}
            refreshSignal={refreshSignal}
            onDataUpdated={() => setRefreshSignal((n) => n + 1)}
          />
        ) : activePortalRole === 'ambulance_operator' && currentUser && authToken ? (
          <AmbulanceConsole
            user={currentUser}
            token={authToken}
            refreshSignal={refreshSignal}
            onDataUpdated={() => setRefreshSignal((n) => n + 1)}
          />
        ) : (
          /* Patient Care Workspace */
          <div className="space-y-8">
            {/* Medical ID Wallet + Immediate Emergency Action Panel */}
            <PatientPhoneHub
              patientUser={signedInPatient}
              token={authToken}
              location={location}
              landmarks={landmarks}
              onOpenAuth={() => {
                setAuthInitialRole('patient');
                setShowAuthModal(true);
              }}
              onLogout={clearSession}
              onProfileUpdated={(tok, usr) => applyAuthenticatedSession(tok, usr)}
              onInstantSosDispatched={(req) => {
                setActiveEmergency(req);
                setPatientTab('emergency');
                setRefreshSignal((n) => n + 1);
              }}
              onQuickBookDoctor={() => setPatientTab('hospitals')}
            />

            {/* Clean Editorial Navigation Tabs */}
            <div className="flex flex-wrap items-center gap-2 border-b border-[#D1C3CB] pb-3">
              {(
                [
                  { id: 'hub', label: 'Care Pathways', icon: ShieldCheck },
                  { id: 'ai', label: 'AI Care Agent (EN · हिन्दी · ಕನ್ನಡ)', icon: Bot },
                  { id: 'triage', label: 'Symptom Form', icon: ClipboardList },
                  { id: 'hospitals', label: 'Hospitals & Book', icon: Hospital },
                  { id: 'emergency', label: 'Emergency SOS', icon: Siren },
                  { id: 'bookings', label: 'My Bookings', icon: CalendarDays },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = patientTab === tab.id;
                const isSos = tab.id === 'emergency';
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setPatientTab(tab.id)}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition ${
                      active
                        ? isSos
                          ? 'bg-[#B91C1C] text-white'
                          : 'bg-[#32102F] text-white'
                        : isSos
                          ? 'border border-[#B91C1C]/40 bg-[#FEE2E2]/60 text-[#7F1D1D] hover:bg-[#FEE2E2]'
                          : 'border border-[#D1C3CB] bg-white text-[#4E444B] hover:bg-[#F0EDE8] hover:text-[#1C1C19]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Care Pathways Overview (Stitch Screen 2a Bottom 3 Cards) */}
            {patientTab === 'hub' && (
              <section className="space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="font-editorial text-2xl font-semibold text-[#1C1C19]">
                    Care pathways
                  </h2>
                  <p className="text-xs text-[#4E444B]">
                    Choose guided symptom triage, transparent hospital ranking, or active bookings.
                  </p>
                </div>

                <div className="grid gap-5 md:grid-cols-3">
                  {/* Pathway 1: AI Care Agent */}
                  <div className="flex flex-col justify-between rounded-2xl border border-[#D1C3CB] bg-white p-6">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEDEE7] text-[#32102F]">
                          <Mic className="h-4 w-4" />
                        </div>
                        <span className="rounded-full bg-[#F0EDE8] px-3 py-1 text-[11px] font-semibold text-[#4E444B]">
                          Gemini 2.5 Flash
                        </span>
                      </div>
                      <h3 className="mt-4 font-sans text-base font-semibold text-[#1C1C19]">
                        AI Care Agent
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#4E444B]">
                        Describe symptoms by voice or text in English, हिन्दी, or ಕನ್ನಡ. Screens for red flags first and recommends verified doctors.
                      </p>
                    </div>
                    <div className="mt-6 flex items-center justify-between border-t border-[#D1C3CB]/60 pt-4">
                      <span className="font-mono text-[11px] text-[#4E444B]">Eval 100% (34 cases)</span>
                      <button
                        type="button"
                        onClick={() => setPatientTab('ai')}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#32102F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4A2545]"
                      >
                        <Mic className="h-3.5 w-3.5" />
                        Start Triage
                      </button>
                    </div>
                  </div>

                  {/* Pathway 2: Ranked Hospitals */}
                  <div className="flex flex-col justify-between rounded-2xl border border-[#D1C3CB] bg-white p-6">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFDBD0] text-[#74331C]">
                          <Hospital className="h-4 w-4" />
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-semibold text-[#065F46]">
                          <ShieldCheck className="h-3 w-3" /> Zero Paid Placement
                        </span>
                      </div>
                      <h3 className="mt-4 font-sans text-base font-semibold text-[#1C1C19]">
                        Ranked Hospitals
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#4E444B]">
                        Bengaluru pilot hospitals ranked strictly by 50% Specialty, 30% Proximity, and 20% Live Doctor Availability.
                      </p>
                    </div>
                    <div className="mt-6 flex items-center justify-between border-t border-[#D1C3CB]/60 pt-4">
                      <span className="font-mono text-[11px] text-[#047857]">Fresh live slots</span>
                      <button
                        type="button"
                        onClick={() => setPatientTab('hospitals')}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#D1C3CB] bg-white px-4 py-2 text-xs font-semibold text-[#1C1C19] hover:bg-[#F0EDE8]"
                      >
                        Explore Hospitals
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Pathway 3: Bookings & Fixed Triage */}
                  <div className="flex flex-col justify-between rounded-2xl border border-[#D1C3CB] bg-white p-6">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#D2EBAE] text-[#23360A]">
                          <CalendarDays className="h-4 w-4" />
                        </div>
                        <span className="rounded-full bg-[#ECFDF5] px-3 py-1 text-[11px] font-semibold text-[#065F46]">
                          Atomic DB Lock
                        </span>
                      </div>
                      <h3 className="mt-4 font-sans text-base font-semibold text-[#1C1C19]">
                        Bookings &amp; Symptom Form
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#4E444B]">
                        Manage your confirmed doctor slots (zero double-booking) or run the deterministic 2-minute red-flag symptom checklist.
                      </p>
                    </div>
                    <div className="mt-6 flex items-center justify-between gap-2 border-t border-[#D1C3CB]/60 pt-4">
                      <button
                        type="button"
                        onClick={() => setPatientTab('triage')}
                        className="cursor-pointer text-xs font-semibold text-[#924A31] hover:underline"
                      >
                        Symptom Form
                      </button>
                      <button
                        type="button"
                        onClick={() => setPatientTab('bookings')}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#D1C3CB] bg-white px-4 py-2 text-xs font-semibold text-[#1C1C19] hover:bg-[#F0EDE8]"
                      >
                        Manage Booking
                      </button>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {patientTab === 'ai' && (
              <AiCareAgent
                language={language}
                onLanguageChange={setLanguage}
                location={location}
                onSelectHospitalSpecialty={(spec, logId) => {
                  setSuggestedSpecialty(spec);
                  if (logId) setTriageLogId(logId);
                  setPatientTab('hospitals');
                }}
                onTriggerEmergency={handleEmergencyTriggered}
              />
            )}

            {patientTab === 'triage' && (
              <TriageFlow
                onEmergencyTriggered={handleEmergencyTriggered}
                onRoutineRecommendation={handleRoutineRecommendation}
              />
            )}

            {patientTab === 'hospitals' && (
              <HospitalExplorer
                initialSpecialty={suggestedSpecialty}
                triageLogId={triageLogId}
                defaultPatientName={signedInPatient?.name}
                defaultPatientPhone={signedInPatient?.phone}
                iceContactName={signedInPatient?.patientProfile?.emergencyContactName}
                iceContactPhone={signedInPatient?.patientProfile?.emergencyContactPhone}
                location={location}
                landmarks={landmarks}
                onLocationChange={setLocation}
                refreshSignal={refreshSignal}
                onBookingConfirmed={(b) => {
                  setLastBookedPhone(b.patientPhone);
                  setRefreshSignal((n) => n + 1);
                }}
              />
            )}

            {patientTab === 'emergency' && (
              <EmergencyFlow
                initialReason={emergencyReason}
                defaultCallerName={signedInPatient?.name}
                defaultCallerPhone={signedInPatient?.phone}
                location={location}
                landmarks={landmarks}
                onLocationChange={setLocation}
                activeRequest={activeEmergency}
                onRequestChange={(req) => {
                  setActiveEmergency(req);
                  setRefreshSignal((n) => n + 1);
                }}
              />
            )}

            {patientTab === 'bookings' && (
              <MyBookings
                defaultPhone={signedInPatient?.phone || lastBookedPhone}
                refreshSignal={refreshSignal}
                onCancelled={() => setRefreshSignal((n) => n + 1)}
              />
            )}
          </div>
        )}

        {/* Editorial Footer (from Stitch Design System) */}
        <footer className="mt-12 flex flex-wrap items-center justify-between gap-3 border-t border-[#D1C3CB] pt-5 text-xs text-[#4E444B]">
          <div className="flex items-start gap-2">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#924A31]" />
            <p>
              SmartCare AI provides triage guidance and verified hospital availability, not a medical diagnosis. All patient data is protected under DPDP Act 2023 consent.
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-[#4E444B]">
            Ranking: 0.5 / 0.3 / 0.2
          </span>
        </footer>
      </main>

      {/* Mobile Bottom App Navigation Bar (Patient View) */}
      {activePortalRole === 'patient' && (
        <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-[#D1C3CB] bg-white/95 backdrop-blur-md sm:hidden">
          <div className="grid grid-cols-4 gap-1 px-2 py-2 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setPatientTab('ai')}
              className={`flex flex-col items-center gap-0.5 rounded-xl py-1 ${
                patientTab === 'ai' ? 'text-[#32102F]' : 'text-[#4E444B]'
              }`}
            >
              <Bot className="h-4 w-4" />
              AI Agent
            </button>
            <button
              type="button"
              onClick={() => setPatientTab('hospitals')}
              className={`flex flex-col items-center gap-0.5 rounded-xl py-1 ${
                patientTab === 'hospitals' ? 'text-[#32102F]' : 'text-[#4E444B]'
              }`}
            >
              <Hospital className="h-4 w-4" />
              Hospitals
            </button>
            <button
              type="button"
              onClick={() => setPatientTab('emergency')}
              className="flex flex-col items-center gap-0.5 rounded-xl bg-[#B91C1C] py-1 text-white"
            >
              <Siren className="h-4 w-4" />
              SOS
            </button>
            <button
              type="button"
              onClick={() => setPatientTab('bookings')}
              className={`flex flex-col items-center gap-0.5 rounded-xl py-1 ${
                patientTab === 'bookings' ? 'text-[#32102F]' : 'text-[#4E444B]'
              }`}
            >
              <CalendarDays className="h-4 w-4" />
              Bookings
            </button>
          </div>
        </nav>
      )}

      {/* Unified Warm Editorial Role-Based Sign-In / Patient Registration Modal */}
      {showAuthModal && (
        <PatientAuthModal
          landmarks={landmarks}
          initialRole={authInitialRole}
          onClose={() => setShowAuthModal(false)}
          onAuthenticated={(tok, usr) => {
            applyAuthenticatedSession(tok, usr);
            api
              .getDemoAccounts()
              .then((res) => setDemoAccounts(res.accounts))
              .catch(() => {});
          }}
        />
      )}
    </div>
  );
}

export default App;
