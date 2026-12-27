import { useEffect, useState } from 'react';
import {
  Activity,
  Ambulance,
  Bot,
  Building2,
  CalendarDays,
  ClipboardList,
  HeartPulse,
  Hospital,
  LogIn,
  Shield,
  Siren,
  Smartphone,
  UserCircle2,
  X,
} from 'lucide-react';
import { api } from './api';
import type {
  AmbulanceRequest,
  AuthUser,
  Landmark,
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
import { PatientAuthModal } from './components/PatientAuthModal';
import { PatientPhoneHub } from './components/PatientPhoneHub';
import { AiCareAgent } from './components/AiCareAgent';

type PatientTab = 'ai' | 'triage' | 'hospitals' | 'emergency' | 'bookings';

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

  // Role & Auth state (supports Patient Phone Login persisted on device, Demo Role Switcher, and Staff Sign In)
  const [demoAccounts, setDemoAccounts] = useState<AuthUser[]>([]);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [showPatientAuth, setShowPatientAuth] = useState(false);
  const [showStaffLoginModal, setShowStaffLoginModal] = useState(false);
  const [loginEmail, setLoginEmail] = useState('hospital@manipal.smartcare.in');
  const [loginPassword, setLoginPassword] = useState('demo1234');
  const [loginError, setLoginError] = useState<string | null>(null);

  // Patient journey state
  const [patientTab, setPatientTab] = useState<PatientTab>('ai');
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
      // ignore storage quota errors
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

  // Network online/offline listeners (weak-network resilience)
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

  // Load initial reference data + restore persisted phone session if present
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

  // Real-time SSE subscription for live ambulance tracking, hospital alerts & slot updates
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
    es.onerror = () => {
      // Browser auto-reconnects EventSource
    };
    return () => es.close();
  }, []);

  const switchToGuestPatient = () => {
    clearSession();
  };

  const handleDemoSwitch = async (userId: string) => {
    if (!userId) {
      switchToGuestPatient();
      return;
    }
    const res = await api.demoSwitch(userId);
    applyAuthenticatedSession(res.token, res.user);
  };

  const handleStaffLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    try {
      const res = await api.login(loginEmail, loginPassword);
      applyAuthenticatedSession(res.token, res.user);
      setShowStaffLoginModal(false);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Login failed.');
    }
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

  return (
    <div className="min-h-screen bg-slate-50 pb-12">
      {/* Persistent Static Emergency Banner (always visible, even offline) */}
      <EmergencyBanner
        isOffline={isOffline}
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

      {/* Main Header & Role / Patient Login Controls */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-700 text-white shadow-xs">
              <HeartPulse className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-extrabold tracking-tight text-slate-900">
                  SmartCare AI
                </h1>
                <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-bold text-teal-800 ring-1 ring-teal-200">
                  Bengaluru Pilot
                </span>
              </div>
              <p className="text-xs text-slate-500">
                From symptoms to confirmed care — transparent ranking, atomic booking &amp; ambulance dispatch
              </p>
            </div>
          </div>

          {/* Patient Phone Login + Demo Role Switcher + Staff Sign-In */}
          <div className="flex flex-wrap items-center gap-2">
            {signedInPatient ? (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-900">
                <Smartphone className="h-3.5 w-3.5" />
                {signedInPatient.name}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setShowPatientAuth(true)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-teal-800"
              >
                <Smartphone className="h-3.5 w-3.5" />
                Patient Login
              </button>
            )}

            <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={switchToGuestPatient}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                  activePortalRole === 'patient' && !signedInPatient
                    ? 'bg-teal-700 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-white'
                }`}
              >
                <UserCircle2 className="h-3.5 w-3.5" />
                Guest
              </button>

              <select
                aria-label="Demo Portal Switcher"
                value={currentUser?.id || ''}
                onChange={(e) => handleDemoSwitch(e.target.value)}
                className="cursor-pointer rounded-lg border-0 bg-transparent px-2 py-1.5 text-xs font-semibold text-slate-700 focus:outline-none"
              >
                <option value="">Switch Role (Demo)...</option>
                <optgroup label="Patient Phone Accounts">
                  {demoAccounts
                    .filter((a) => a.role === 'patient')
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        📱 {a.name}
                      </option>
                    ))}
                </optgroup>
                <optgroup label="Hospital Admins">
                  {demoAccounts
                    .filter((a) => a.role === 'hospital_admin')
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        🏥 {a.name}
                      </option>
                    ))}
                </optgroup>
                <optgroup label="Ambulance Operators">
                  {demoAccounts
                    .filter((a) => a.role === 'ambulance_operator')
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        🚑 {a.name}
                      </option>
                    ))}
                </optgroup>
              </select>
            </div>

            <button
              type="button"
              onClick={() => setShowStaffLoginModal(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <LogIn className="h-3.5 w-3.5" />
              Staff Sign In
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-6">
        {activePortalRole === 'hospital_admin' && currentUser && authToken ? (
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
          /* Patient / Caregiver Dual-Path Journey */
          <div className="space-y-5">
            {/* Phone-Ready Patient Hub (1-Tap SOS + Quick Book Doctor + Saved Profile) */}
            <PatientPhoneHub
              patientUser={signedInPatient}
              token={authToken}
              location={location}
              landmarks={landmarks}
              onOpenAuth={() => setShowPatientAuth(true)}
              onLogout={clearSession}
              onProfileUpdated={(tok, usr) => applyAuthenticatedSession(tok, usr)}
              onInstantSosDispatched={(req) => {
                setActiveEmergency(req);
                setPatientTab('emergency');
                setRefreshSignal((n) => n + 1);
              }}
              onQuickBookDoctor={() => setPatientTab('hospitals')}
            />

            {/* Patient Navigation Bar (AI Voice Assistant + Questionnaire + Hospitals + Emergency + Bookings) */}
            <div className="grid gap-3 sm:grid-cols-5">
              <button
                type="button"
                onClick={() => setPatientTab('ai')}
                className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-3.5 text-left transition ${
                  patientTab === 'ai'
                    ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
                    : 'border-indigo-200 bg-indigo-50/60 text-indigo-950 hover:border-indigo-400'
                }`}
              >
                <Bot className="h-5 w-5 shrink-0" />
                <div>
                  <p className="text-sm font-bold">AI Care Agent</p>
                  <p
                    className={`text-[11px] ${
                      patientTab === 'ai' ? 'text-indigo-100' : 'text-indigo-700'
                    }`}
                  >
                    EN · हिन्दी · ಕನ್ನಡ
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPatientTab('triage')}
                className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-3.5 text-left transition ${
                  patientTab === 'triage'
                    ? 'border-teal-600 bg-teal-700 text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-800 hover:border-teal-300'
                }`}
              >
                <ClipboardList className="h-5 w-5 shrink-0" />
                <div>
                  <p className="text-sm font-bold">Symptom Form</p>
                  <p
                    className={`text-[11px] ${
                      patientTab === 'triage' ? 'text-teal-100' : 'text-slate-500'
                    }`}
                  >
                    Fixed rules · &lt;2 min
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPatientTab('hospitals')}
                className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-3.5 text-left transition ${
                  patientTab === 'hospitals'
                    ? 'border-teal-600 bg-teal-700 text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-800 hover:border-teal-300'
                }`}
              >
                <Hospital className="h-5 w-5 shrink-0" />
                <div>
                  <p className="text-sm font-bold">Hospitals &amp; Book</p>
                  <p
                    className={`text-[11px] ${
                      patientTab === 'hospitals' ? 'text-teal-100' : 'text-slate-500'
                    }`}
                  >
                    Open score · 0 clash
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPatientTab('emergency')}
                className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-3.5 text-left transition ${
                  patientTab === 'emergency'
                    ? 'border-red-700 bg-red-700 text-white shadow-sm'
                    : 'border-red-200 bg-red-50/70 text-red-900 hover:border-red-400'
                }`}
              >
                <Siren className="h-5 w-5 shrink-0" />
                <div>
                  <p className="text-sm font-bold">Emergency SOS</p>
                  <p
                    className={`text-[11px] ${
                      patientTab === 'emergency' ? 'text-red-100' : 'text-red-700'
                    }`}
                  >
                    112/108 + ambulance
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPatientTab('bookings')}
                className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-3.5 text-left transition ${
                  patientTab === 'bookings'
                    ? 'border-teal-600 bg-teal-700 text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-800 hover:border-teal-300'
                }`}
              >
                <CalendarDays className="h-5 w-5 shrink-0" />
                <div>
                  <p className="text-sm font-bold">My Bookings</p>
                  <p
                    className={`text-[11px] ${
                      patientTab === 'bookings' ? 'text-teal-100' : 'text-slate-500'
                    }`}
                  >
                    {signedInPatient ? signedInPatient.phone : 'View or cancel slots'}
                  </p>
                </div>
              </button>
            </div>

            {patientTab === 'ai' && (
              <AiCareAgent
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

        {/* Footer Safety & Privacy Notice */}
        <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1">
              <Shield className="h-3.5 w-3.5 text-teal-700" />
              DPDP Act 2023 aligned · Minimal data + AES-256-GCM health notes
            </span>
            <span className="inline-flex items-center gap-1">
              <Activity className="h-3.5 w-3.5 text-teal-700" />
              PostgreSQL partial unique index prevents double-booking
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <Building2 className="h-3.5 w-3.5" /> 6 Pilot Hospitals
            </span>
            <span className="inline-flex items-center gap-1">
              <Ambulance className="h-3.5 w-3.5" /> 4 Dispatch Units
            </span>
          </div>
        </footer>
      </main>

      {/* Patient Phone Login / Register Modal */}
      {showPatientAuth && (
        <PatientAuthModal
          landmarks={landmarks}
          onClose={() => setShowPatientAuth(false)}
          onAuthenticated={(tok, usr) => {
            applyAuthenticatedSession(tok, usr);
            api
              .getDemoAccounts()
              .then((res) => setDemoAccounts(res.accounts))
              .catch(() => {});
          }}
        />
      )}

      {/* Staff Login Modal */}
      {showStaffLoginModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Staff Role Sign-In</h3>
              <button
                type="button"
                onClick={() => setShowStaffLoginModal(false)}
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleStaffLoginSubmit} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Email</label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Password</label>
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>
              <p className="text-[11px] text-slate-500">
                Demo password for all staff accounts: <code>demo1234</code> (e.g.,{' '}
                <code>hospital@fortis.smartcare.in</code> or <code>driver1@smartcare.in</code>)
              </p>
              {loginError && (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                  {loginError}
                </p>
              )}
              <button
                type="submit"
                className="w-full cursor-pointer rounded-xl bg-teal-700 py-2.5 text-sm font-bold text-white hover:bg-teal-800"
              >
                Sign In
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
