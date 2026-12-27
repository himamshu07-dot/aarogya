import { useState } from 'react';
import {
  Ambulance,
  CalendarCheck2,
  Edit3,
  Lock,
  LogOut,
  PhoneCall,
  Save,
  Smartphone,
  UserCheck,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { AmbulanceRequest, AuthUser, Landmark, UserLocation } from '../types';

interface Props {
  patientUser: AuthUser | null;
  token: string | null;
  location: UserLocation;
  landmarks: Landmark[];
  onOpenAuth: () => void;
  onLogout: () => void;
  onProfileUpdated: (token: string, user: AuthUser) => void;
  onInstantSosDispatched: (req: AmbulanceRequest) => void;
  onQuickBookDoctor: () => void;
}

export function PatientPhoneHub({
  patientUser,
  token,
  location,
  landmarks,
  onOpenAuth,
  onLogout,
  onProfileUpdated,
  onInstantSosDispatched,
  onQuickBookDoctor,
}: Props) {
  const [dispatching, setDispatching] = useState(false);
  const [sosError, setSosError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const profile = patientUser?.patientProfile;
  const [editLandmark, setEditLandmark] = useState(profile?.savedLandmark || location.landmark);
  const [editIceName, setEditIceName] = useState(profile?.emergencyContactName || '');
  const [editIcePhone, setEditIcePhone] = useState(profile?.emergencyContactPhone || '');
  const [editBlood, setEditBlood] = useState(profile?.bloodGroup || 'O+');
  const [editAlerts, setEditAlerts] = useState(profile?.medicalAlerts || '');
  const [saving, setSaving] = useState(false);

  const handleInstantOneTapSos = async () => {
    setDispatching(true);
    setSosError(null);
    try {
      const pickupLat = location.source === 'gps' ? location.lat : profile?.savedLat ?? location.lat;
      const pickupLng = location.source === 'gps' ? location.lng : profile?.savedLng ?? location.lng;
      const pickupLandmark =
        location.source === 'gps'
          ? location.landmark
          : profile?.savedLandmark || location.landmark;

      const alertPieces = [
        patientUser ? '1-Tap Phone SOS' : '1-Tap Guest SOS',
        profile?.bloodGroup ? `Blood: ${profile.bloodGroup}` : null,
        profile?.medicalAlerts ? `Alert: ${profile.medicalAlerts}` : null,
      ].filter(Boolean);

      const res = await api.createAmbulanceRequest({
        pickupLat,
        pickupLng,
        pickupLandmark,
        callerName: patientUser?.name,
        callerPhone: patientUser?.phone,
        redFlagReason: alertPieces.join(' · '),
      });
      onInstantSosDispatched(res.request);
    } catch (err) {
      setSosError(
        err instanceof Error
          ? `${err.message} — Call 112 or 108 immediately!`
          : 'Network issue — Call 112 or 108 immediately!',
      );
    } finally {
      setDispatching(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSaving(true);
    try {
      const matchedLm = landmarks.find((l) => l.name === editLandmark);
      const res = await api.updatePatientProfile(token, {
        savedLandmark: editLandmark,
        savedLat: matchedLm?.lat,
        savedLng: matchedLm?.lng,
        emergencyContactName: editIceName.trim() || null,
        emergencyContactPhone: editIcePhone.trim() || null,
        bloodGroup: editBlood || null,
        medicalAlerts: editAlerts.trim() || null,
      });
      onProfileUpdated(res.token, res.user);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const alertTags = (profile?.medicalAlerts || '')
    .split(/[·,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left Card: Warm Editorial Medical ID Wallet */}
      <div className="flex flex-col justify-between rounded-2xl border border-[#D1C3CB] bg-white p-6 lg:col-span-7">
        {patientUser && patientUser.role === 'patient' ? (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#D1C3CB]/60 pb-5">
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#EEDEE7] text-[#32102F]">
                  <UserCheck className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-editorial text-xl font-semibold text-[#1C1C19]">
                    {patientUser.name}
                  </h3>
                  <p className="mt-0.5 font-mono text-xs tabular-nums text-[#4E444B]">
                    {patientUser.phone}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {profile?.bloodGroup && (
                  <span className="rounded-full bg-[#EEDEE7] px-3 py-1 text-xs font-semibold text-[#32102F]">
                    Blood {profile.bloodGroup}
                  </span>
                )}
                <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-3 py-1 text-xs font-semibold text-[#065F46]">
                  <Lock className="h-3 w-3" /> AES-256 Protected
                </span>
              </div>
            </div>

            <div className="grid gap-5 py-5 sm:grid-cols-2">
              <div>
                <p className="text-xs font-semibold text-[#4E444B]">Saved Home Landmark</p>
                <p className="mt-1 text-sm font-medium text-[#1C1C19]">
                  {profile?.savedLandmark || location.landmark}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-[#4E444B]">Emergency Contact (ICE)</p>
                <p className="mt-1 text-sm font-medium text-[#1C1C19]">
                  {profile?.emergencyContactName
                    ? `${profile.emergencyContactName} · ${profile.emergencyContactPhone || ''}`
                    : 'Not added yet — click Edit Medical ID'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#D1C3CB]/60 pt-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-[#4E444B]">Medical Alerts:</span>
                {alertTags.length > 0 ? (
                  alertTags.map((tag, i) => (
                    <span
                      key={tag}
                      className={`rounded-full px-3 py-0.5 text-xs font-semibold ${
                        i === 0
                          ? 'bg-[#FEF3C7] text-[#78350F]'
                          : 'bg-[#F0EDE8] text-[#1C1C19]'
                      }`}
                    >
                      {tag}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-[#4E444B]">None saved</span>
                )}
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setEditLandmark(profile?.savedLandmark || location.landmark);
                    setEditIceName(profile?.emergencyContactName || '');
                    setEditIcePhone(profile?.emergencyContactPhone || '');
                    setEditBlood(profile?.bloodGroup || 'O+');
                    setEditAlerts(profile?.medicalAlerts || '');
                    setEditing((v) => !v);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-[#32102F] hover:underline"
                >
                  {editing ? <X className="h-3.5 w-3.5" /> : <Edit3 className="h-3.5 w-3.5" />}
                  {editing ? 'Close' : 'Edit Medical ID'}
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-[#4E444B] hover:text-[#B91C1C]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              </div>
            </div>

            {editing && (
              <form
                onSubmit={handleSaveProfile}
                className="mt-4 space-y-3 rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] p-4"
              >
                <p className="text-xs font-semibold text-[#32102F]">
                  Update Saved Phone Medical ID
                </p>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#4E444B]">
                      Saved Home Landmark
                    </label>
                    <select
                      value={editLandmark}
                      onChange={(e) => setEditLandmark(e.target.value)}
                      className="w-full rounded-lg border border-[#D1C3CB] bg-white px-2.5 py-1.5 text-xs text-[#1C1C19]"
                    >
                      {landmarks.map((l) => (
                        <option key={l.id} value={l.name}>
                          {l.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#4E444B]">
                      Blood Group
                    </label>
                    <select
                      value={editBlood}
                      onChange={(e) => setEditBlood(e.target.value)}
                      className="w-full rounded-lg border border-[#D1C3CB] bg-white px-2.5 py-1.5 text-xs text-[#1C1C19]"
                    >
                      {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((bg) => (
                        <option key={bg} value={bg}>
                          {bg}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#4E444B]">
                      Emergency Contact Name
                    </label>
                    <input
                      type="text"
                      value={editIceName}
                      onChange={(e) => setEditIceName(e.target.value)}
                      className="w-full rounded-lg border border-[#D1C3CB] bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#4E444B]">
                      Emergency Contact Phone
                    </label>
                    <input
                      type="tel"
                      value={editIcePhone}
                      onChange={(e) => setEditIcePhone(e.target.value)}
                      className="w-full rounded-lg border border-[#D1C3CB] bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 flex items-center justify-between text-[11px] font-semibold text-[#4E444B]">
                    <span>Medical Alerts / Allergies</span>
                    <span className="inline-flex items-center gap-1 text-[#047857]">
                      <Lock className="h-3 w-3" /> AES-256 Encrypted
                    </span>
                  </label>
                  <input
                    type="text"
                    value={editAlerts}
                    onChange={(e) => setEditAlerts(e.target.value)}
                    className="w-full rounded-lg border border-[#D1C3CB] bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#32102F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4A2545] disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {saving ? 'Saving...' : 'Save Medical ID'}
                  </button>
                </div>
              </form>
            )}
          </>
        ) : (
          <div className="flex h-full flex-col justify-between gap-5">
            <div className="flex items-start gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#EEDEE7] text-[#32102F]">
                <Smartphone className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-semibold text-[#924A31]">Patient Phone Medical ID</p>
                <h3 className="mt-0.5 font-editorial text-xl font-semibold text-[#1C1C19]">
                  Keep your emergency profile ready on your phone
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[#4E444B]">
                  Sign in or create a Patient account to store your home landmark, blood group, ICE contact, and AES-256 encrypted alerts for 1-tap ambulance dispatch and instant doctor booking.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#D1C3CB]/60 pt-4">
              <span className="text-xs text-[#4E444B]">
                Guest emergency dispatch works immediately with zero login.
              </span>
              <button
                type="button"
                onClick={onOpenAuth}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-[#32102F] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#4A2545]"
              >
                <Smartphone className="h-4 w-4" />
                Patient Phone Login / Sign Up
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Right Card: Immediate Emergency Action Panel */}
      <div className="flex flex-col justify-between rounded-2xl border border-[#D1C3CB] bg-[#F6F3EE] p-6 lg:col-span-5">
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#B91C1C]">Immediate Emergency Action</span>
            <span className="font-mono text-xs tabular-nums text-[#4E444B]">ETA ~6 min</span>
          </div>
          <h3 className="mt-1.5 font-editorial text-xl font-semibold text-[#1C1C19]">
            Need an ambulance right now?
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[#4E444B]">
            Dispatches the nearest ALS/BLS ambulance to{' '}
            <strong>{profile?.savedLandmark || location.landmark}</strong> and pre-alerts the closest ER bay.
          </p>
        </div>

        <div className="mt-5 space-y-2.5">
          <button
            type="button"
            disabled={dispatching}
            onClick={handleInstantOneTapSos}
            className="flex min-h-[50px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#B91C1C] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#991B1B] disabled:opacity-50"
          >
            <Ambulance className="h-4 w-4" />
            {dispatching ? 'Dispatching Ambulance...' : '1-TAP SOS: Send Ambulance Now'}
          </button>

          <button
            type="button"
            onClick={onQuickBookDoctor}
            className="flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#32102F] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#4A2545]"
          >
            <CalendarCheck2 className="h-4 w-4" />
            Quick Book Doctor
          </button>

          <div className="grid grid-cols-3 gap-2 pt-1">
            <a
              href={`tel:${profile?.emergencyContactPhone || '112'}`}
              className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl border border-[#D1C3CB] bg-white px-2 text-xs font-semibold text-[#1C1C19] transition hover:bg-[#F0EDE8]"
            >
              <PhoneCall className="h-3.5 w-3.5 text-[#924A31]" />
              Call ICE
            </a>
            <a
              href="tel:108"
              className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl border border-[#D1C3CB] bg-white px-2 text-xs font-semibold text-[#1C1C19] transition hover:bg-[#FEE2E2] hover:text-[#B91C1C]"
            >
              <PhoneCall className="h-3.5 w-3.5 text-[#B91C1C]" />
              108
            </a>
            <a
              href="tel:112"
              className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl border border-[#D1C3CB] bg-white px-2 text-xs font-semibold text-[#1C1C19] transition hover:bg-[#FEE2E2] hover:text-[#B91C1C]"
            >
              <PhoneCall className="h-3.5 w-3.5 text-[#B91C1C]" />
              112
            </a>
          </div>

          {sosError && (
            <p className="rounded-xl bg-[#FEE2E2] px-3 py-2 text-xs font-semibold text-[#7F1D1D]">
              {sosError}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
