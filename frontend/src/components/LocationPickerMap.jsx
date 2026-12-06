import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Crosshair, MapPin, AlertCircle, CheckCircle2 } from 'lucide-react';
import { DEFAULT_MAP_CENTER } from '../constants/civic';

export default function LocationPickerMap({
  latitude,
  longitude,
  onChange,
  heightClass = 'h-72',
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsStatus, setGpsStatus] = useState(null); // { type: 'success' | 'error', text }

  const activeLat = latitude ?? DEFAULT_MAP_CENTER.lat;
  const activeLng = longitude ?? DEFAULT_MAP_CENTER.lng;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [activeLat, activeLng],
      zoom: 14,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const pinIcon = L.divIcon({
      className: '',
      html: `<div style="width:28px;height:28px;border-radius:9999px;background:#059669;border:3px solid #ffffff;box-shadow:0 4px 12px rgba(11,31,58,0.45);"></div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });

    const marker = L.marker([activeLat, activeLng], {
      draggable: true,
      icon: pinIcon,
    }).addTo(map);

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      onChangeRef.current({
        latitude: Number(pos.lat.toFixed(6)),
        longitude: Number(pos.lng.toFixed(6)),
      });
    });

    map.on('click', (evt) => {
      const lat = Number(evt.latlng.lat.toFixed(6));
      const lng = Number(evt.latlng.lng.toFixed(6));
      marker.setLatLng([lat, lng]);
      onChangeRef.current({ latitude: lat, longitude: lng });
    });

    mapRef.current = map;
    markerRef.current = marker;

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (markerRef.current && mapRef.current && latitude != null && longitude != null) {
      markerRef.current.setLatLng([latitude, longitude]);
      mapRef.current.panTo([latitude, longitude]);
    }
  }, [latitude, longitude]);

  const handleDetectGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus({
        type: 'error',
        text: 'Browser geolocation is unavailable. Click directly on the map to pin the issue location.',
      });
      return;
    }
    setGpsLoading(true);
    setGpsStatus(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        onChange({ latitude: lat, longitude: lng });
        setGpsLoading(false);
        setGpsStatus({
          type: 'success',
          text: `GPS location captured (±${Math.round(pos.coords.accuracy)} m accuracy). Drag pin to fine-tune.`,
        });
      },
      (err) => {
        setGpsLoading(false);
        const msg =
          err.code === err.PERMISSION_DENIED
            ? 'Location permission was declined. Please click on the map below to set the pin manually.'
            : 'Unable to determine GPS fix. Please select the exact spot manually on the map.';
        setGpsStatus({ type: 'error', text: msg });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
          <MapPin className="h-4 w-4 text-emerald-600" />
          <span>Click anywhere on the map or drag the green pin to set exact coordinates.</span>
        </div>
        <button
          type="button"
          onClick={handleDetectGps}
          disabled={gpsLoading}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B1F3A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition"
        >
          <Crosshair className={`h-3.5 w-3.5 text-emerald-400 ${gpsLoading ? 'animate-spin' : ''}`} />
          {gpsLoading ? 'Detecting GPS...' : 'Use My GPS Location'}
        </button>
      </div>

      {gpsStatus && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
            gpsStatus.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-amber-200 bg-amber-50 text-amber-800'
          }`}
        >
          {gpsStatus.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
          )}
          <span>{gpsStatus.text}</span>
        </div>
      )}

      <div className={`w-full overflow-hidden rounded-2xl border border-slate-200 shadow-sm ${heightClass}`}>
        <div ref={containerRef} className="h-full w-full" />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Latitude</label>
          <input
            type="number"
            step="0.000001"
            value={latitude ?? ''}
            onChange={(e) => {
              const val = parseFloat(e.target.value);
              if (!Number.isNaN(val)) onChange({ latitude: val, longitude: activeLng });
            }}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Longitude</label>
          <input
            type="number"
            step="0.000001"
            value={longitude ?? ''}
            onChange={(e) => {
              const val = parseFloat(e.target.value);
              if (!Number.isNaN(val)) onChange({ latitude: activeLat, longitude: val });
            }}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
          />
        </div>
      </div>
    </div>
  );
}

