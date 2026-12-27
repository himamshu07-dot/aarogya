import { PhoneCall, Siren, WifiOff } from 'lucide-react';

interface Props {
  isOffline: boolean;
  onOpenEmergency: () => void;
  hasActiveEmergency: boolean;
  compact?: boolean;
}

export function EmergencyBanner({
  isOffline,
  onOpenEmergency,
  hasActiveEmergency,
  compact = false,
}: Props) {
  return (
    <div className="sticky top-0 z-50 bg-[#B91C1C] text-white shadow-xs">
      <div className="mx-auto flex max-w-[1160px] flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs sm:px-6 sm:text-[13px]">
        <div className="flex items-center gap-2 font-semibold tracking-tight">
          <Siren className="h-4 w-4 shrink-0 animate-pulse text-[#FEF3C7]" />
          <span>Medical Emergency? No login needed.</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="tel:112"
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-white px-3.5 py-1 font-bold text-[#B91C1C] transition hover:bg-[#FEE2E2]"
          >
            <PhoneCall className="h-3.5 w-3.5" />
            Call 112
          </a>
          <a
            href="tel:108"
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-white px-3.5 py-1 font-bold text-[#B91C1C] transition hover:bg-[#FEE2E2]"
          >
            <PhoneCall className="h-3.5 w-3.5" />
            Call 108
          </a>
          {!compact && (
            <button
              type="button"
              onClick={onOpenEmergency}
              className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-full border border-white/60 bg-[#991B1B] px-3.5 py-1 font-semibold text-white transition hover:bg-[#7F1D1D]"
            >
              <Siren className="h-3.5 w-3.5" />
              {hasActiveEmergency ? 'View Active Ambulance' : '1-Tap Request Ambulance'}
            </button>
          )}
        </div>
      </div>

      {isOffline && (
        <div className="border-t border-white/20 bg-[#7F1D1D] px-4 py-1.5 text-center text-xs font-medium text-[#FEF3C7]">
          <span className="inline-flex items-center gap-1.5">
            <WifiOff className="h-3.5 w-3.5" />
            Weak or offline connection detected. Live hospital data may be unavailable — call{' '}
            <a href="tel:112" className="font-bold underline">112</a> or{' '}
            <a href="tel:108" className="font-bold underline">108</a> directly for immediate help.
          </span>
        </div>
      )}
    </div>
  );
}
