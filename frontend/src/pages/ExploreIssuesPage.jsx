import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Camera,
  Crosshair,
  Filter,
  MapPin,
  Search,
  ThumbsUp,
  Users,
  X,
} from 'lucide-react';
import { issuesApi } from '../api/client';
import {
  DEFAULT_MAP_CENTER,
  ISSUE_CATEGORIES,
  ISSUE_SEVERITIES,
  ISSUE_STATUSES,
  formatDateTime,
  formatDistance,
} from '../constants/civic';
import IssueMap from '../components/IssueMap';
import MapLegend from '../components/MapLegend';
import StatusBadge from '../components/StatusBadge';
import SeverityBadge from '../components/SeverityBadge';
import AiStatusBadge from '../components/AiStatusBadge';
import LoadingState from '../components/LoadingState';
import EmptyState from '../components/EmptyState';
import ErrorBanner from '../components/ErrorBanner';

export default function ExploreIssuesPage() {
  const [issues, setIssues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [severity, setSeverity] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Geospatial 5 km search state
  const [nearbyMode, setNearbyMode] = useState(false);
  const [searchCenter, setSearchCenter] = useState(null);
  const [radiusKm, setRadiusKm] = useState(5);
  const [gpsNotice, setGpsNotice] = useState('');

  const fetchIssues = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {
        search: search.trim() || undefined,
        category: category || undefined,
        severity: severity || undefined,
        status: statusFilter || undefined,
      };
      if (nearbyMode && searchCenter) {
        const res = await issuesApi.nearby({
          ...params,
          lat: searchCenter.lat,
          lng: searchCenter.lng,
          radius_km: radiusKm,
        });
        setIssues(res.results || []);
      } else {
        const res = await issuesApi.list({ ...params, page_size: 50 });
        setIssues(res.results || res || []);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [search, category, severity, statusFilter, nearbyMode, searchCenter, radiusKm]);

  useEffect(() => {
    fetchIssues();
  }, [fetchIssues]);

  const handleUseMyGps = () => {
    setGpsNotice('');
    if (!navigator.geolocation) {
      setGpsNotice('GPS unavailable — click directly on the map to set a 5 km search pin.');
      setNearbyMode(true);
      setSearchCenter({ lat: DEFAULT_MAP_CENTER.lat, lng: DEFAULT_MAP_CENTER.lng });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setSearchCenter({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
        setNearbyMode(true);
      },
      () => {
        setGpsNotice(
          'Location permission declined. Showing 5 km radius around central district — click anywhere on the map to move the search pin.'
        );
        setSearchCenter({ lat: DEFAULT_MAP_CENTER.lat, lng: DEFAULT_MAP_CENTER.lng });
        setNearbyMode(true);
      },
      { timeout: 8000 }
    );
  };

  const clearRadius = () => {
    setNearbyMode(false);
    setSearchCenter(null);
    setGpsNotice('');
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-600">
            Geospatial Public Explorer
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-slate-900 sm:text-3xl">
            Nearby Civic Issues Map
          </h1>
          <p className="text-sm text-slate-500">
            Search issues within a 5 km PostGIS/geospatial radius, filter by severity or status,
            and confirm existing reports.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {!nearbyMode ? (
            <button
              type="button"
              onClick={handleUseMyGps}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0B1F3A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 transition"
            >
              <Crosshair className="h-4 w-4 text-emerald-400" />
              Search Within 5 km
            </button>
          ) : (
            <button
              type="button"
              onClick={clearRadius}
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 transition"
            >
              <X className="h-4 w-4" />
              Clear {radiusKm} km Filter
            </button>
          )}
          <Link
            to="/report"
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 transition"
          >
            <Camera className="h-4 w-4" />
            Report Issue
          </Link>
        </div>
      </div>

      {/* Category Quick Chips */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setCategory('')}
          className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
            category === ''
              ? 'bg-[#0B1F3A] text-white shadow-sm'
              : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
          }`}
        >
          All Categories
        </button>
        {ISSUE_CATEGORIES.map((c) => (
          <button
            key={c.value}
            type="button"
            onClick={() => setCategory(category === c.value ? '' : c.value)}
            className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              category === c.value
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'border border-slate-200 bg-white text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/50'
            }`}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: category === c.value ? '#ffffff' : c.color }}
            />
            {c.label}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-4">
            <Search className="absolute top-3 left-3.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tracking ID, street, or keyword..."
              className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div className="md:col-span-3">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            >
              <option value="">All Categories</option>
              {ISSUE_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            >
              <option value="">All Severities</option>
              {ISSUE_SEVERITIES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            >
              <option value="">All Statuses</option>
              {ISSUE_STATUSES.map((st) => (
                <option key={st.value} value={st.value}>
                  {st.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <Filter className="h-3.5 w-3.5 text-emerald-600" />
            <span>
              Tip: Click anywhere on the map to run a{' '}
              <strong>{radiusKm} km radius search</strong> around that spot.
            </span>
          </div>
          {nearbyMode && (
            <div className="flex items-center gap-2">
              <span className="font-semibold text-emerald-700">Radius:</span>
              {[1, 3, 5, 10].map((km) => (
                <button
                  key={km}
                  type="button"
                  onClick={() => setRadiusKm(km)}
                  className={`rounded-lg px-2.5 py-1 font-semibold ${
                    radiusKm === km
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {km} km
                </button>
              ))}
            </div>
          )}
        </div>

        {gpsNotice && (
          <p className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800">
            {gpsNotice}
          </p>
        )}
      </div>

      <ErrorBanner message={error} onRetry={fetchIssues} />

      {/* Interactive Map */}
      <div className="space-y-2.5">
        <IssueMap
          issues={issues}
          searchCenter={nearbyMode ? searchCenter : null}
          radiusKm={radiusKm}
          heightClass="h-[430px]"
          onMapClick={(coords) => {
            setSearchCenter(coords);
            setNearbyMode(true);
          }}
        />
        <MapLegend showRadius={nearbyMode} />
      </div>

      {/* Results Grid */}
      <div>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-slate-900">
            {nearbyMode
              ? `${issues.length} issue(s) within ${radiusKm} km`
              : `Showing ${issues.length} civic issue(s)`}
          </h2>
        </div>

        {loading ? (
          <LoadingState variant="cards" label="Querying geospatial civic index..." />
        ) : issues.length === 0 ? (
          <EmptyState
            icon={MapPin}
            title="No issues match these filters"
            description="Try widening the radius or clearing category and status filters."
          />
        ) : (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {issues.map((issue) => (
              <Link
                key={issue.id}
                to={`/issues/${issue.id}`}
                className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm hover:border-emerald-300 hover:shadow-md transition"
              >
                <div className="relative h-44 bg-slate-100">
                  {issue.primary_image_url ? (
                    <img
                      src={issue.primary_image_url}
                      alt={issue.title}
                      className="h-full w-full object-cover group-hover:scale-[1.02] transition duration-300"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-slate-400">
                      <Camera className="h-8 w-8" />
                    </div>
                  )}
                  <div className="absolute top-3 left-3">
                    <StatusBadge status={issue.status} />
                  </div>
                  {issue.distance_meters != null && (
                    <span className="absolute right-3 bottom-3 rounded-full bg-[#0B1F3A]/90 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                      {formatDistance(issue.distance_meters)} away
                    </span>
                  )}
                </div>

                <div className="flex flex-1 flex-col justify-between p-5 space-y-3">
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-500">{issue.tracking_id}</span>
                      <SeverityBadge severity={issue.severity} />
                    </div>
                    <h3 className="mt-1.5 font-display text-base font-bold text-slate-900 line-clamp-1">
                      {issue.title}
                    </h3>
                    <p className="mt-1 text-xs text-slate-600 line-clamp-2">{issue.description}</p>
                    <p className="mt-2 text-xs text-slate-500 truncate">
                      {issue.address_text || `${issue.latitude}, ${issue.longitude}`}
                    </p>
                  </div>

                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    <AiStatusBadge aiStatus={issue.ai_status} confidence={issue.ai_confidence} />
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5 text-emerald-600" />
                        {issue.report_count} {issue.report_count === 1 ? 'reporter' : 'reporters'}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <ThumbsUp className="h-3.5 w-3.5 text-sky-600" />
                        {issue.confirmation_still_exists_count} confirmed
                      </span>
                      <span>{formatDateTime(issue.created_at).split(',')[0]}</span>
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

