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
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <MapPin className="h-4 w-4 text-teal-700" />
          <span>Your Location</span>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-normal text-slate-600">
            {location.lat.toFixed(4)}, {location.lng.toFixed(4)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleUseGps}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-xs font-semibold text-teal-800 transition hover:bg-teal-100"
          >
            <LocateFixed className="h-3.5 w-3.5" />
            Use GPS
          </button>
          <button
            type="button"
            onClick={() => setShowMap((v) => !v)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            <Navigation className="h-3.5 w-3.5" />
            {showMap ? 'Hide Map Pin' : 'Place Pin on Map'}
          </button>
        </div>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">
            Quick Bengaluru Landmark (Fallback)
          </label>
          <select
            value={landmarks.find((l) => l.name === location.landmark)?.id || ''}
            onChange={(e) => handleSelectLandmark(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-800 focus:border-teal-600 focus:outline-none"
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
          <label className="mb-1 block text-xs font-medium text-slate-600">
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
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:border-teal-600 focus:outline-none"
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
