import { useEffect, useState } from 'react';
import { CalendarDays, LogOut, ShieldCheck, Stethoscope } from 'lucide-react';
import { api } from './api';
import type { AuthUser, Landmark, SupportedLanguage, UserLocation } from './types';
import { LoginPage } from './components/LoginPage';
import { PatientWorkspace } from './components/PatientWorkspace';
import { MyBookings } from './components/MyBookings';
import { DoctorPortal } from './components/DoctorPortal';
import { HospitalDashboard } from './components/HospitalDashboard';
import { AmbulanceConsole } from './components/AmbulanceConsole';

const DEFAULT_LOCATION: UserLocation = {
  lat: 12.9352,
  lng: 77.6245,
  landmark: 'Sony World Signal, Koramangala',
  source: 'landmark',
};

const STORAGE_TOKEN_KEY = 'smartcare_auth_token';

export function App() {
  const [landmarks, setLandmarks] = useState<Landmark[]>([]);
  const [location, setLocation] = useState<UserLocation>(DEFAULT_LOCATION);
  const [language, setLanguage] = useState<SupportedLanguage>('en');

  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [showPatientBookings, setShowPatientBookings] = useState(false);
  const [refreshSignal, setRefreshSignal] = useState(0);

  const applyAuthenticatedSession = (token: string, user: AuthUser) => {
    setAuthToken(token);
    setCurrentUser(user);
    setShowPatientBookings(false);
    try {
      localStorage.setItem(STORAGE_TOKEN_KEY, token);
    } catch {
      // ignore
    }
    if (user.role === 'patient') {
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

  const handleSignOut = () => {
    setCurrentUser(null);
    setAuthToken(null);
    setShowPatientBookings(false);
    try {
      localStorage.removeItem(STORAGE_TOKEN_KEY);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    api
      .getLandmarks()
      .then((res) => setLandmarks(res.landmarks))
      .catch(() => {});

    try {
      const savedToken = localStorage.getItem(STORAGE_TOKEN_KEY);
      if (savedToken) {
        api
          .getMe(savedToken)
          .then((res) => applyAuthenticatedSession(savedToken, res.user))
          .catch(() => localStorage.removeItem(STORAGE_TOKEN_KEY))
          .finally(() => setAuthChecked(true));
      } else {
        setAuthChecked(true);
      }
    } catch {
      setAuthChecked(true);
    }
  }, []);

  useEffect(() => {
    const es = new EventSource('/api/events');
    es.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data) as { type: string };
        if (
          msg.type === 'ambulance_update' ||
          msg.type === 'ambulance_location' ||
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

  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FCF9F4] text-sm text-[#4E444B]">
        Loading SmartCare AI...
      </div>
    );
  }

  // Dedicated Login Page when not signed in
  if (!currentUser || !authToken) {
    return (
      <LoginPage
        landmarks={landmarks}
        onAuthenticated={(tok, usr) => applyAuthenticatedSession(tok, usr)}
      />
    );
  }

  const roleBadgeLabel =
    currentUser.role === 'doctor'
      ? 'Doctor Portal'
      : currentUser.role === 'hospital_admin'
        ? 'Hospital Admin'
        : currentUser.role === 'ambulance_operator'
          ? 'Ambulance Driver'
          : 'Patient Portal';

  return (
    <div className="min-h-screen bg-[#FCF9F4] pb-14 text-[#1C1C19]">
      {/* Clean Minimal Authenticated Header */}
      <header className="border-b border-[#D1C3CB] bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#32102F] text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-editorial text-xl font-semibold tracking-tight text-[#1C1C19]">
                SmartCare AI
              </span>
              <span className="rounded-full bg-[#EEDEE7] px-3 py-0.5 text-xs font-semibold text-[#32102F]">
                {roleBadgeLabel}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {currentUser.role === 'patient' && (
              <button
                type="button"
                onClick={() => setShowPatientBookings((v) => !v)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                  showPatientBookings
                    ? 'border-[#32102F] bg-[#32102F] text-white'
                    : 'border-[#D1C3CB] bg-white text-[#1C1C19] hover:bg-[#F0EDE8]'
                }`}
              >
                {showPatientBookings ? (
                  <>
                    <Stethoscope className="h-3.5 w-3.5" />
                    Back to Symptoms
                  </>
                ) : (
                  <>
                    <CalendarDays className="h-3.5 w-3.5" />
                    My Bookings
                  </>
                )}
              </button>
            )}

            <span className="inline-flex items-center gap-2 rounded-full border border-[#D1C3CB] bg-[#F6F3EE] px-3.5 py-1.5 text-xs font-semibold text-[#1C1C19]">
              <span className="h-2 w-2 rounded-full bg-[#047857]" />
              {currentUser.name}
            </span>

            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#D1C3CB] bg-white px-3.5 py-2 text-xs font-semibold text-[#1C1C19] transition hover:bg-[#F0EDE8]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      {/* Role-Specific Clean Workspace */}
      <main className="mx-auto max-w-6xl px-4 pt-8 sm:px-6">
        {currentUser.role === 'patient' &&
          (showPatientBookings ? (
            <MyBookings
              defaultPhone={currentUser.phone}
              refreshSignal={refreshSignal}
              onCancelled={() => setRefreshSignal((n) => n + 1)}
            />
          ) : (
            <PatientWorkspace
              user={currentUser}
              location={location}
              onLocationChange={setLocation}
              language={language}
              onLanguageChange={setLanguage}
              refreshSignal={refreshSignal}
              onBookingConfirmed={() => setRefreshSignal((n) => n + 1)}
            />
          ))}

        {currentUser.role === 'doctor' && (
          <DoctorPortal
            user={currentUser}
            token={authToken}
            refreshSignal={refreshSignal}
            onDataUpdated={() => setRefreshSignal((n) => n + 1)}
          />
        )}

        {currentUser.role === 'hospital_admin' && (
          <HospitalDashboard
            user={currentUser}
            token={authToken}
            landmarks={landmarks}
            refreshSignal={refreshSignal}
            onDataUpdated={() => setRefreshSignal((n) => n + 1)}
          />
        )}

        {currentUser.role === 'ambulance_operator' && (
          <AmbulanceConsole
            user={currentUser}
            token={authToken}
            refreshSignal={refreshSignal}
            onDataUpdated={() => setRefreshSignal((n) => n + 1)}
          />
        )}
      </main>
    </div>
  );
}

export default App;
