import { useState } from 'react';
import {
  Ambulance,
  CalendarCheck2,
  Droplets,
  Edit3,
  Lock,
  LogOut,
  MapPin,
  PhoneCall,
  Save,
  ShieldAlert,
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

  if (!patientUser || patientUser.role !== 'patient') {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-200 bg-gradient-to-r from-teal-50 via-white to-sky-50 p-4 shadow-xs">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white">
            <Smartphone className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Keep SmartCare AI signed in on your phone
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Sign in or create a Patient Phone Account to save your home location, phone number, blood group &amp; emergency contact for <strong>1-tap Ambulance SOS</strong> and instant doctor booking. (Guest emergency still works with zero login.)
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenAuth}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-teal-800"
        >
          <Smartphone className="h-4 w-4" />
          Patient Phone Login / Sign Up
        </button>
      </div>
    );
  }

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
        '1-Tap Phone SOS',
        profile?.bloodGroup ? `Blood: ${profile.bloodGroup}` : null,
        profile?.medicalAlerts ? `Alert: ${profile.medicalAlerts}` : null,
      ].filter(Boolean);

      const res = await api.createAmbulanceRequest({
        pickupLat,
        pickupLng,
        pickupLandmark,
        callerName: patientUser.name,
        callerPhone: patientUser.phone,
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

  return (
    <div className="rounded-2xl border-2 border-teal-600/30 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-teal-700 text-white shadow-xs">
            <UserCheck className="h-6 w-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-900">
                Phone SOS Armed &amp; Signed In
              </span>
              {profile?.bloodGroup && (
                <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-800 ring-1 ring-red-200">
                  <Droplets className="h-3 w-3" /> {profile.bloodGroup}
                </span>
              )}
            </div>
            <h2 className="mt-1 text-base font-extrabold text-slate-900 sm:text-lg">
              {patientUser.name}{' '}
              <span className="text-xs font-medium text-slate-500">({patientUser.phone})</span>
            </h2>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-teal-700" />
                {profile?.savedLandmark || location.landmark}
              </span>
              {profile?.emergencyContactName && (
                <span>
                  ICE: <strong>{profile.emergencyContactName}</strong> ({profile.emergencyContactPhone})
                </span>
              )}
            </p>
            {profile?.medicalAlerts && (
              <p className="mt-1 inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                <ShieldAlert className="h-3.5 w-3.5 text-amber-700" />
                Medical Alert (AES-256 encrypted): {profile.medicalAlerts}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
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
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            {editing ? <X className="h-3.5 w-3.5" /> : <Edit3 className="h-3.5 w-3.5" />}
            {editing ? 'Close' : 'Edit Profile'}
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-red-50 hover:text-red-700"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      {/* Big Phone-First Instant Action Buttons */}
      <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
        <button
          type="button"
          disabled={dispatching}
          onClick={handleInstantOneTapSos}
          className="flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-red-700 px-4 py-3 text-sm font-extrabold text-white shadow-md transition hover:bg-red-800 disabled:opacity-50 sm:col-span-2"
        >
          <Ambulance className="h-5 w-5" />
          {dispatching
            ? 'Dispatching Ambulance Now...'
            : '1-TAP SOS: Send Ambulance to My Location Now'}
        </button>

        <button
          type="button"
          onClick={onQuickBookDoctor}
          className="flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-teal-800"
        >
          <CalendarCheck2 className="h-5 w-5" />
          Quick Book Doctor
        </button>
      </div>

      {profile?.emergencyContactPhone && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
          <a
            href={`tel:${profile.emergencyContactPhone}`}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
          >
            <PhoneCall className="h-3.5 w-3.5 text-teal-700" />
            Call ICE: {profile.emergencyContactName || profile.emergencyContactPhone}
          </a>
          <a
            href="tel:108"
            className="inline-flex items-center gap-1 rounded-lg bg-amber-100 px-2.5 py-1 font-bold text-amber-950 hover:bg-amber-200"
          >
            <PhoneCall className="h-3.5 w-3.5" /> Direct 108
          </a>
          <a
            href="tel:112"
            className="inline-flex items-center gap-1 rounded-lg bg-red-100 px-2.5 py-1 font-bold text-red-900 hover:bg-red-200"
          >
            <PhoneCall className="h-3.5 w-3.5" /> Direct 112
          </a>
        </div>
      )}

      {sosError && (
        <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">
          {sosError}
        </p>
      )}

      {/* Inline Editable Profile Drawer */}
      {editing && (
        <form
          onSubmit={handleSaveProfile}
          className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5"
        >
          <p className="text-xs font-bold text-slate-800">Update Saved Phone Emergency Profile</p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                Saved Home Landmark
              </label>
              <select
                value={editLandmark}
                onChange={(e) => setEditLandmark(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                {landmarks.map((l) => (
                  <option key={l.id} value={l.name}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">Blood Group</label>
              <select
                value={editBlood}
                onChange={(e) => setEditBlood(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((bg) => (
                  <option key={bg} value={bg}>
                    {bg}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                Emergency Contact Name
              </label>
              <input
                type="text"
                value={editIceName}
                onChange={(e) => setEditIceName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                Emergency Contact Phone
              </label>
              <input
                type="tel"
                value={editIcePhone}
                onChange={(e) => setEditIcePhone(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-600">
              <span>Medical Alerts / Allergies</span>
              <span className="inline-flex items-center gap-1 text-teal-700">
                <Lock className="h-3 w-3" /> Encrypted at rest
              </span>
            </label>
            <input
              type="text"
              value={editAlerts}
              onChange={(e) => setEditAlerts(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : 'Save Phone Profile'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
