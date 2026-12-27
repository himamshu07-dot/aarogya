import { useState } from 'react';
import { Lock, ShieldCheck, Smartphone, UserPlus, X } from 'lucide-react';
import { api } from '../api';
import type { AuthUser, Landmark } from '../types';

interface Props {
  landmarks: Landmark[];
  onClose: () => void;
  onAuthenticated: (token: string, user: AuthUser) => void;
}

export function PatientAuthModal({ landmarks, onClose, onAuthenticated }: Props) {
  const [mode, setMode] = useState<'login' | 'register'>('login');

  // Login fields
  const [identifier, setIdentifier] = useState('+91-99001-12233');
  const [password, setPassword] = useState('demo1234');

  // Register fields
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [landmarkId, setLandmarkId] = useState(landmarks[0]?.id || '');
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');
  const [bloodGroup, setBloodGroup] = useState('O+');
  const [medicalAlerts, setMedicalAlerts] = useState('');
  const [consentGiven, setConsentGiven] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.login(identifier, password);
      onAuthenticated(res.token, res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consentGiven) {
      setError('Please accept the DPDP Act 2023 consent checkbox to save your phone profile.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const lm = landmarks.find((l) => l.id === landmarkId);
      const res = await api.registerPatient({
        name,
        phone,
        email,
        password: regPassword,
        savedLandmark: lm?.name || 'Sony World Signal, Koramangala',
        savedLat: lm?.lat ?? 12.9352,
        savedLng: lm?.lng ?? 77.6245,
        emergencyContactName: emergencyContactName.trim() || undefined,
        emergencyContactPhone: emergencyContactPhone.trim() || undefined,
        bloodGroup: bloodGroup || undefined,
        medicalAlerts: medicalAlerts.trim() || undefined,
        consentGiven: true,
      });
      onAuthenticated(res.token, res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create patient account.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between border-b border-slate-100 pb-3">
          <div>
            <h3 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <Smartphone className="h-5 w-5 text-teal-700" />
              Patient Phone Account
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Stay signed in on your phone for 1-tap ambulance SOS &amp; faster doctor booking
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="mt-3 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`cursor-pointer rounded-lg py-2 text-xs font-bold transition ${
              mode === 'login' ? 'bg-white text-teal-800 shadow-xs' : 'text-slate-600'
            }`}
          >
            Patient Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg py-2 text-xs font-bold transition ${
              mode === 'register' ? 'bg-white text-teal-800 shadow-xs' : 'text-slate-600'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            New Patient Account
          </button>
        </div>

        {mode === 'login' ? (
          <form onSubmit={handleLogin} className="mt-4 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Mobile Number or Email
              </label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="+91-99001-12233 or patient@smartcare.in"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>

            {/* Quick demo patient buttons */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-[11px] text-slate-600">
              <p className="font-semibold text-slate-700">Demo Patient Phone Accounts (pw: demo1234):</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setIdentifier('+91-99001-12233');
                    setPassword('demo1234');
                  }}
                  className="cursor-pointer rounded-lg border border-teal-200 bg-white px-2 py-1 font-semibold text-teal-800 hover:bg-teal-50"
                >
                  Aarav (Koramangala)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIdentifier('+91-98450-55667');
                    setPassword('demo1234');
                  }}
                  className="cursor-pointer rounded-lg border border-teal-200 bg-white px-2 py-1 font-semibold text-teal-800 hover:bg-teal-50"
                >
                  Kavya (Indiranagar)
                </button>
              </div>
            </div>

            {error && (
              <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full cursor-pointer rounded-xl bg-teal-700 py-2.5 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {busy ? 'Signing In...' : 'Sign In & Keep Ready on Phone'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleRegister} className="mt-4 space-y-3">
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Full Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Meera Rao"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Mobile Number *</label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91-98450-11223"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Email *</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="meera@example.com"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Password *</label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="Min 4 chars"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Saved Home Landmark (for 1-Tap SOS)
                </label>
                <select
                  value={landmarkId}
                  onChange={(e) => setLandmarkId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-teal-600 focus:outline-none"
                >
                  {landmarks.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Blood Group</label>
                <select
                  value={bloodGroup}
                  onChange={(e) => setBloodGroup(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-teal-600 focus:outline-none"
                >
                  {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Emergency Contact (ICE)
                </label>
                <input
                  type="text"
                  value={emergencyContactName}
                  onChange={(e) => setEmergencyContactName(e.target.value)}
                  placeholder="Family member name"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">ICE Phone</label>
                <input
                  type="tel"
                  value={emergencyContactPhone}
                  onChange={(e) => setEmergencyContactPhone(e.target.value)}
                  placeholder="+91-98450-99999"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-700">
                <span>Allergies / Critical Medical Alerts (Optional)</span>
                <span className="inline-flex items-center gap-1 text-[11px] font-normal text-teal-700">
                  <Lock className="h-3 w-3" /> AES-256 encrypted
                </span>
              </label>
              <input
                type="text"
                value={medicalAlerts}
                onChange={(e) => setMedicalAlerts(e.target.value)}
                placeholder="e.g., Penicillin allergy, Diabetic"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>

            <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-[11px] text-slate-700">
              <input
                type="checkbox"
                checked={consentGiven}
                onChange={(e) => setConsentGiven(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-teal-700"
              />
              <span>
                <ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-teal-700" />
                <strong>DPDP Act 2023 Consent:</strong> Save my phone number, home landmark, and encrypted medical alerts so I can trigger 1-tap ambulance SOS and book doctors faster.
              </span>
            </label>

            {error && (
              <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full cursor-pointer rounded-xl bg-teal-700 py-2.5 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {busy ? 'Creating Account...' : 'Create Phone Account & Sign In'}
            </button>
          </form>
        )}

        <p className="mt-3 text-center text-[11px] text-slate-500">
          Reminder: Emergency ambulance dispatch &amp; 112/108 NEVER require an account.
        </p>
      </div>
    </div>
  );
}
