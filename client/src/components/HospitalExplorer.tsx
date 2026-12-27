import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  X,
} from 'lucide-react';
import { ApiError, api } from '../api';
import type {
  Appointment,
  DoctorSlot,
  HospitalDoctor,
  Landmark,
  RankedHospital,
  UserLocation,
} from '../types';
import { LocationSelector } from './LocationSelector';

const SPECIALTIES = [
  '',
  'Cardiology',
  'General Medicine',
  'Orthopedics',
  'Neurology',
  'Pediatrics',
  'ENT',
  'Dermatology',
  'Emergency & Trauma',
];

interface Props {
  initialSpecialty?: string;
  triageLogId?: string;
  defaultPatientName?: string;
  defaultPatientPhone?: string;
  location: UserLocation;
  landmarks: Landmark[];
  onLocationChange: (loc: UserLocation) => void;
  refreshSignal: number;
  onBookingConfirmed: (booking: Appointment) => void;
}

export function HospitalExplorer({
  initialSpecialty = '',
  triageLogId,
  defaultPatientName = '',
  defaultPatientPhone = '',
  location,
  landmarks,
  onLocationChange,
  refreshSignal,
  onBookingConfirmed,
}: Props) {
  const [specialty, setSpecialty] = useState(initialSpecialty);
  const [includeStale, setIncludeStale] = useState(true);
  const [hospitals, setHospitals] = useState<RankedHospital[]>([]);
  const [formula, setFormula] = useState(
    'Score = 0.5 × specialty match + 0.3 × proximity + 0.2 × doctor availability',
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Booking Modal State
  const [selectedBooking, setSelectedBooking] = useState<{
    hospital: RankedHospital;
    doctor: HospitalDoctor;
    slot: DoctorSlot;
  } | null>(null);
  const [patientName, setPatientName] = useState(defaultPatientName || 'Aarav Sharma');
  const [patientPhone, setPatientPhone] = useState(defaultPatientPhone || '+91-99001-12233');
  const [notes, setNotes] = useState('');
  const [consentGiven, setConsentGiven] = useState(false);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [conflictNextSlot, setConflictNextSlot] = useState<DoctorSlot | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<Appointment | null>(null);

  useEffect(() => {
    setSpecialty(initialSpecialty);
  }, [initialSpecialty]);

  useEffect(() => {
    if (defaultPatientName) setPatientName(defaultPatientName);
    if (defaultPatientPhone) setPatientPhone(defaultPatientPhone);
  }, [defaultPatientName, defaultPatientPhone]);

  const loadHospitals = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getHospitals({
        specialty: specialty || undefined,
        lat: location.lat,
        lng: location.lng,
        includeStale,
      });
      setHospitals(res.hospitals);
      setFormula(res.formula);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch hospitals right now.');
    } finally {
      setLoading(false);
    }
  }, [specialty, location.lat, location.lng, includeStale]);

  useEffect(() => {
    loadHospitals();
  }, [loadHospitals, refreshSignal]);

  const openBooking = (hospital: RankedHospital, doctor: HospitalDoctor, slot: DoctorSlot) => {
    setSelectedBooking({ hospital, doctor, slot });
    setBookingError(null);
    setConflictNextSlot(null);
    setConsentGiven(false);
  };

  const handleConfirmBooking = async (overrideSlot?: DoctorSlot) => {
    if (!selectedBooking) return;
    if (!consentGiven) {
      setBookingError('Please confirm your DPDP Act 2023 data consent before booking.');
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
        patientName,
        patientPhone,
        notes: notes.trim() || undefined,
        triageLogId,
        consentGiven: true,
      });
      setConfirmedBooking(res.booking);
      setSelectedBooking(null);
      setNotes('');
      onBookingConfirmed(res.booking);
      await loadHospitals();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setBookingError(err.message);
        const nextSlot = (err.data.nextAvailableSlot as DoctorSlot | null) || null;
        setConflictNextSlot(nextSlot);
        await loadHospitals();
      } else {
        setBookingError(err instanceof Error ? err.message : 'Booking failed.');
      }
    } finally {
      setBookingBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <LocationSelector
        location={location}
        landmarks={landmarks}
        hospitals={hospitals}
        onChange={onLocationChange}
      />

      {/* Filter & Transparency Banner */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Specialty:
            </label>
            <select
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-800 focus:border-teal-600 focus:outline-none"
            >
              <option value="">All Specialties</option>
              {SPECIALTIES.filter(Boolean).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <label className="ml-2 inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-600">
              <input
                type="checkbox"
                checked={!includeStale}
                onChange={(e) => setIncludeStale(!e.target.checked)}
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              Hide stale hospitals (&gt;30 min old)
            </label>
          </div>

          <button
            type="button"
            onClick={loadHospitals}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Slots
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-teal-50/70 px-3 py-2 text-xs text-teal-900">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Sparkles className="h-3.5 w-3.5 text-teal-700" />
            <strong>Open Ranking:</strong> {formula}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 font-semibold text-teal-800 ring-1 ring-teal-200">
            <ShieldCheck className="h-3.5 w-3.5" />
            Zero Paid Placement
          </span>
        </div>
      </div>

      {confirmedBooking && (
        <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 shadow-xs">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700" />
            <div>
              <h3 className="text-base font-bold text-emerald-950">
                Appointment Confirmed — Slot Locked in Database
              </h3>
              <p className="mt-0.5 text-sm text-emerald-900">
                <strong>{confirmedBooking.doctorName}</strong> ({confirmedBooking.specialty}) at{' '}
                <strong>{confirmedBooking.hospitalName}</strong> ·{' '}
                {new Date(confirmedBooking.slotStart).toLocaleTimeString('en-IN', {
                  hour: 'numeric',
                  minute: '2-digit',
                  hour12: true,
                  timeZone: 'Asia/Kolkata',
                })}
              </p>
              <p className="mt-1 text-xs text-emerald-800">
                Booking ID: <code>{confirmedBooking.id}</code>
                {confirmedBooking.encryptedAtRest && ' · Health notes encrypted at rest (AES-256-GCM)'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setConfirmedBooking(null)}
            className="cursor-pointer rounded-lg p-1 text-emerald-700 hover:bg-emerald-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading && hospitals.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Calculating transparent rankings and fetching live slots...
        </div>
      ) : hospitals.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          No hospitals match your current filters. Try selecting another specialty or showing stale hospitals.
        </div>
      ) : (
        <div className="space-y-4">
          {hospitals.map((h, idx) => (
            <div
              key={h.id}
              className={`rounded-2xl border bg-white p-5 shadow-xs transition ${
                h.isStale ? 'border-amber-300' : 'border-slate-200'
              }`}
            >
              {/* Header & Transparent Score */}
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-teal-700 text-xs font-bold text-white">
                      #{idx + 1}
                    </span>
                    <h3 className="text-lg font-bold text-slate-900">{h.name}</h3>
                    {h.emergencyCapable && (
                      <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700 ring-1 ring-red-200">
                        24×7 ER ({h.emergencyBedsAvailable} beds)
                      </span>
                    )}
                  </div>

                  {/* Required human-readable ranking reason */}
                  <p className="mt-1.5 text-sm font-semibold text-teal-800">{h.reasonSummary}</p>

                  <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                    <MapPin className="h-3.5 w-3.5" />
                    {h.address} · {h.landmark}
                  </p>
                </div>

                {/* Transparent Score Breakdown */}
                <div className="w-full shrink-0 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:w-64">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                    <span>Transparent Score</span>
                    <span className="text-base text-teal-700">{Math.round(h.score * 100)} / 100</span>
                  </div>
                  <div className="mt-2 space-y-1.5 text-[11px] text-slate-600">
                    <div>
                      <div className="flex justify-between">
                        <span>Specialty (50%)</span>
                        <span>{Math.round(h.scoreBreakdown.specialtyMatch * 100)}%</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-slate-200">
                        <div
                          className="h-full bg-teal-600"
                          style={{ width: `${h.scoreBreakdown.specialtyMatch * 100}%` }}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between">
                        <span>Proximity ({h.distanceKm} km · 30%)</span>
                        <span>{Math.round(h.scoreBreakdown.proximity * 100)}%</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-slate-200">
                        <div
                          className="h-full bg-sky-600"
                          style={{ width: `${h.scoreBreakdown.proximity * 100}%` }}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between">
                        <span>Doctor Availability (20%)</span>
                        <span>{Math.round(h.scoreBreakdown.doctorAvailability * 100)}%</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-slate-200">
                        <div
                          className={`h-full ${h.isStale ? 'bg-amber-500' : 'bg-emerald-600'}`}
                          style={{ width: `${h.scoreBreakdown.doctorAvailability * 100}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Freshness / Stale Data Warning */}
              <div className="mt-3">
                {h.isStale ? (
                  <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
                    <span>
                      <strong>Stale availability data:</strong> {h.staleWarning}
                    </span>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                    <Clock className="h-3.5 w-3.5 text-emerald-600" />
                    <span>
                      Availability verified <strong>{h.updatedMinsAgo} min ago</strong> · {h.phone}
                    </span>
                  </div>
                )}
              </div>

              {/* Doctors & Live Slots */}
              <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
                {h.doctors.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Emergency department open; no routine outpatient doctors listed for this filter.
                  </p>
                ) : (
                  h.doctors.map((doc) => (
                    <div
                      key={doc.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-teal-100 text-teal-800">
                            <Stethoscope className="h-4 w-4" />
                          </div>
                          <div>
                            <p className="text-sm font-bold text-slate-900">{doc.name}</p>
                            <p className="text-xs text-slate-600">
                              {doc.specialty} · {doc.qualification} · ₹{doc.consultationFeeInr}
                            </p>
                          </div>
                        </div>
                        <span className="text-xs font-medium text-slate-500">
                          {doc.availableSlotCount} open slots · Updated {doc.updatedMinsAgo}m ago
                        </span>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-2">
                        {doc.slots.slice(0, 8).map((slot) => (
                          <button
                            key={slot.slotStart}
                            type="button"
                            disabled={!slot.available}
                            onClick={() => openBooking(h, doc, slot)}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                              slot.available
                                ? 'cursor-pointer border-teal-200 bg-white text-teal-800 hover:border-teal-600 hover:bg-teal-700 hover:text-white'
                                : 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 line-through'
                            }`}
                          >
                            {slot.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Atomic Booking Modal */}
      {selectedBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                  <CalendarCheck2 className="h-5 w-5 text-teal-700" />
                  Confirm Appointment Slot
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Double-booking blocked by PostgreSQL unique index
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBooking(null)}
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-3 rounded-xl bg-teal-50 p-3 text-sm text-teal-950">
              <p className="font-bold">{selectedBooking.doctor.name}</p>
              <p className="text-xs text-teal-800">
                <Building2 className="mr-1 inline h-3.5 w-3.5" />
                {selectedBooking.hospital.name} ({selectedBooking.doctor.specialty})
              </p>
              <p className="mt-1 text-xs font-bold text-teal-900">
                Selected Slot: {selectedBooking.slot.label} · Fee ₹{selectedBooking.doctor.consultationFeeInr}
              </p>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Patient Full Name *
                </label>
                <input
                  type="text"
                  value={patientName}
                  onChange={(e) => setPatientName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Mobile Number *
                </label>
                <input
                  type="tel"
                  value={patientPhone}
                  onChange={(e) => setPatientPhone(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span>Optional Symptom Note (Minimal Info Only)</span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-normal text-teal-700">
                    <Lock className="h-3 w-3" /> AES-256 encrypted
                  </span>
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Brief note for the doctor (optional)"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>

              <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={consentGiven}
                  onChange={(e) => setConsentGiven(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
                <span>
                  <strong>DPDP Act 2023 Consent:</strong> I consent to SmartCare AI sharing only my name, phone, and encrypted visit note with{' '}
                  <strong>{selectedBooking.hospital.name}</strong> strictly to confirm this appointment.
                </span>
              </label>

              {bookingError && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                  <p className="font-semibold">{bookingError}</p>
                  {conflictNextSlot && (
                    <button
                      type="button"
                      disabled={bookingBusy}
                      onClick={() => handleConfirmBooking(conflictNextSlot)}
                      className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-800"
                    >
                      Book Next Free Slot Instead ({conflictNextSlot.label})
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedBooking(null)}
                className="cursor-pointer rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={bookingBusy || !patientName.trim() || !patientPhone.trim()}
                onClick={() => handleConfirmBooking()}
                className="cursor-pointer rounded-xl bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {bookingBusy ? 'Locking Slot...' : 'Confirm Booking'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
