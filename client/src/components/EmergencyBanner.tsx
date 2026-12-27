import { PhoneCall, Siren, WifiOff } from 'lucide-react';

interface Props {
  isOffline: boolean;
  onOpenEmergency: () => void;
  hasActiveEmergency: boolean;
}

export function EmergencyBanner({ isOffline, onOpenEmergency, hasActiveEmergency }: Props) {
  return (
    <div className="sticky top-0 z-50 bg-red-700 text-white shadow-md">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs sm:text-sm">
        <div className="flex items-center gap-2 font-semibold">
          <Siren className="h-4 w-4 shrink-0 animate-pulse text-amber-200" />
          <span>Medical Emergency? No login or payment needed.</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="tel:112"
            className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 font-bold text-red-700 shadow-xs transition hover:bg-red-50"
          >
            <PhoneCall className="h-3.5 w-3.5" />
            Call 112
          </a>
          <a
            href="tel:108"
            className="inline-flex items-center gap-1 rounded-md bg-amber-300 px-2.5 py-1 font-bold text-slate-950 shadow-xs transition hover:bg-amber-200"
          >
            <PhoneCall className="h-3.5 w-3.5" />
            Call 108
          </a>
          <button
            type="button"
            onClick={onOpenEmergency}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-white/40 bg-red-900/70 px-3 py-1 font-bold text-white transition hover:bg-red-950"
          >
            <Siren className="h-3.5 w-3.5" />
            {hasActiveEmergency ? 'View Active Ambulance' : '1-Tap Request Ambulance'}
          </button>
        </div>
      </div>

      {isOffline && (
        <div className="border-t border-red-500/50 bg-red-950 px-3 py-1.5 text-center text-xs font-medium text-amber-200">
          <span className="inline-flex items-center gap-1.5">
            <WifiOff className="h-3.5 w-3.5" />
            Weak or offline connection detected. Live hospital data may be unavailable — call{' '}
            <a href="tel:112" className="underline font-bold">112</a> or{' '}
            <a href="tel:108" className="underline font-bold">108</a> directly for immediate help.
          </span>
        </div>
      )}
    </div>
  );
}
