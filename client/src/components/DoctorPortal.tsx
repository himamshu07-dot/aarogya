import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, CheckCircle2, Clock, Lock, PhoneCall, Stethoscope } from 'lucide-react';
import { api } from '../api';
import type { Appointment, AuthUser } from '../types';

interface Props {
  user: AuthUser;
  token: string;
  refreshSignal: number;
  onDataUpdated: () => void;
}

type QueueFilter = 'all' | 'confirmed' | 'completed';

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  });
}

export function DoctorPortal({ user, token, refreshSignal, onDataUpdated }: Props) {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [filter, setFilter] = useState<QueueFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [completingId, setCompletingId] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    if (!user.doctorId) return;
    try {
      const apptRes = await api.getAppointments({ doctorId: user.doctorId }, token);
      // Strictly sort chronologically by slotStart ascending
      const sorted = [...apptRes.appointments].sort(
        (a, b) => new Date(a.slotStart).getTime() - new Date(b.slotStart).getTime(),
      );
      setAppointments(sorted);
      setSelectedId((prev) => {
        if (prev && sorted.some((a) => a.id === prev && a.status !== 'cancelled')) return prev;
        const firstActive = sorted.find((a) => a.status !== 'cancelled');
        return firstActive ? firstActive.id : null;
      });
    } catch {
      // handled gracefully
    }
  }, [user.doctorId, token]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue, refreshSignal]);

  const activeQueue = appointments.filter((a) => a.status !== 'cancelled');
  const confirmedQueue = activeQueue.filter((a) => a.status === 'confirmed');
  const completedQueue = activeQueue.filter((a) => a.status === 'completed');

  const visibleQueue =
    filter === 'confirmed'
      ? confirmedQueue
      : filter === 'completed'
        ? completedQueue
        : activeQueue;

  const nextAppt = confirmedQueue[0] || null;
  const selected = visibleQueue.find((a) => a.id === selectedId) || visibleQueue[0] || null;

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
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wide text-[#924A31]">
            {activeQueue[0]?.hospitalName || 'Manipal Multispecialty Hospital'} · {user.name}
          </p>
          <h1 className="mt-1 font-editorial text-3xl font-semibold tracking-tight text-[#1C1C19]">
            My Patient Appointments
          </h1>
          <p className="mt-1 text-sm text-[#4E444B]">
            All booked patients listed in chronological order by appointment time.
          </p>
        </div>

        {/* Filter Pills */}
        <div className="inline-flex rounded-xl border border-[#D1C3CB] bg-[#F0EDE8] p-1 text-xs font-semibold">
          {(
            [
              { id: 'all', label: `All (${activeQueue.length})` },
              { id: 'confirmed', label: `Upcoming (${confirmedQueue.length})` },
              { id: 'completed', label: `Completed (${completedQueue.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`cursor-pointer rounded-lg px-3.5 py-1.5 transition ${
                filter === tab.id
                  ? 'bg-white text-[#32102F] shadow-xs'
                  : 'text-[#4E444B] hover:text-[#1C1C19]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* 3 Clean Summary KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#D1C3CB] bg-white p-5">
          <p className="text-xs font-semibold text-[#4E444B]">Upcoming Patients</p>
          <p className="mt-2 font-editorial text-3xl font-semibold tabular-nums text-[#32102F]">
            {confirmedQueue.length}
          </p>
        </div>

        <div className="rounded-2xl border border-[#D1C3CB] bg-white p-5">
          <p className="text-xs font-semibold text-[#4E444B]">Next Appointment Time</p>
          <p className="mt-2 font-editorial text-2xl font-semibold tabular-nums text-[#1C1C19]">
            {nextAppt ? `${formatTime(nextAppt.slotStart)} · ${formatDate(nextAppt.slotStart)}` : 'No upcoming slots'}
          </p>
        </div>

        <div className="rounded-2xl border border-[#D1C3CB] bg-white p-5">
          <p className="text-xs font-semibold text-[#4E444B]">Completed Today</p>
          <p className="mt-2 font-editorial text-3xl font-semibold tabular-nums text-[#047857]">
            {completedQueue.length}
          </p>
        </div>
      </div>

      {/* 2-Column Time-Ordered Queue + Selected Patient Details */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Ordered Appointment List */}
        <div className="rounded-2xl border border-[#D1C3CB] bg-white p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D1C3CB]/60 pb-4">
            <h2 className="font-editorial text-xl font-semibold text-[#1C1C19]">
              Appointment Schedule (Earliest First)
            </h2>
            <span className="inline-flex items-center gap-1 text-xs text-[#4E444B]">
              <Clock className="h-3.5 w-3.5 text-[#924A31]" />
              Sorted by Time
            </span>
          </div>

          {visibleQueue.length === 0 ? (
            <div className="mt-4 rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] p-8 text-center text-sm text-[#4E444B]">
              No appointments found in this view.
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {visibleQueue.map((appt, index) => {
                const isSelected = selected?.id === appt.id;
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
                    <div className="flex items-start gap-3">
                      {/* Chronological Order Number */}
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-mono text-xs font-bold ${
                          appt.status === 'completed'
                            ? 'bg-[#ECFDF5] text-[#065F46]'
                            : 'bg-[#EEDEE7] text-[#32102F]'
                        }`}
                      >
                        #{index + 1}
                      </div>

                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 rounded-md bg-[#F0EDE8] px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-[#1C1C19]">
                            {formatTime(appt.slotStart)} – {formatTime(appt.slotEnd)}
                          </span>
                          <span className="text-xs text-[#4E444B]">{formatDate(appt.slotStart)}</span>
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

                        <p className="mt-1.5 text-sm font-semibold text-[#1C1C19]">
                          {appt.patientName}
                        </p>
                        <p className="mt-0.5 text-xs text-[#4E444B]">
                          {appt.notes || 'No symptom notes entered.'}
                        </p>
                      </div>
                    </div>

                    {appt.status === 'confirmed' ? (
                      <button
                        type="button"
                        disabled={completingId === appt.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleComplete(appt.id);
                        }}
                        className="cursor-pointer rounded-xl bg-[#32102F] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#4A2545] disabled:opacity-50"
                      >
                        {completingId === appt.id ? 'Updating...' : 'Complete'}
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
                  <p className="text-xs font-semibold text-[#924A31]">Patient Record</p>
                  <h3 className="mt-0.5 font-editorial text-2xl font-semibold text-[#1C1C19]">
                    {selected.patientName}
                  </h3>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-2.5 py-1 text-xs font-semibold text-[#065F46]">
                  <Lock className="h-3 w-3" /> Authorized
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#D1C3CB]/60 bg-[#FCF9F4] p-3.5 text-xs">
                <div>
                  <p className="text-[#4E444B]">Appointment Time</p>
                  <p className="mt-0.5 font-mono font-semibold text-[#1C1C19]">
                    {formatTime(selected.slotStart)} – {formatTime(selected.slotEnd)}
                  </p>
                </div>
                <div>
                  <p className="text-[#4E444B]">Date</p>
                  <p className="mt-0.5 inline-flex items-center gap-1 font-semibold text-[#1C1C19]">
                    <CalendarDays className="h-3.5 w-3.5 text-[#924A31]" />
                    {formatDate(selected.slotStart)}
                  </p>
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-[#4E444B]">
                  Patient Symptoms / Clinical Notes
                </p>
                <div className="mt-2 rounded-xl border border-[#D1C3CB]/70 bg-[#F6F3EE] p-4 text-sm leading-relaxed text-[#1C1C19]">
                  {selected.notes
                    ? `"${selected.notes}"`
                    : 'No optional symptom note provided by the patient.'}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#D1C3CB]/60 pt-4 text-xs text-[#4E444B]">
                <span className="inline-flex items-center gap-1.5 font-mono">
                  <Stethoscope className="h-3.5 w-3.5 text-[#32102F]" />
                  {selected.specialty}
                </span>
                <a
                  href={`tel:${selected.patientPhone}`}
                  className="inline-flex items-center gap-1.5 font-semibold text-[#32102F] hover:underline"
                >
                  <PhoneCall className="h-3.5 w-3.5" />
                  {selected.patientPhone}
                </a>
              </div>
            </div>
          ) : (
            <div className="py-12 text-center text-sm text-[#4E444B]">
              Select a patient from the schedule to view their details.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
