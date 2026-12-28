import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { ExternalLink, Layers, Navigation } from 'lucide-react';
import type { AmbulanceRequest } from '../types';

export function lastFourDigits(vehicleNumber: string): string {
  const digits = vehicleNumber.replace(/\D/g, '');
  return digits.slice(-4) || vehicleNumber.slice(-4);
}

interface Props {
  centerLat: number;
  centerLng: number;
  /** Optional single active ambulance trip to track (Ambulance -> House, then Ambulance -> Hospital) */
  trackedRequest?: AmbulanceRequest | null;
  /** Used only before an ambulance is confirmed (previewing patient's exact GPS location) */
  previewPatientLocation?: { lat: number; lng: number; label?: string } | null;
  heightClass?: string;
}

function makeAmbulanceIcon(last4: string, returningToHospital: boolean) {
  const bg = returningToHospital ? '#047857' : '#B91C1C';
  return L.divIcon({
    className: 'smartcare-amb-gps-pin',
    html: `<div style="position:relative;display:inline-flex;align-items:center;gap:5px;background:${bg};color:#fff;padding:5px 10px;border-radius:9999px;border:2.5px solid #fff;font-size:12px;font-weight:800;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.38);">
      <span>🚑</span>
      <span style="font-family:monospace;letter-spacing:0.5px;">#${last4}</span>
    </div>`,
    iconSize: [86, 32],
    iconAnchor: [43, 16],
  });
}

function makeHouseIcon() {
  return L.divIcon({
    className: 'smartcare-house-gps-pin',
    html: `<div style="display:inline-flex;align-items:center;gap:4px;background:#2563EB;color:#fff;padding:4px 9px;border-radius:9999px;border:2.5px solid #fff;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 3px 10px rgba(0,0,0,0.35);">
      <span>🏠</span>
      <span>House</span>
    </div>`,
    iconSize: [78, 28],
    iconAnchor: [39, 14],
  });
}

function makeHospitalIcon() {
  return L.divIcon({
    className: 'smartcare-hosp-gps-pin',
    html: `<div style="display:inline-flex;align-items:center;gap:4px;background:#32102F;color:#fff;padding:4px 9px;border-radius:9999px;border:2.5px solid #fff;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 3px 10px rgba(0,0,0,0.35);">
      <span>+</span>
      <span>Hospital</span>
    </div>`,
    iconSize: [86, 28],
    iconAnchor: [43, 14],
  });
}

export function AmbulanceTrackerMap({
  centerLat,
  centerLng,
  trackedRequest,
  previewPatientLocation,
  heightClass = 'h-80',
}: Props) {
  const [mapStyle, setMapStyle] = useState<'roadmap' | 'hybrid'>('roadmap');
  const [clientRoadCoords, setClientRoadCoords] = useState<[number, number][]>([]);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const overlayLayerRef = useRef<L.LayerGroup | null>(null);
  const lastFittedIdRef = useRef<string | null>(null);

  // If server hasn't sent real road coordinates yet, fetch real road polyline from OSRM directly
  useEffect(() => {
    const amb = trackedRequest?.ambulance || trackedRequest?.offeredAmbulance;
    if (!trackedRequest || !amb) {
      setClientRoadCoords([]);
      return;
    }
    if (trackedRequest.routeCoordinates && trackedRequest.routeCoordinates.length > 2) {
      setClientRoadCoords([]);
      return;
    }
    const returning = trackedRequest.status === 'picked_up' && Boolean(trackedRequest.destinationHospital);
    const toLat = returning ? trackedRequest.destinationHospital!.lat : trackedRequest.pickupLat;
    const toLng = returning ? trackedRequest.destinationHospital!.lng : trackedRequest.pickupLng;

    let cancelled = false;
    fetch(
      `https://router.project-osrm.org/route/v1/driving/${amb.lng},${amb.lat};${toLng},${toLat}?overview=full&geometries=geojson`,
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled) return;
        const coords = data?.routes?.[0]?.geometry?.coordinates as [number, number][] | undefined;
        if (coords && coords.length >= 2) {
          setClientRoadCoords(coords.map(([lng, lat]) => [lat, lng]));
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [
    trackedRequest?.id,
    trackedRequest?.status,
    trackedRequest?.ambulance?.id,
    trackedRequest?.offeredAmbulance?.id,
    trackedRequest?.routeCoordinates?.length,
  ]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [centerLat, centerLng],
      zoom: 13,
      scrollWheelZoom: true,
    });

    tileLayerRef.current = L.tileLayer(
      'https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
      {
        maxZoom: 20,
        attribution: 'Map data &copy; Google',
      },
    ).addTo(map);

    overlayLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      overlayLayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const lyrs = mapStyle === 'hybrid' ? 'y' : 'm';
    tileLayerRef.current = L.tileLayer(
      `https://mt1.google.com/vt/lyrs=${lyrs}&x={x}&y={y}&z={z}`,
      {
        maxZoom: 20,
        attribution: 'Map data &copy; Google',
      },
    ).addTo(map);
  }, [mapStyle]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = overlayLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    if (trackedRequest) {
      const returningToHospital = trackedRequest.status === 'picked_up';
      const amb = trackedRequest.ambulance || trackedRequest.offeredAmbulance;
      const hosp = trackedRequest.destinationHospital;
      const boundsPoints: [number, number][] = [];

      // Always show patient's exact house location
      L.marker([trackedRequest.pickupLat, trackedRequest.pickupLng], {
        icon: makeHouseIcon(),
      })
        .bindPopup(
          `<div style="font-size:12px;line-height:1.45">
            <strong>Patient House Location</strong><br/>
            ${trackedRequest.callerName ? `${trackedRequest.callerName}<br/>` : ''}
            ${trackedRequest.pickupLandmark}<br/>
            <span style="font-family:monospace;color:#4E444B">${trackedRequest.pickupLat.toFixed(5)}, ${trackedRequest.pickupLng.toFixed(5)}</span>
          </div>`,
        )
        .addTo(layer);

      // Show destination hospital marker
      if (hosp) {
        L.marker([hosp.lat, hosp.lng], {
          icon: makeHospitalIcon(),
        })
          .bindPopup(
            `<div style="font-size:12px;line-height:1.45">
              <strong>${hosp.name}</strong><br/>
              Destination Hospital ER
            </div>`,
          )
          .addTo(layer);
      }

      // Show ONLY this particular ambulance + active route line
      if (amb) {
        const last4 = lastFourDigits(amb.vehicleNumber);
        L.marker([amb.lat, amb.lng], {
          icon: makeAmbulanceIcon(last4, returningToHospital),
          zIndexOffset: 600,
        })
          .bindPopup(
            `<div style="font-size:12px;line-height:1.45">
              <strong>Ambulance #${last4}</strong><br/>
              Status: <strong>${returningToHospital ? 'Returning to Hospital' : 'Going to Patient House'}</strong><br/>
              Driver: ${amb.driverName}<br/>
              Current GPS: <span style="font-family:monospace">${amb.lat.toFixed(5)}, ${amb.lng.toFixed(5)}</span>
            </div>`,
          )
          .addTo(layer);

        boundsPoints.push([amb.lat, amb.lng]);

        const serverRoad =
          trackedRequest.routeCoordinates && trackedRequest.routeCoordinates.length >= 2
            ? trackedRequest.routeCoordinates
            : null;
        const fallbackDest: [number, number] =
          returningToHospital && hosp
            ? [hosp.lat, hosp.lng]
            : [trackedRequest.pickupLat, trackedRequest.pickupLng];
        const roadPath: [number, number][] = serverRoad
          ? [[amb.lat, amb.lng], ...serverRoad.slice(1)]
          : clientRoadCoords.length >= 2
            ? [[amb.lat, amb.lng], ...clientRoadCoords.slice(1)]
            : [[amb.lat, amb.lng], fallbackDest];

        boundsPoints.push(fallbackDest);

        // Google Maps-style crisp road route (outer dark casing + bright road line)
        const strokeColor = returningToHospital ? '#059669' : '#DC2626';
        const casingColor = returningToHospital ? '#064E3B' : '#7F1D1D';

        L.polyline(roadPath, {
          color: casingColor,
          weight: 8,
          opacity: 0.75,
          lineJoin: 'round',
          lineCap: 'round',
        }).addTo(layer);

        L.polyline(roadPath, {
          color: strokeColor,
          weight: 4.5,
          opacity: 0.98,
          lineJoin: 'round',
          lineCap: 'round',
        }).addTo(layer);
      } else {
        boundsPoints.push([trackedRequest.pickupLat, trackedRequest.pickupLng]);
      }

      // Fit map cleanly when switching to a new request or when phase switches (on_the_way -> picked_up)
      const fitKey = `${trackedRequest.id}:${trackedRequest.status}`;
      if (lastFittedIdRef.current !== fitKey && boundsPoints.length > 0) {
        lastFittedIdRef.current = fitKey;
        if (boundsPoints.length === 1) {
          map.setView(boundsPoints[0], 14, { animate: true });
        } else {
          map.fitBounds(L.latLngBounds(boundsPoints), { padding: [55, 55], maxZoom: 15 });
        }
      }
      return;
    }

    // Preview mode (patient's exact GPS house location before confirming ambulance)
    if (previewPatientLocation) {
      L.marker([previewPatientLocation.lat, previewPatientLocation.lng], {
        icon: makeHouseIcon(),
      })
        .bindPopup(
          `<div style="font-size:12px">
            <strong>Your Exact GPS Location</strong><br/>
            <span style="font-family:monospace">${previewPatientLocation.lat.toFixed(5)}, ${previewPatientLocation.lng.toFixed(5)}</span>
          </div>`,
        )
        .addTo(layer);
      map.setView([previewPatientLocation.lat, previewPatientLocation.lng], 14, { animate: true });
    }
  }, [trackedRequest, previewPatientLocation, clientRoadCoords]);

  const returningToHospital = trackedRequest?.status === 'picked_up';
  const activeAmb = trackedRequest?.ambulance || trackedRequest?.offeredAmbulance;
  const googleMapsUrl =
    trackedRequest && activeAmb
      ? returningToHospital && trackedRequest.destinationHospital
        ? `https://www.google.com/maps/dir/?api=1&origin=${activeAmb.lat},${activeAmb.lng}&destination=${trackedRequest.destinationHospital.lat},${trackedRequest.destinationHospital.lng}&travelmode=driving`
        : `https://www.google.com/maps/dir/?api=1&origin=${activeAmb.lat},${activeAmb.lng}&destination=${trackedRequest.pickupLat},${trackedRequest.pickupLng}&travelmode=driving`
      : previewPatientLocation
        ? `https://www.google.com/maps?q=${previewPatientLocation.lat},${previewPatientLocation.lng}`
        : `https://www.google.com/maps?q=${centerLat},${centerLng}`;

  return (
    <div className="overflow-hidden rounded-2xl border border-[#D1C3CB] bg-white">
      <div className="relative">
        <div ref={containerRef} className={`w-full ${heightClass}`} />

        <div className="absolute right-3 top-3 z-[400] flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMapStyle((s) => (s === 'roadmap' ? 'hybrid' : 'roadmap'))}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#D1C3CB] bg-white/95 px-2.5 py-1.5 text-[11px] font-semibold text-[#1C1C19] shadow-sm hover:bg-[#F0EDE8]"
          >
            <Layers className="h-3.5 w-3.5 text-[#32102F]" />
            {mapStyle === 'roadmap' ? 'Satellite' : 'Map'}
          </button>
          <a
            href={googleMapsUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-lg bg-[#32102F] px-2.5 py-1.5 text-[11px] font-semibold text-white shadow-sm hover:bg-[#4A2545]"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Google Maps
          </a>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#D1C3CB]/70 bg-[#FCF9F4] px-4 py-2 text-[11px] text-[#4E444B]">
        <div className="flex flex-wrap items-center gap-3">
          {trackedRequest ? (
            returningToHospital ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#065F46]">
                <span className="h-2.5 w-2.5 rounded-full bg-[#047857]" />
                Patient Picked Up · Route Lined Back to Hospital
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#7F1D1D]">
                <span className="h-2.5 w-2.5 rounded-full bg-[#B91C1C]" />
                En Route · Route Lined to Patient&apos;s House
              </span>
            )
          ) : (
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="h-2.5 w-2.5 rounded-full bg-[#2563EB]" />
              Your Exact GPS Pickup Point
            </span>
          )}
        </div>
        <span className="inline-flex items-center gap-1 font-mono text-[10px]">
          <Navigation className="h-3 w-3 text-[#047857]" />
          Live GPS
        </span>
      </div>
    </div>
  );
}
