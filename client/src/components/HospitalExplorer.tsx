import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  PhoneCall,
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
  iceContactName?: string | null;
  iceContactPhone?: string | null;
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
  iceContactName,
  iceContactPhone,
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

  const topHospital = hospitals[0] || null;

  return (
    <div className="space-y-6">
      {/* Editorial Section Heading */}
      <div>
        <p className="text-xs font-semibold text-[#924A31]">
          Atomic Slot Reservation &amp; Direct Care Desk
        </p>
        <h2 className="mt-1 font-editorial text-3xl font-semibold tracking-tight text-[#1C1C19]">
          Hospitals &amp; Booking
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-[#4E444B]">
          Lock a verified doctor appointment with transparent hospital ranking, or connect directly with hospital desks and emergency contacts.
        </p>
      </div>

      <LocationSelector
        location={location}
        landmarks={landmarks}
        hospitals={hospitals}
        onChange={onLocationChange}
      />

      {/* Filter & Open Ranking Formula Bar */}
      <div className="rounded-2xl border border-[#D1C3CB] bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-xs font-semibold text-[#4E444B]">Specialty</label>
            <select
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value)}
              className="rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] px-3 py-1.5 text-sm font-semibold text-[#1C1C19] focus:border-[#32102F] focus:outline-none"
            >
              <option value="">All Specialties</option>
              {SPECIALTIES.filter(Boolean).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[#4E444B]">
              <input
                type="checkbox"
                checked={!includeStale}
                onChange={(e) => setIncludeStale(!e.target.checked)}
                className="rounded border-[#D1C3CB] accent-[#32102F]"
              />
              Hide stale hospitals (&gt;30m old)
            </label>
          </div>

          <button
            type="button"
            onClick={loadHospitals}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] px-3 py-1.5 text-xs font-semibold text-[#1C1C19] hover:bg-[#F0EDE8]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Slots
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F6F3EE] px-3.5 py-2 text-xs text-[#1C1C19]">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Sparkles className="h-3.5 w-3.5 text-[#924A31]" />
            <strong>Open Ranking:</strong>{' '}
            <span className="font-mono text-[12px]">{formula}</span>
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-2.5 py-0.5 font-semibold text-[#065F46]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Zero Paid Placement
          </span>
        </div>
      </div>

      {confirmedBooking && (
        <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-[#047857]/40 bg-[#ECFDF5] p-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-[#047857]" />
            <div>
              <h3 className="font-editorial text-base font-semibold text-[#065F46]">
                Appointment Confirmed — Slot Locked in Database
              </h3>
              <p className="mt-0.5 text-sm text-[#065F46]">
                <strong>{confirmedBooking.doctorName}</strong> ({confirmedBooking.specialty}) at{' '}
                <strong>{confirmedBooking.hospitalName}</strong> ·{' '}
                <span className="font-mono tabular-nums">
                  {new Date(confirmedBooking.slotStart).toLocaleTimeString('en-IN', {
                    hour: 'numeric',
                    minute: '2-digit',
                    hour12: true,
                    timeZone: 'Asia/Kolkata',
                  })}
                </span>
              </p>
              <p className="mt-1 font-mono text-xs text-[#047857]">
                Booking ID: {confirmedBooking.id}
                {confirmedBooking.encryptedAtRest && ' · Health notes AES-256 encrypted'}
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

      {error && (
        <div className="rounded-xl border border-[#B91C1C]/30 bg-[#FEE2E2] p-3.5 text-sm text-[#7F1D1D]">
          {error}
        </div>
      )}

      {/* 2-Column Editorial Layout: Ranked Hospitals (Left) + Direct Care Desk & ICE Contacts (Right) */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          {loading && hospitals.length === 0 ? (
            <div className="rounded-2xl border border-[#D1C3CB] bg-white p-8 text-center text-sm text-[#4E444B]">
              Calculating transparent rankings and fetching live slots...
            </div>
          ) : hospitals.length === 0 ? (
            <div className="rounded-2xl border border-[#D1C3CB] bg-white p-8 text-center text-sm text-[#4E444B]">
              No hospitals match your current filters. Try selecting another specialty or showing stale hospitals.
            </div>
          ) : (
            hospitals.map((h, idx) => (
              <div
                key={h.id}
                className={`rounded-2xl border bg-white p-5 transition ${
                  h.isStale ? 'border-[#B45309]/60' : 'border-[#D1C3CB]'
                }`}
              >
                {/* Badges Row */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#EEDEE7] px-3 py-0.5 font-mono text-xs font-semibold tabular-nums text-[#32102F]">
                      #{idx + 1} Ranked · {Math.round(h.score * 100)}/100
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#065F46]">
                      <ShieldCheck className="h-3 w-3" /> Zero Paid Placement
                    </span>
                    {h.emergencyCapable && (
                      <span className="rounded-full bg-[#FEE2E2] px-2.5 py-0.5 text-[11px] font-semibold text-[#7F1D1D]">
                        24×7 ER ({h.emergencyBedsAvailable} beds)
                      </span>
                    )}
                  </div>

                  <span
                    className={`font-mono text-xs tabular-nums ${
                      h.isStale ? 'font-semibold text-[#B45309]' : 'text-[#047857]'
                    }`}
                  >
                    {h.isStale ? `Stale ${h.updatedMinsAgo}m ago` : `Fresh ${h.updatedMinsAgo}m ago`}
                  </span>
                </div>

                {/* Header + Score Breakdown */}
                <div className="mt-3 flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                  <div>
                    <h3 className="font-editorial text-xl font-semibold text-[#1C1C19]">{h.name}</h3>
                    <p className="mt-1 text-sm font-semibold text-[#32102F]">{h.reasonSummary}</p>
                    <p className="mt-1 flex items-center gap-1 text-xs text-[#4E444B]">
                      <MapPin className="h-3.5 w-3.5 text-[#924A31]" />
                      {h.address} · {h.landmark}
                    </p>
                  </div>

                  <div className="w-full shrink-0 rounded-xl border border-[#D1C3CB]/70 bg-[#F6F3EE] p-3 sm:w-56">
                    <div className="space-y-1.5 text-[11px] text-[#4E444B]">
                      <div>
                        <div className="flex justify-between">
                          <span>Specialty (50%)</span>
                          <span className="font-mono tabular-nums">
                            {Math.round(h.scoreBreakdown.specialtyMatch * 100)}%
                          </span>
                        </div>
                        <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-[#E5E2DD]">
                          <div
                            className="h-full bg-[#32102F]"
                            style={{ width: `${h.scoreBreakdown.specialtyMatch * 100}%` }}
                          />
                        </div>
                      </div>
                      <div>
                        <div className="flex justify-between">
                          <span>Proximity ({h.distanceKm} km · 30%)</span>
                          <span className="font-mono tabular-nums">
                            {Math.round(h.scoreBreakdown.proximity * 100)}%
                          </span>
                        </div>
                        <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-[#E5E2DD]">
                          <div
                            className="h-full bg-[#924A31]"
                            style={{ width: `${h.scoreBreakdown.proximity * 100}%` }}
                          />
                        </div>
                      </div>
                      <div>
                        <div className="flex justify-between">
                          <span>Availability (20%)</span>
                          <span className="font-mono tabular-nums">
                            {Math.round(h.scoreBreakdown.doctorAvailability * 100)}%
                          </span>
                        </div>
                        <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-[#E5E2DD]">
                          <div
                            className={`h-full ${h.isStale ? 'bg-[#B45309]' : 'bg-[#047857]'}`}
                            style={{ width: `${h.scoreBreakdown.doctorAvailability * 100}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {h.isStale ? (
                  <div className="mt-3 flex items-center gap-2 rounded-xl border border-[#B45309]/40 bg-[#FEF3C7] px-3 py-2 text-xs font-medium text-[#78350F]">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-[#B45309]" />
                    <span>
                      <strong>Stale availability data:</strong> {h.staleWarning}
                    </span>
                  </div>
                ) : (
                  <div className="mt-2 inline-flex items-center gap-1.5 text-xs text-[#4E444B]">
                    <Clock className="h-3.5 w-3.5 text-[#047857]" />
                    <span>
                      Verified <strong>{h.updatedMinsAgo} min ago</strong> · {h.phone}
                    </span>
                  </div>
                )}

                {/* Doctors & Live Slots */}
                <div className="mt-4 space-y-3 border-t border-[#D1C3CB]/60 pt-4">
                  {h.doctors.length === 0 ? (
                    <p className="text-xs text-[#4E444B]">
                      Emergency department open; no routine outpatient doctors listed for this filter.
                    </p>
                  ) : (
                    h.doctors.map((doc) => (
                      <div
                        key={doc.id}
                        className="rounded-xl border border-[#D1C3CB]/70 bg-[#FCF9F4] p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EEDEE7] text-[#32102F]">
                              <Stethoscope className="h-4 w-4" />
                            </div>
                            <div>
                              <p className="text-sm font-semibold text-[#1C1C19]">{doc.name}</p>
                              <p className="text-xs text-[#4E444B]">
                                {doc.specialty} · {doc.qualification}
                              </p>
                            </div>
                          </div>
                          <div className="text-right">
                            <p className="font-mono text-sm font-bold tabular-nums text-[#1C1C19]">
                              ₹{doc.consultationFeeInr}
                            </p>
                            <p className="text-[11px] text-[#4E444B]">
                              {doc.availableSlotCount} open slots
                            </p>
                          </div>
                        </div>

                        <div className="mt-3 flex flex-wrap gap-2">
                          {doc.slots.slice(0, 8).map((slot) => (
                            <button
                              key={slot.slotStart}
                              type="button"
                              disabled={!slot.available}
                              onClick={() => openBooking(h, doc, slot)}
                              className={`min-h-[38px] rounded-xl border px-3.5 py-1.5 font-mono text-xs font-semibold tabular-nums transition ${
                                slot.available
                                  ? 'cursor-pointer border-[#D1C3CB] bg-white text-[#1C1C19] hover:border-[#32102F] hover:bg-[#32102F] hover:text-white'
                                  : 'cursor-not-allowed border-[#E5E2DD] bg-[#F0EDE8] text-[#80747B] line-through'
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
            ))
          )}
        </div>

        {/* Right Sidebar: Hospital Urgent-Care Desk + Emergency & ICE Contacts (from Stitch Screen 3) */}
        <aside className="space-y-4 lg:col-span-4">
          {topHospital && (
            <div className="rounded-2xl border border-[#D1C3CB] bg-white p-5">
              <p className="text-xs font-semibold text-[#924A31]">Hospital Urgent-Care Desk</p>
              <h3 className="mt-1 font-editorial text-lg font-semibold text-[#1C1C19]">
                {topHospital.name}
              </h3>
              <p className="mt-2 flex items-start gap-1.5 text-xs text-[#4E444B]">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#924A31]" />
                {topHospital.address}
              </p>
              <p className="mt-1.5 flex items-center gap-1.5 text-xs text-[#4E444B]">
                <Clock className="h-3.5 w-3.5 shrink-0 text-[#047857]" />
                24×7 Emergency &amp; Specialty Triage Desk
              </p>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <a
                  href={`tel:${topHospital.phone}`}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#D1C3CB] bg-[#FCF9F4] px-3 text-xs font-semibold text-[#1C1C19] hover:bg-[#F0EDE8]"
                >
                  <PhoneCall className="h-3.5 w-3.5 text-[#32102F]" />
                  Call Desk
                </a>
                <a
                  href="tel:108"
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#D1C3CB] bg-[#FCF9F4] px-3 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEE2E2]"
                >
                  <PhoneCall className="h-3.5 w-3.5" />
                  108 ER
                </a>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-[#D1C3CB] bg-white p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-editorial text-base font-semibold text-[#1C1C19]">
                Emergency &amp; ICE Contacts
              </h3>
              <span className="text-[11px] font-semibold text-[#4E444B]">1-Tap Dial</span>
            </div>
            <div className="mt-3 space-y-2.5">
              {iceContactPhone && (
                <a
                  href={`tel:${iceContactPhone}`}
                  className="flex items-center justify-between rounded-xl border border-[#D1C3CB]/70 bg-[#F6F3EE] px-3.5 py-2.5 transition hover:bg-[#F0EDE8]"
                >
                  <div>
                    <p className="text-xs font-semibold text-[#1C1C19]">
                      {iceContactName || 'Emergency Contact (ICE)'}
                    </p>
                    <p className="font-mono text-[11px] text-[#4E444B]">{iceContactPhone}</p>
                  </div>
                  <PhoneCall className="h-4 w-4 text-[#924A31]" />
                </a>
              )}
              <a
                href="tel:108"
                className="flex items-center justify-between rounded-xl border border-[#D1C3CB]/70 bg-[#F6F3EE] px-3.5 py-2.5 transition hover:bg-[#FEE2E2]"
              >
                <div>
                  <p className="text-xs font-semibold text-[#1C1C19]">108 Karnataka Ambulance</p>
                  <p className="text-[11px] text-[#4E444B]">Free 24×7 state emergency response</p>
                </div>
                <PhoneCall className="h-4 w-4 text-[#B91C1C]" />
              </a>
              <a
                href="tel:104"
                className="flex items-center justify-between rounded-xl border border-[#D1C3CB]/70 bg-[#F6F3EE] px-3.5 py-2.5 transition hover:bg-[#F0EDE8]"
              >
                <div>
                  <p className="text-xs font-semibold text-[#1C1C19]">104 Arogyavani Health Helpline</p>
                  <p className="text-[11px] text-[#4E444B]">Multilingual advice (EN / HI / KN)</p>
                </div>
                <ShieldCheck className="h-4 w-4 text-[#32102F]" />
              </a>
            </div>
          </div>

          <div className="rounded-2xl border border-[#D1C3CB] bg-white p-5">
            <h3 className="font-editorial text-base font-semibold text-[#1C1C19]">
              SmartCare AI Support &amp; DPDP Desk
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#4E444B]">
              Need help with a booking, data deletion request, or hospital feedback? Reach our Bengaluru Pilot care team.
            </p>
            <div className="mt-3 flex items-center justify-between border-t border-[#D1C3CB]/60 pt-3 text-[11px]">
              <span className="font-mono text-[#1C1C19]">support@smartcare.in</span>
              <span className="font-semibold text-[#4E444B]">8 AM – 10 PM IST</span>
            </div>
          </div>
        </aside>
      </div>

      {/* Atomic Booking Modal */}
      {selectedBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1C19]/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-[#D1C3CB] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between border-b border-[#D1C3CB]/60 pb-3">
              <div>
                <h3 className="flex items-center gap-2 font-editorial text-xl font-semibold text-[#1C1C19]">
                  <CalendarCheck2 className="h-5 w-5 text-[#32102F]" />
                  Confirm Appointment Slot
                </h3>
                <p className="mt-0.5 text-xs text-[#4E444B]">
                  Atomic DB lock prevents double-booking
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

            <div className="mt-4 rounded-xl border border-[#D1C3CB]/70 bg-[#F6F3EE] p-3.5 text-sm">
              <p className="font-semibold text-[#1C1C19]">{selectedBooking.doctor.name}</p>
              <p className="text-xs text-[#4E444B]">
                <Building2 className="mr-1 inline h-3.5 w-3.5 text-[#924A31]" />
                {selectedBooking.hospital.name} ({selectedBooking.doctor.specialty})
              </p>
              <p className="mt-1.5 font-mono text-xs font-bold tabular-nums text-[#32102F]">
                Slot: {selectedBooking.slot.label} · Consultation Fee ₹{selectedBooking.doctor.consultationFeeInr}
              </p>
            </div>

            <div className="mt-4 space-y-3">
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#1C1C19]">
                    Patient Name *
                  </label>
                  <input
                    type="text"
                    value={patientName}
                    onChange={(e) => setPatientName(e.target.value)}
                    className="w-full rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] px-3 py-2 text-sm focus:border-[#32102F] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#1C1C19]">
                    Mobile Number *
                  </label>
                  <input
                    type="tel"
                    value={patientPhone}
                    onChange={(e) => setPatientPhone(e.target.value)}
                    className="w-full rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] px-3 py-2 font-mono text-sm focus:border-[#32102F] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 flex items-center justify-between text-xs font-semibold text-[#1C1C19]">
                  <span>Optional Clinical Note</span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#047857]">
                    <Lock className="h-3 w-3" /> AES-256 Encrypted
                  </span>
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Brief symptom note for the doctor (optional)"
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
                  I give explicit consent under the <strong className="text-[#1C1C19]">DPDP Act 2023</strong> to share my contact details and encrypted clinical note with{' '}
                  <strong>{selectedBooking.hospital.name}</strong> for this appointment.
                </span>
              </label>

              {bookingError && (
                <div className="rounded-xl border border-[#B91C1C]/30 bg-[#FEE2E2] p-3 text-xs text-[#7F1D1D]">
                  <p className="font-semibold">{bookingError}</p>
                  {conflictNextSlot && (
                    <button
                      type="button"
                      disabled={bookingBusy}
                      onClick={() => handleConfirmBooking(conflictNextSlot)}
                      className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#32102F] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#4A2545]"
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
                className="cursor-pointer rounded-xl border border-[#D1C3CB] px-4 py-2 text-sm font-semibold text-[#4E444B] hover:bg-[#F0EDE8]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={bookingBusy || !patientName.trim() || !patientPhone.trim()}
                onClick={() => handleConfirmBooking()}
                className="min-h-[44px] cursor-pointer rounded-xl bg-[#32102F] px-5 py-2 text-sm font-semibold text-white hover:bg-[#4A2545] disabled:opacity-50"
              >
                {bookingBusy
                  ? 'Locking Slot...'
                  : `Confirm Slot (${selectedBooking.slot.label} · ₹${selectedBooking.doctor.consultationFeeInr})`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
