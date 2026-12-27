import { useState } from 'react';
import { ArrowRight, Lock, ShieldCheck, UserPlus, X } from 'lucide-react';
import { api } from '../api';
import type { AuthUser, Landmark } from '../types';

type SignInRoleTab = 'patient' | 'doctor' | 'hospital_admin' | 'ambulance_operator';

interface Props {
  landmarks: Landmark[];
  initialRole?: SignInRoleTab;
  onClose: () => void;
  onAuthenticated: (token: string, user: AuthUser) => void;
}

const ROLE_DEFAULTS: Record<SignInRoleTab, { label: string; identifier: string; hint: string }> = {
  patient: {
    label: 'Patient',
    identifier: '+91-99001-12233',
    hint: 'Aarav (+91-99001-12233) or Kavya (+91-98450-55667)',
  },
  doctor: {
    label: 'Doctor',
    identifier: 'doctor@manipal.smartcare.in',
    hint: 'Dr. Ananya Rao · Cardiology (doctor@manipal.smartcare.in)',
  },
  hospital_admin: {
    label: 'Hospital Admin',
    identifier: 'hospital@manipal.smartcare.in',
    hint: 'Manipal (hospital@manipal.smartcare.in) or Fortis (hospital@fortis.smartcare.in)',
  },
  ambulance_operator: {
    label: 'Driver',
    identifier: 'driver1@smartcare.in',
    hint: 'Ramesh ALS-1 (driver1@smartcare.in) or Manjunath ALS-2 (driver2@smartcare.in)',
  },
};

export function PatientAuthModal({
  landmarks,
  initialRole = 'patient',
  onClose,
  onAuthenticated,
}: Props) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [selectedRole, setSelectedRole] = useState<SignInRoleTab>(initialRole);

  // Login fields
  const [identifier, setIdentifier] = useState(ROLE_DEFAULTS[initialRole].identifier);
  const [password, setPassword] = useState('demo1234');
  const [showPassword, setShowPassword] = useState(false);

  // Register fields (Patient Phone Account)
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [landmarkId, setLandmarkId] = useState(landmarks[0]?.id || '');
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');
  const [bloodGroup, setBloodGroup] = useState('O+');
  const [medicalAlerts, setMedicalAlerts] = useState('');
  const [consentGiven, setConsentGiven] = useState(true);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSelectRole = (r: SignInRoleTab) => {
    setSelectedRole(r);
    setIdentifier(ROLE_DEFAULTS[r].identifier);
    setPassword('demo1234');
    setError(null);
  };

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1C19]/50 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#D1C3CB] bg-white p-6 shadow-xl">
        <div className="relative text-center">
          <button
            type="button"
            onClick={onClose}
            className="absolute right-0 top-0 cursor-pointer rounded-lg p-1 text-[#4E444B] hover:bg-[#F0EDE8]"
          >
            <X className="h-5 w-5" />
          </button>
          <p className="text-xs font-semibold text-[#924A31]">Secure Role-Based Access</p>
          <h3 className="mt-1 font-editorial text-2xl font-semibold text-[#1C1C19]">
            Sign in to SmartCare AI
          </h3>
          <p className="mt-1 text-xs text-[#4E444B]">
            Choose your role to open your dedicated workspace.
          </p>
        </div>

        {/* Mode Toggle: Sign In vs Create Patient Account */}
        <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-[#F0EDE8] p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`cursor-pointer rounded-lg py-2 text-xs font-semibold transition ${
              mode === 'login' ? 'bg-white text-[#32102F] shadow-xs' : 'text-[#4E444B]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg py-2 text-xs font-semibold transition ${
              mode === 'register' ? 'bg-white text-[#32102F] shadow-xs' : 'text-[#4E444B]'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            New Patient Account
          </button>
        </div>

        {mode === 'login' ? (
          <form onSubmit={handleLogin} className="mt-5 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#1C1C19]">
                Select Account Role
              </label>
              <div className="grid grid-cols-4 gap-1 rounded-xl border border-[#D1C3CB] bg-[#F0EDE8] p-1">
                {(['patient', 'doctor', 'hospital_admin', 'ambulance_operator'] as SignInRoleTab[]).map(
                  (r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => handleSelectRole(r)}
                      className={`cursor-pointer rounded-lg px-1.5 py-2 text-[11px] font-semibold transition ${
                        selectedRole === r
                          ? 'bg-white text-[#32102F] shadow-xs'
                          : 'text-[#4E444B] hover:text-[#1C1C19]'
                      }`}
                    >
                      {ROLE_DEFAULTS[r].label}
                    </button>
                  ),
                )}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#1C1C19]">
                Mobile Number or Email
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
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-semibold text-[#1C1C19]">Password</label>
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="cursor-pointer text-xs font-semibold text-[#32102F] hover:underline"
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] px-3.5 py-2.5 text-sm text-[#1C1C19] focus:border-[#32102F] focus:bg-white focus:outline-none"
              />
            </div>

            {/* Quick demo hint */}
            <div className="rounded-xl border border-[#D1C3CB]/70 bg-[#FCF9F4] p-3 text-[11px] text-[#4E444B]">
              <p className="font-semibold text-[#1C1C19]">Demo credentials (password: demo1234):</p>
              <p className="mt-0.5">{ROLE_DEFAULTS[selectedRole].hint}</p>
              {selectedRole === 'patient' && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setIdentifier('+91-99001-12233')}
                    className="cursor-pointer rounded-full border border-[#D1C3CB] bg-white px-2.5 py-1 font-semibold text-[#32102F] hover:bg-[#EEDEE7]"
                  >
                    Aarav (Koramangala)
                  </button>
                  <button
                    type="button"
                    onClick={() => setIdentifier('+91-98450-55667')}
                    className="cursor-pointer rounded-full border border-[#D1C3CB] bg-white px-2.5 py-1 font-semibold text-[#32102F] hover:bg-[#EEDEE7]"
                  >
                    Kavya (Indiranagar)
                  </button>
                </div>
              )}
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-[#4E444B]">
              <input
                type="checkbox"
                checked={consentGiven}
                onChange={(e) => setConsentGiven(e.target.checked)}
                className="rounded border-[#D1C3CB] accent-[#32102F]"
              />
              <span>
                I accept the <strong className="text-[#1C1C19]">DPDP Act 2023</strong> data privacy terms.
              </span>
            </label>

            {error && (
              <p className="rounded-xl bg-[#FEE2E2] px-3 py-2 text-xs font-semibold text-[#7F1D1D]">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#32102F] py-2.5 text-sm font-semibold text-white transition hover:bg-[#4A2545] disabled:opacity-50"
            >
              {busy ? 'Signing In...' : `Continue as ${ROLE_DEFAULTS[selectedRole].label}`}
              <ArrowRight className="h-4 w-4" />
            </button>

            <div className="flex items-center justify-between border-t border-[#D1C3CB]/60 pt-3 text-[11px] text-[#4E444B]">
              <span className="font-semibold">AES-256 Encrypted Session</span>
              <span className="font-mono">v1.0 Pilot</span>
            </div>
          </form>
        ) : (
          <form onSubmit={handleRegister} className="mt-4 space-y-3">
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#1C1C19]">Full Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Meera Rao"
                  className="w-full rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] px-3 py-2 text-sm focus:border-[#32102F] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#1C1C19]">Mobile Number *</label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91-98450-11223"
                  className="w-full rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] px-3 py-2 text-sm focus:border-[#32102F] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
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
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#1C1C19]">Password *</label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="Min 4 chars"
                  className="w-full rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] px-3 py-2 text-sm focus:border-[#32102F] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-[#1C1C19]">
                  Saved Home Landmark
                </label>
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
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#1C1C19]">Blood Group</label>
                <select
                  value={bloodGroup}
                  onChange={(e) => setBloodGroup(e.target.value)}
                  className="w-full rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] px-2.5 py-2 text-xs text-[#1C1C19]"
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
                <label className="mb-1 block text-xs font-semibold text-[#1C1C19]">
                  Emergency Contact (ICE)
                </label>
                <input
                  type="text"
                  value={emergencyContactName}
                  onChange={(e) => setEmergencyContactName(e.target.value)}
                  placeholder="Family member name"
                  className="w-full rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#1C1C19]">ICE Phone</label>
                <input
                  type="tel"
                  value={emergencyContactPhone}
                  onChange={(e) => setEmergencyContactPhone(e.target.value)}
                  placeholder="+91-98450-99999"
                  className="w-full rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 flex items-center justify-between text-xs font-semibold text-[#1C1C19]">
                <span>Allergies / Critical Medical Alerts</span>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#047857]">
                  <Lock className="h-3 w-3" /> AES-256 Encrypted
                </span>
              </label>
              <input
                type="text"
                value={medicalAlerts}
                onChange={(e) => setMedicalAlerts(e.target.value)}
                placeholder="e.g., Penicillin allergy, Diabetic"
                className="w-full rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] px-3 py-2 text-sm"
              />
            </div>

            <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-[#D1C3CB] bg-[#FCF9F4] p-3 text-[11px] text-[#4E444B]">
              <input
                type="checkbox"
                checked={consentGiven}
                onChange={(e) => setConsentGiven(e.target.checked)}
                className="mt-0.5 rounded border-[#D1C3CB] accent-[#32102F]"
              />
              <span>
                <ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-[#047857]" />
                <strong>DPDP Act 2023 Consent:</strong> Save my phone number, landmark, and encrypted medical alerts for 1-tap ambulance SOS and faster doctor booking.
              </span>
            </label>

            {error && (
              <p className="rounded-xl bg-[#FEE2E2] px-3 py-2 text-xs font-semibold text-[#7F1D1D]">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#32102F] py-2.5 text-sm font-semibold text-white hover:bg-[#4A2545] disabled:opacity-50"
            >
              {busy ? 'Creating Account...' : 'Create Patient Phone Account'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
