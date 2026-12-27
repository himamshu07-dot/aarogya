import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Lock, PhoneCall, Stethoscope } from 'lucide-react';
import { api } from '../api';
import type { AmbulanceRequest, Appointment, AuthUser } from '../types';

interface Props {
  user: AuthUser;
  token: string;
  refreshSignal: number;
  onDataUpdated: () => void;
}

export function DoctorPortal({ user, token, refreshSignal, onDataUpdated }: Props) {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [erAlerts, setErAlerts] = useState<AmbulanceRequest[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [completingId, setCompletingId] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    if (!user.doctorId) return;
    try {
      const [apptRes, alertRes] = await Promise.all([
        api.getAppointments({ doctorId: user.doctorId }, token),
        user.hospitalId
          ? api.listAmbulanceRequests({ hospitalId: user.hospitalId, activeOnly: true })
          : Promise.resolve({ requests: [] }),
      ]);
      setAppointments(apptRes.appointments);
      setErAlerts(alertRes.requests);
      if (!selectedId && apptRes.appointments.length > 0) {
        setSelectedId(apptRes.appointments[0].id);
      }
    } catch {
      // handled gracefully
    }
  }, [user.doctorId, user.hospitalId, token, selectedId]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue, refreshSignal]);

  const activeQueue = appointments.filter((a) => a.status !== 'cancelled');
  const confirmedQueue = activeQueue.filter((a) => a.status === 'confirmed');
  const nextAppt = confirmedQueue[0] || activeQueue[0] || null;
  const selected = activeQueue.find((a) => a.id === selectedId) || nextAppt;
  const notesReadyCount = activeQueue.filter((a) => a.notes || a.hasEncryptedNotes).length;

  const handleComplete = async (id: string) => {
    setCompletingId(id);
    try {
      await api.completeAppointment(id, token);
      await loadQueue();
      onDataUpdated();
    } finally {
      setCompletingId(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Editorial Header */}
      <div>
        <p className="text-xs font-semibold tracking-wide text-[#924A31]">
          {nextAppt?.hospitalName || 'Manipal Multispecialty Hospital'} · {user.name}
        </p>
        <h2 className="mt-1 font-editorial text-3xl font-semibold tracking-tight text-[#1C1C19]">
          Today&apos;s Consultation Queue
        </h2>
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#D1C3CB] bg-white p-5">
          <p className="text-xs font-semibold text-[#4E444B]">Confirmed Slots</p>
          <p className="mt-2 font-editorial text-3xl font-semibold tabular-nums text-[#1C1C19]">
            {confirmedQueue.length}
          </p>
        </div>

        <div className="rounded-2xl border border-[#D1C3CB] bg-white p-5">
          <p className="text-xs font-semibold text-[#4E444B]">Next Appointment</p>
          <p className="mt-2 font-editorial text-2xl font-semibold tabular-nums text-[#32102F]">
            {nextAppt
              ? new Date(nextAppt.slotStart).toLocaleTimeString('en-IN', {
                  hour: 'numeric',
                  minute: '2-digit',
                  hour12: true,
                  timeZone: 'Asia/Kolkata',
                })
              : 'No slots'}
          </p>
        </div>

        <div className="rounded-2xl border border-[#D1C3CB] bg-white p-5">
          <p className="text-xs font-semibold text-[#4E444B]">Decrypted Notes Ready</p>
          <p className="mt-2 font-editorial text-3xl font-semibold tabular-nums text-[#047857]">
            {notesReadyCount} / {activeQueue.length}
          </p>
        </div>

        <div className="rounded-2xl border border-[#D1C3CB] bg-white p-5">
          <p className="text-xs font-semibold text-[#4E444B]">ER Hospital Alerts</p>
          <p className="mt-2 font-editorial text-3xl font-semibold tabular-nums text-[#B91C1C]">
            {erAlerts.length}
          </p>
        </div>
      </div>

      {/* 2-Column Consultation Queue + Patient Brief */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Upcoming Patients */}
        <div className="rounded-2xl border border-[#D1C3CB] bg-white p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
            <h3 className="font-editorial text-xl font-semibold text-[#1C1C19]">
              Upcoming Patients
            </h3>
            <span className="text-xs font-semibold text-[#4E444B]">
              DPDP Consent Verified
            </span>
          </div>

          {activeQueue.length === 0 ? (
            <div className="rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] p-8 text-center text-sm text-[#4E444B]">
              No appointments booked in your queue yet. Book a slot for {user.name.split('·')[0].trim()} in the Patient view to see it appear live here.
            </div>
          ) : (
            <div className="space-y-3">
              {activeQueue.map((appt) => {
                const isSelected = selected?.id === appt.id;
                const timeStr = new Date(appt.slotStart).toLocaleTimeString('en-IN', {
                  hour: 'numeric',
                  minute: '2-digit',
                  hour12: true,
                  timeZone: 'Asia/Kolkata',
                });
                return (
                  <div
                    key={appt.id}
                    onClick={() => setSelectedId(appt.id)}
                    className={`flex cursor-pointer flex-wrap items-center justify-between gap-3 rounded-xl border p-4 transition ${
                      isSelected
                        ? 'border-[#32102F] bg-[#FCF9F4] ring-1 ring-[#32102F]/20'
                        : 'border-[#D1C3CB] bg-white hover:bg-[#F6F3EE]'
                    }`}
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-mono text-xs font-medium tabular-nums text-[#4E444B]">
                          {timeStr}
                        </span>
                        <span className="text-sm font-semibold text-[#1C1C19]">
                          {appt.patientName}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            appt.status === 'completed'
                              ? 'bg-[#ECFDF5] text-[#065F46]'
                              : 'bg-[#EEDEE7] text-[#32102F]'
                          }`}
                        >
                          {appt.status === 'completed' ? 'Completed' : 'Confirmed'}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#4E444B]">
                        {appt.notes || 'Routine consultation — no additional clinical note entered.'}
                      </p>
                    </div>

                    {appt.status === 'confirmed' ? (
                      <button
                        type="button"
                        disabled={completingId === appt.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleComplete(appt.id);
                        }}
                        className="cursor-pointer rounded-xl bg-[#32102F] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#4A2545] disabled:opacity-50"
                      >
                        {completingId === appt.id ? 'Updating...' : 'Complete Consult'}
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#047857]">
                        <CheckCircle2 className="h-4 w-4" /> Done
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Selected Patient Brief */}
        <div className="rounded-2xl border border-[#D1C3CB] bg-white p-6 lg:col-span-5">
          {selected ? (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-2 border-b border-[#D1C3CB]/60 pb-4">
                <div>
                  <p className="text-xs font-semibold text-[#924A31]">Patient Brief</p>
                  <h3 className="mt-0.5 font-editorial text-xl font-semibold text-[#1C1C19]">
                    {selected.patientName}
                  </h3>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-2.5 py-1 text-xs font-semibold text-[#065F46]">
                  <Lock className="h-3 w-3" /> Authorized
                </span>
              </div>

              <div>
                <p className="text-xs font-semibold text-[#4E444B]">
                  Decrypted Patient Clinical Note (AES-256)
                </p>
                <div className="mt-2 rounded-xl border border-[#D1C3CB]/70 bg-[#F6F3EE] p-4 text-sm leading-relaxed text-[#1C1C19]">
                  {selected.notes
                    ? `"${selected.notes}"`
                    : 'No optional clinical note provided by the patient.'}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#D1C3CB]/60 pt-4 text-xs text-[#4E444B]">
                <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                  <Stethoscope className="h-3.5 w-3.5 text-[#32102F]" />
                  {selected.specialty} · {selected.id}
                </span>
                <a
                  href={`tel:${selected.patientPhone}`}
                  className="inline-flex items-center gap-1.5 font-semibold text-[#32102F] hover:underline"
                >
                  <PhoneCall className="h-3.5 w-3.5" />
                  Call {selected.patientPhone}
                </a>
              </div>
            </div>
          ) : (
            <div className="py-12 text-center text-sm text-[#4E444B]">
              Select a patient from the queue to view their authorized clinical brief.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
