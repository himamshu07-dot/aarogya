import { useState } from 'react';
import { LocateFixed, MapPin, Navigation } from 'lucide-react';
import type { Landmark, RankedHospital, UserLocation } from '../types';
import { LocationMap } from './LocationMap';

interface Props {
  location: UserLocation;
  landmarks: Landmark[];
  hospitals?: RankedHospital[];
  onChange: (next: UserLocation) => void;
  defaultMapOpen?: boolean;
}

export function LocationSelector({
  location,
  landmarks,
  hospitals = [],
  onChange,
  defaultMapOpen = false,
}: Props) {
  const [showMap, setShowMap] = useState(defaultMapOpen);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [customLandmark, setCustomLandmark] = useState(location.landmark);

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('GPS is unavailable in this browser. Pick a landmark or drop a pin below.');
      setShowMap(true);
      return;
    }
    setGpsStatus('Requesting GPS...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        setGpsStatus('GPS coordinates locked.');
        setCustomLandmark(`GPS (${lat}, ${lng})`);
        onChange({ lat, lng, landmark: `GPS (${lat}, ${lng})`, source: 'gps' });
      },
      () => {
        setGpsStatus('Location permission denied or GPS signal weak — pick a landmark or tap the map.');
        setShowMap(true);
      },
      { timeout: 6000 },
    );
  };

  const handleSelectLandmark = (id: string) => {
    const found = landmarks.find((l) => l.id === id);
    if (!found) return;
    setCustomLandmark(found.name);
    setGpsStatus(null);
    onChange({ lat: found.lat, lng: found.lng, landmark: found.name, source: 'landmark' });
  };

  return (
    <div className="space-y-3 rounded-2xl border border-[#D1C3CB] bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#1C1C19]">
          <MapPin className="h-4 w-4 text-[#924A31]" />
          <span>Your Location</span>
          <span className="rounded-full bg-[#F0EDE8] px-2.5 py-0.5 font-mono text-xs font-normal tabular-nums text-[#4E444B]">
            {location.lat.toFixed(4)}, {location.lng.toFixed(4)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleUseGps}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#D1C3CB] bg-[#EEDEE7] px-3 py-1.5 text-xs font-semibold text-[#32102F] transition hover:bg-[#F7DFF2]"
          >
            <LocateFixed className="h-3.5 w-3.5" />
            Use GPS
          </button>
          <button
            type="button"
            onClick={() => setShowMap((v) => !v)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] px-3 py-1.5 text-xs font-semibold text-[#1C1C19] transition hover:bg-[#F0EDE8]"
          >
            <Navigation className="h-3.5 w-3.5" />
            {showMap ? 'Hide Map Pin' : 'Place Pin on Map'}
          </button>
        </div>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-medium text-[#4E444B]">
            Quick Bengaluru Landmark (Fallback)
          </label>
          <select
            value={landmarks.find((l) => l.name === location.landmark)?.id || ''}
            onChange={(e) => handleSelectLandmark(e.target.value)}
            className="w-full rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] px-3 py-2 text-sm text-[#1C1C19] focus:border-[#32102F] focus:bg-white focus:outline-none"
          >
            <option value="">Select a nearby landmark...</option>
            {landmarks.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} ({l.area})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[#4E444B]">
            Exact Landmark / Gate / Apartment Note
          </label>
          <input
            type="text"
            value={customLandmark}
            onChange={(e) => {
              setCustomLandmark(e.target.value);
              onChange({ ...location, landmark: e.target.value || 'Pinned location' });
            }}
            placeholder="e.g., Near Sony Signal, Gate 2"
            className="w-full rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] px-3 py-2 text-sm text-[#1C1C19] focus:border-[#32102F] focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      {gpsStatus && (
        <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">{gpsStatus}</p>
      )}

      {showMap && (
        <LocationMap
          lat={location.lat}
          lng={location.lng}
          hospitals={hospitals}
          interactive
          onPinMove={(lat, lng) =>
            onChange({
              lat,
              lng,
              landmark: customLandmark || `Pinned (${lat}, ${lng})`,
              source: 'pin',
            })
          }
        />
      )}
    </div>
  );
}
