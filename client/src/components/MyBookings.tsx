import { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Lock, Search, XCircle } from 'lucide-react';
import { api } from '../api';
import type { Appointment } from '../types';

interface Props {
  defaultPhone?: string;
  refreshSignal: number;
  onCancelled: () => void;
}

export function MyBookings({ defaultPhone = '+91-99001-12233', refreshSignal, onCancelled }: Props) {
  const [phone, setPhone] = useState(defaultPhone);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async (phoneQuery: string) => {
    if (!phoneQuery.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAppointments({ phone: phoneQuery.trim() });
      setAppointments(res.appointments);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not fetch bookings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setPhone(defaultPhone);
    load(defaultPhone);
  }, [defaultPhone, refreshSignal]);

  const handleCancel = async (id: string) => {
    try {
      await api.cancelAppointment(id);
      await load(phone);
      onCancelled();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel booking.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#D1C3CB] bg-white p-5">
        <h2 className="font-editorial text-xl font-semibold text-[#1C1C19]">
          Your Confirmed Appointments
        </h2>
        <p className="mt-1 text-xs text-[#4E444B]">
          Look up bookings by mobile number. Cancelling immediately frees the slot in PostgreSQL for other patients.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            load(phone);
          }}
          className="mt-3 flex gap-2"
        >
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+91-99001-12233"
            className="flex-1 rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] px-3.5 py-2 font-mono text-sm focus:border-[#32102F] focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#32102F] px-5 py-2 text-sm font-semibold text-white hover:bg-[#4A2545]"
          >
            <Search className="h-4 w-4" />
            Lookup
          </button>
        </form>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {appointments.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No appointments found for <strong>{phone}</strong> yet.
        </div>
      ) : (
        <div className="space-y-3">
          {appointments.map((a) => (
            <div
              key={a.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ${
                      a.status === 'confirmed'
                        ? 'bg-emerald-100 text-emerald-900'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {a.status === 'confirmed' ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : (
                      <XCircle className="h-3 w-3" />
                    )}
                    {a.status}
                  </span>
                  <span className="text-xs text-slate-400">{a.id}</span>
                  {a.hasEncryptedNotes && (
                    <span className="inline-flex items-center gap-1 text-xs text-teal-700">
                      <Lock className="h-3 w-3" /> Encrypted note stored
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-base font-bold text-slate-900">
                  {a.doctorName} · {a.specialty}
                </p>
                <p className="text-xs text-slate-600">{a.hospitalName}</p>
                <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-teal-800">
                  <Calendar className="h-3.5 w-3.5" />
                  {new Date(a.slotStart).toLocaleString('en-IN', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                    timeZone: 'Asia/Kolkata',
                  })}
                </p>
              </div>

              {a.status === 'confirmed' && (
                <button
                  type="button"
                  onClick={() => handleCancel(a.id)}
                  className="cursor-pointer rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-bold text-red-700 hover:bg-red-100"
                >
                  Cancel & Release Slot
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
