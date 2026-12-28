import { useState } from 'react';
import {
  Ambulance,
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  HeartPulse,
  PhoneCall,
  ShieldCheck,
  Stethoscope,
  UserPlus,
} from 'lucide-react';
import { api } from '../api';
import type { AuthUser, Landmark } from '../types';

export type PortalLoginRole = 'patient' | 'doctor' | 'hospital_admin' | 'ambulance_operator';

interface Props {
  landmarks: Landmark[];
  onAuthenticated: (token: string, user: AuthUser) => void;
}

const ROLE_CARDS: {
  role: PortalLoginRole;
  title: string;
  subtitle: string;
  icon: typeof HeartPulse;
  defaultIdentifier: string;
  demoAccounts: { label: string; identifier: string }[];
}[] = [
  {
    role: 'patient',
    title: 'Patient',
    subtitle: 'Explain symptoms by voice or text, view suggested hospitals, and book a doctor.',
    icon: HeartPulse,
    defaultIdentifier: '+91-99001-12233',
    demoAccounts: [
      { label: 'Aarav Sharma', identifier: '+91-99001-12233' },
      { label: 'Kavya Nair', identifier: '+91-98450-55667' },
    ],
  },
  {
    role: 'doctor',
    title: 'Doctor',
    subtitle: 'View all patients who booked your appointments in chronological order.',
    icon: Stethoscope,
    defaultIdentifier: 'doctor@manipal.smartcare.in',
    demoAccounts: [
      { label: 'Dr. Ananya Rao (Cardiology)', identifier: 'doctor@manipal.smartcare.in' },
      { label: 'Dr. Vikram Deshmukh (Neurology)', identifier: 'neuro@manipal.smartcare.in' },
      { label: 'Dr. Priya Subramanian (General)', identifier: 'doctor@stjohns.smartcare.in' },
    ],
  },
  {
    role: 'hospital_admin',
    title: 'Hospital Admin',
    subtitle: 'Manage doctors, patient records, free ambulances, and emergency dispatch.',
    icon: Building2,
    defaultIdentifier: 'hospital@manipal.smartcare.in',
    demoAccounts: [
      { label: 'Manipal Hospital', identifier: 'hospital@manipal.smartcare.in' },
      { label: 'Fortis Hospital', identifier: 'hospital@fortis.smartcare.in' },
    ],
  },
  {
    role: 'ambulance_operator',
    title: 'Ambulance Driver',
    subtitle: 'Receive instant emergency alarm alerts, view patient home location, and navigate to pickup.',
    icon: Ambulance,
    defaultIdentifier: 'driver1@smartcare.in',
    demoAccounts: [
      { label: 'Ramesh Kumar (#1081)', identifier: 'driver1@smartcare.in' },
      { label: 'Manjunath S. (#2045)', identifier: 'driver2@smartcare.in' },
      { label: 'Imran Pasha (#8832)', identifier: 'driver3@smartcare.in' },
      { label: 'Venkatesh R. (#4410)', identifier: 'driver4@smartcare.in' },
    ],
  },
];

export function LoginPage({ landmarks, onAuthenticated }: Props) {
  const [selectedRole, setSelectedRole] = useState<PortalLoginRole>('patient');
  const [mode, setMode] = useState<'login' | 'register'>('login');

  // Login fields
  const [identifier, setIdentifier] = useState(ROLE_CARDS[0].defaultIdentifier);
  const [password, setPassword] = useState('demo1234');
  const [showPassword, setShowPassword] = useState(false);

  // Patient registration fields
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [landmarkId, setLandmarkId] = useState(landmarks[0]?.id || '');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeConfig = ROLE_CARDS.find((r) => r.role === selectedRole) || ROLE_CARDS[0];

  const handleRoleChange = (role: PortalLoginRole) => {
    setSelectedRole(role);
    const cfg = ROLE_CARDS.find((r) => r.role === role)!;
    setIdentifier(cfg.defaultIdentifier);
    setPassword('demo1234');
    setMode('login');
    setError(null);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.login(identifier.trim(), password);
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed. Please check your credentials.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const lm = landmarks.find((l) => l.id === landmarkId) || landmarks[0];
      const res = await api.registerPatient({
        name,
        phone,
        email,
        password: regPassword,
        savedLandmark: lm?.name || 'Sony World Signal, Koramangala',
        savedLat: lm?.lat ?? 12.9352,
        savedLng: lm?.lng ?? 77.6245,
        consentGiven: true,
      });
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create patient account.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-between bg-[#FCF9F4] text-[#1C1C19]">
      {/* Minimal Top Brand Bar */}
      <header className="border-b border-[#D1C3CB]/80 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#32102F] text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <span className="font-editorial text-xl font-semibold tracking-tight text-[#1C1C19]">
                SmartCare AI
              </span>
              <span className="ml-2 hidden rounded-full bg-[#F0EDE8] px-2.5 py-0.5 text-[11px] font-semibold text-[#4E444B] sm:inline">
                Healthcare Portal
              </span>
            </div>
          </div>

          <a
            href="tel:112"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#B91C1C]/30 bg-[#FEE2E2]/70 px-3.5 py-1.5 text-xs font-semibold text-[#7F1D1D] transition hover:bg-[#FEE2E2]"
          >
            <PhoneCall className="h-3.5 w-3.5" />
            Emergency: 112 / 108
          </a>
        </div>
      </header>

      {/* Main Centered Login Experience */}
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-4 py-10 sm:px-6">
        <div className="text-center">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#924A31]">
            Welcome to SmartCare AI
          </p>
          <h1 className="mt-2 font-editorial text-3xl font-semibold tracking-tight text-[#1C1C19] sm:text-4xl">
            Sign in to your portal
          </h1>
          <p className="mx-auto mt-2 max-w-lg text-sm text-[#4E444B]">
            Choose your role below to continue as a Patient, Doctor, Hospital Admin, or Ambulance Driver.
          </p>
        </div>

        {/* 4 Clean Role Selector Cards */}
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {ROLE_CARDS.map((card) => {
            const Icon = card.icon;
            const active = selectedRole === card.role;
            return (
              <button
                key={card.role}
                type="button"
                onClick={() => handleRoleChange(card.role)}
                className={`flex cursor-pointer flex-col items-start rounded-2xl border p-5 text-left transition ${
                  active
                    ? 'border-[#32102F] bg-white shadow-sm ring-2 ring-[#32102F]/15'
                    : 'border-[#D1C3CB] bg-white/70 hover:border-[#80747B] hover:bg-white'
                }`}
              >
                <div
                  className={`flex h-11 w-11 items-center justify-center rounded-xl transition ${
                    active ? 'bg-[#32102F] text-white' : 'bg-[#F0EDE8] text-[#32102F]'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <h2 className="mt-4 font-editorial text-lg font-semibold text-[#1C1C19]">
                  {card.title}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#4E444B]">{card.subtitle}</p>
              </button>
            );
          })}
        </div>

        {/* Focused Sign-In Card */}
        <div className="mx-auto mt-8 w-full max-w-md rounded-2xl border border-[#D1C3CB] bg-white p-6 shadow-xs sm:p-7">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[#924A31]">{activeConfig.title} Portal</p>
              <h3 className="font-editorial text-2xl font-semibold text-[#1C1C19]">
                {mode === 'login' ? `${activeConfig.title} Login` : 'New Patient Account'}
              </h3>
            </div>
            {selectedRole === 'patient' && (
              <button
                type="button"
                onClick={() => {
                  setMode((m) => (m === 'login' ? 'register' : 'login'));
                  setError(null);
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#D1C3CB] bg-[#FCF9F4] px-3 py-1.5 text-xs font-semibold text-[#32102F] transition hover:bg-[#EEDEE7]"
              >
                {mode === 'login' ? (
                  <>
                    <UserPlus className="h-3.5 w-3.5" />
                    Register
                  </>
                ) : (
                  'Back to Login'
                )}
              </button>
            )}
          </div>

          {mode === 'login' ? (
            <form onSubmit={handleLogin} className="mt-5 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#1C1C19]">
                  {selectedRole === 'patient' ? 'Mobile Number or Email' : 'Work Email'}
                </label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="w-full rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] px-3.5 py-2.5 font-mono text-sm text-[#1C1C19] focus:border-[#32102F] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#1C1C19]">Password</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] px-3.5 py-2.5 pr-10 text-sm text-[#1C1C19] focus:border-[#32102F] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-[#4E444B] hover:text-[#1C1C19]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* Quick Demo Account Selector */}
              <div className="rounded-xl border border-[#D1C3CB]/70 bg-[#FCF9F4] p-3 text-xs text-[#4E444B]">
                <p className="font-semibold text-[#1C1C19]">
                  Quick demo login <span className="font-mono font-normal">(password: demo1234)</span>
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {activeConfig.demoAccounts.map((acc) => (
                    <button
                      key={acc.identifier}
                      type="button"
                      onClick={() => {
                        setIdentifier(acc.identifier);
                        setPassword('demo1234');
                      }}
                      className={`cursor-pointer rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                        identifier === acc.identifier
                          ? 'border-[#32102F] bg-[#EEDEE7] text-[#32102F]'
                          : 'border-[#D1C3CB] bg-white text-[#4E444B] hover:border-[#32102F]'
                      }`}
                    >
                      {acc.label}
                    </button>
                  ))}
                </div>
              </div>

              {error && (
                <p className="rounded-xl bg-[#FEE2E2] px-3.5 py-2.5 text-xs font-semibold text-[#7F1D1D]">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#32102F] py-2.5 text-sm font-semibold text-white transition hover:bg-[#4A2545] disabled:opacity-50"
              >
                {busy ? 'Signing in...' : `Sign In as ${activeConfig.title}`}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="mt-5 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#1C1C19]">Full Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Meera Rao"
                  className="w-full rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] px-3.5 py-2 text-sm focus:border-[#32102F] focus:bg-white focus:outline-none"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#1C1C19]">Mobile *</label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91-98450-11223"
                    className="w-full rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] px-3 py-2 text-sm focus:border-[#32102F] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#1C1C19]">Email *</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="meera@example.com"
                    className="w-full rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] px-3 py-2 text-sm focus:border-[#32102F] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#1C1C19]">Password *</label>
                  <input
                    type="password"
                    required
                    minLength={4}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Min 4 characters"
                    className="w-full rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] px-3 py-2 text-sm focus:border-[#32102F] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#1C1C19]">Area</label>
                  <select
                    value={landmarkId}
                    onChange={(e) => setLandmarkId(e.target.value)}
                    className="w-full rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] px-2.5 py-2 text-xs text-[#1C1C19]"
                  >
                    {landmarks.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {error && (
                <p className="rounded-xl bg-[#FEE2E2] px-3.5 py-2 text-xs font-semibold text-[#7F1D1D]">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#32102F] py-2.5 text-sm font-semibold text-white transition hover:bg-[#4A2545] disabled:opacity-50"
              >
                {busy ? 'Creating Account...' : 'Create Account & Continue'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          )}
        </div>
      </main>

      <footer className="border-t border-[#D1C3CB]/60 py-4 text-center text-xs text-[#4E444B]">
        SmartCare AI · Triage guidance &amp; verified hospital availability · Protected under DPDP Act 2023
      </footer>
    </div>
  );
}
