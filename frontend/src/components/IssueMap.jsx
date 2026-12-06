import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import L from 'leaflet';
import { CATEGORY_MAP, DEFAULT_MAP_CENTER, SEVERITY_MAP, STATUS_MAP, formatDistance } from '../constants/civic';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default function IssueMap({
  issues = [],
  center = DEFAULT_MAP_CENTER,
  zoom = 12,
  searchCenter = null,
  radiusKm = 5,
  heightClass = 'h-[460px]',
  onSelectIssue = null,
  onMapClick = null,
  detailBasePath = '/issues',
}) {
  const navigate = useNavigate();
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);
  const searchLayerRef = useRef(null);
  const onMapClickRef = useRef(onMapClick);
  const onSelectIssueRef = useRef(onSelectIssue);
  const navigateRef = useRef(navigate);

  onMapClickRef.current = onMapClick;
  onSelectIssueRef.current = onSelectIssue;
  navigateRef.current = navigate;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [center.lat, center.lng],
      zoom,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    searchLayerRef.current = L.layerGroup().addTo(map);

    map.on('click', (evt) => {
      if (onMapClickRef.current) {
        onMapClickRef.current({
          lat: Number(evt.latlng.lat.toFixed(6)),
          lng: Number(evt.latlng.lng.toFixed(6)),
        });
      }
    });

    map.on('popupopen', (evt) => {
      const el = evt.popup.getElement();
      const link = el?.querySelector('[data-issue-route]');
      if (link) {
        link.addEventListener('click', (e) => {
          e.preventDefault();
          const target = link.getAttribute('data-issue-route');
          if (target) navigateRef.current(target);
        });
      }
    });

    mapRef.current = map;

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Render search radius circle & center marker when searchCenter is set
  useEffect(() => {
    const map = mapRef.current;
    const searchGroup = searchLayerRef.current;
    if (!map || !searchGroup) return;

    searchGroup.clearLayers();
    if (searchCenter && typeof searchCenter.lat === 'number' && typeof searchCenter.lng === 'number') {
      const circle = L.circle([searchCenter.lat, searchCenter.lng], {
        radius: radiusKm * 1000,
        color: '#059669',
        weight: 2,
        dashArray: '6 6',
        fillColor: '#10b981',
        fillOpacity: 0.08,
      });
      circle.addTo(searchGroup);

      const centerPin = L.circleMarker([searchCenter.lat, searchCenter.lng], {
        radius: 7,
        color: '#0B1F3A',
        weight: 3,
        fillColor: '#10b981',
        fillOpacity: 1,
      }).bindTooltip(`Search center (${radiusKm} km radius)`);
      centerPin.addTo(searchGroup);
    }
  }, [searchCenter, radiusKm]);

  // Render issue markers
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const bounds = [];

    issues.forEach((issue) => {
      if (issue.latitude == null || issue.longitude == null) return;
      const cat = CATEGORY_MAP[issue.category] || { short: 'OT', label: issue.category };
      const sev = SEVERITY_MAP[issue.severity] || { color: '#475569', label: issue.severity };
      const stat = STATUS_MAP[issue.status] || { label: issue.status };
      const bgColor = issue.status === 'RESOLVED' ? '#059669' : sev.color;

      const icon = L.divIcon({
        className: '',
        html: `<div class="civiclens-marker-pin" style="width:32px;height:32px;background:${bgColor};">${escapeHtml(cat.short)}</div>`,
        iconSize: [32, 32],
        iconAnchor: [16, 16],
        popupAnchor: [0, -16],
      });

      const distLine =
        issue.distance_meters != null
          ? `<div style="font-size:11px;color:#059669;font-weight:600;margin-top:2px;">${escapeHtml(formatDistance(issue.distance_meters))} away</div>`
          : '';

      const popupHtml = `
        <div style="min-width:210px;max-width:250px;">
          <div style="font-size:11px;font-weight:700;color:#64748b;">${escapeHtml(issue.tracking_id)} &bull; ${escapeHtml(cat.label)}</div>
          <div style="font-size:13px;font-weight:700;color:#0f172a;margin:3px 0 4px;">${escapeHtml(issue.title)}</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;font-size:11px;margin-bottom:6px;">
            <span style="background:#f1f5f9;padding:2px 6px;border-radius:4px;font-weight:600;">${escapeHtml(stat.label)}</span>
            <span style="background:#fff7ed;color:#c2410c;padding:2px 6px;border-radius:4px;font-weight:600;">${escapeHtml(sev.label)}</span>
          </div>
          ${distLine}
          <div style="font-size:11px;color:#475569;margin-top:4px;">${escapeHtml(issue.address_text || '')}</div>
          <a href="${detailBasePath}/${issue.id}" data-issue-route="${detailBasePath}/${issue.id}" style="display:inline-block;margin-top:8px;font-size:12px;font-weight:600;color:#059669;text-decoration:none;">Inspect Issue &rarr;</a>
        </div>
      `;

      const marker = L.marker([issue.latitude, issue.longitude], { icon }).bindPopup(popupHtml);
      marker.on('click', () => {
        if (onSelectIssueRef.current) onSelectIssueRef.current(issue);
      });
      marker.addTo(group);
      bounds.push([issue.latitude, issue.longitude]);
    });

    if (searchCenter && typeof searchCenter.lat === 'number') {
      map.setView([searchCenter.lat, searchCenter.lng], zoom);
    } else if (bounds.length === 1) {
      map.setView(bounds[0], zoom);
    } else if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 });
    }
  }, [issues, searchCenter, zoom, detailBasePath]);

  return (
    <div className={`relative w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-sm ${heightClass}`}>
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
}
