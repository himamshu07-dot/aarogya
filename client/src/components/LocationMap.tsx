import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { RankedHospital } from '../types';

interface Props {
  lat: number;
  lng: number;
  hospitals?: RankedHospital[];
  interactive?: boolean;
  heightClass?: string;
  onPinMove?: (lat: number, lng: number) => void;
}

const userIcon = L.divIcon({
  className: 'smartcare-user-pin',
  html: `<div style="width:18px;height:18px;border-radius:9999px;background:#dc2626;border:3px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.4);"></div>`,
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

const hospitalIcon = L.divIcon({
  className: 'smartcare-hosp-pin',
  html: `<div style="width:22px;height:22px;border-radius:6px;background:#0f766e;color:#fff;font-weight:800;font-size:13px;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);">+</div>`,
  iconSize: [22, 22],
  iconAnchor: [11, 11],
});

export function LocationMap({
  lat,
  lng,
  hospitals = [],
  interactive = true,
  heightClass = 'h-64',
  onPinMove,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const userMarkerRef = useRef<L.Marker | null>(null);
  const hospitalLayerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [lat, lng],
      zoom: 13,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    const marker = L.marker([lat, lng], {
      icon: userIcon,
      draggable: interactive,
    }).addTo(map);
    marker.bindTooltip('Your Location (drag or tap map to adjust)', { direction: 'top' });

    if (interactive && onPinMove) {
      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        onPinMove(Number(pos.lat.toFixed(5)), Number(pos.lng.toFixed(5)));
      });
      map.on('click', (e: L.LeafletMouseEvent) => {
        marker.setLatLng(e.latlng);
        onPinMove(Number(e.latlng.lat.toFixed(5)), Number(e.latlng.lng.toFixed(5)));
      });
    }

    hospitalLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    userMarkerRef.current = marker;

    return () => {
      map.remove();
      mapRef.current = null;
      userMarkerRef.current = null;
      hospitalLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (mapRef.current && userMarkerRef.current) {
      userMarkerRef.current.setLatLng([lat, lng]);
      mapRef.current.setView([lat, lng], mapRef.current.getZoom(), { animate: true });
    }
  }, [lat, lng]);

  useEffect(() => {
    const layer = hospitalLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    for (const h of hospitals) {
      const m = L.marker([h.lat, h.lng], { icon: hospitalIcon }).addTo(layer);
      m.bindPopup(
        `<div style="font-size:12px;line-height:1.4">
          <strong>${h.name}</strong><br/>
          ${h.reasonSummary}<br/>
          <span style="color:#0f766e;font-weight:600">Score: ${Math.round(h.score * 100)}/100</span>
        </div>`,
      );
    }
  }, [hospitals]);

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-xs">
      <div ref={containerRef} className={`w-full ${heightClass}`} />
      {interactive && (
        <div className="border-t border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-500">
          GPS failed or inaccurate? Tap anywhere on the map or drag the red pin to set your exact pickup/search point.
        </div>
      )}
    </div>
  );
}
