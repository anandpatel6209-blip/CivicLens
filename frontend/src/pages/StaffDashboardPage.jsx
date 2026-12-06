import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
  Map as MapIcon,
  Search,
  ShieldCheck,
  Table,
  Wrench,
} from 'lucide-react';
import { authApi, issuesApi, staffApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import {
  ISSUE_CATEGORIES,
  ISSUE_SEVERITIES,
  ISSUE_STATUSES,
  formatDateTime,
} from '../constants/civic';
import IssueMap from '../components/IssueMap';
import MapLegend from '../components/MapLegend';
import StatusBadge from '../components/StatusBadge';
import SeverityBadge from '../components/SeverityBadge';
import AiStatusBadge from '../components/AiStatusBadge';
import LoadingState from '../components/LoadingState';
import EmptyState from '../components/EmptyState';
import ErrorBanner from '../components/ErrorBanner';

export default function StaffDashboardPage() {
  const { user } = useAuth();

  const [overview, setOverview] = useState(null);
  const [issues, setIssues] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showMap, setShowMap] = useState(true);

  const [filters, setFilters] = useState({
    search: '',
    category: '',
    department: '',
    severity: '',
    status: '',
    date_from: '',
    date_to: '',
  });

  const loadOverviewAndDepts = useCallback(async () => {
    try {
      const [ov, depts] = await Promise.all([staffApi.overview(), authApi.departments()]);
      setOverview(ov);
      setDepartments(depts || []);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  const loadIssues = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await issuesApi.list({
        ...filters,
        page_size: 50,
      });
      setIssues(res.results || res || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    loadOverviewAndDepts();
  }, [loadOverviewAndDepts]);

  useEffect(() => {
    loadIssues();
  }, [loadIssues]);

  const updateFilter = (key) => (e) =>
    setFilters((prev) => ({ ...prev, [key]: e.target.value }));

  const resetFilters = () =>
    setFilters({
      search: '',
      category: '',
      department: '',
      severity: '',
      status: '',
      date_from: '',
      date_to: '',
    });

  const statCards = [
    {
      label: 'Total Issues',
      value: overview?.total_issues ?? '—',
      icon: FileText,
      style: 'bg-[#0B1F3A] text-white',
      iconStyle: 'bg-white/10 text-emerald-400',
    },
    {
      label: 'Pending Queue',
      value: overview?.pending_count ?? '—',
      icon: Clock,
      style: 'bg-white text-slate-900 border border-slate-200',
      iconStyle: 'bg-indigo-50 text-indigo-600',
    },
    {
      label: 'In Progress',
      value: overview?.in_progress_count ?? '—',
      icon: Wrench,
      style: 'bg-white text-slate-900 border border-slate-200',
      iconStyle: 'bg-amber-50 text-amber-600',
    },
    {
      label: 'Resolved',
      value: overview?.resolved_count ?? '—',
      icon: CheckCircle2,
      style: 'bg-white text-slate-900 border border-slate-200',
      iconStyle: 'bg-emerald-50 text-emerald-600',
    },
    {
      label: 'High Priority',
      value: overview?.high_priority_count ?? '—',
      icon: AlertTriangle,
      style: 'bg-rose-50 text-rose-900 border border-rose-200',
      iconStyle: 'bg-rose-100 text-rose-600',
    },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-emerald-600">
            <ShieldCheck className="h-4 w-4" />
            Municipal Command Center
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold text-slate-900 sm:text-3xl">
            Government Operations Dashboard
          </h1>
          <p className="text-sm text-slate-500">
            Signed in as <strong>{user?.display_name}</strong>
            {user?.staff_profile &&
              ` • ${user.staff_profile.designation} (${user.staff_profile.department?.name})`}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowMap((prev) => !prev)}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
        >
          {showMap ? <Table className="h-4 w-4 text-emerald-600" /> : <MapIcon className="h-4 w-4 text-emerald-600" />}
          {showMap ? 'Hide Map Overlay' : 'Show City Issue Map'}
        </button>
      </div>

      <ErrorBanner message={error} onRetry={loadIssues} />

      {/* 5 Overview KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className={`rounded-2xl p-5 shadow-sm ${card.style}`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide opacity-80">
                  {card.label}
                </span>
                <div className={`flex h-8 w-8 items-center justify-center rounded-xl ${card.iconStyle}`}>
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-2.5 font-display text-3xl font-bold">{card.value}</p>
            </div>
          );
        })}
      </div>

      {/* Interactive Citywide Map */}
      {showMap && (
        <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <h2 className="font-display text-base font-bold text-slate-900">
              All Reported Civic Issues Map ({issues.length} matching filters)
            </h2>
            {overview?.awaiting_ai_count > 0 && (
              <span className="rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-semibold text-amber-800">
                {overview.awaiting_ai_count} awaiting AI analysis
              </span>
            )}
          </div>
          <IssueMap
            issues={issues}
            heightClass="h-[360px]"
            detailBasePath="/staff/issues"
          />
          <MapLegend />
        </div>
      )}

      {/* Multi-Criteria Filter Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="absolute top-3 left-3.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={filters.search}
              onChange={updateFilter('search')}
              placeholder="Search ID, title, ward, or address..."
              className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <select
            value={filters.category}
            onChange={updateFilter('category')}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
          >
            <option value="">All Categories</option>
            {ISSUE_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          <select
            value={filters.department}
            onChange={updateFilter('department')}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            value={filters.severity}
            onChange={updateFilter('severity')}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
          >
            <option value="">All Severities</option>
            {ISSUE_SEVERITIES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
          <select
            value={filters.status}
            onChange={updateFilter('status')}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
          >
            <option value="">All Statuses</option>
            {ISSUE_STATUSES.map((st) => (
              <option key={st.value} value={st.value}>
                {st.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 text-slate-600">
              <span>From:</span>
              <input
                type="date"
                value={filters.date_from}
                onChange={updateFilter('date_from')}
                className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
              />
            </label>
            <label className="flex items-center gap-1.5 text-slate-600">
              <span>To:</span>
              <input
                type="date"
                value={filters.date_to}
                onChange={updateFilter('date_to')}
                className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
              />
            </label>
          </div>
          <button
            type="button"
            onClick={resetFilters}
            className="font-semibold text-emerald-600 hover:text-emerald-700"
          >
            Reset Filters
          </button>
        </div>
      </div>

      {/* Issue Table */}
      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <LoadingState variant="table" label="Loading municipal issue queue..." />
        ) : issues.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No issues match your filter criteria"
              description="Adjust status, department, severity, or date filters to view complaints."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Issue</th>
                  <th className="px-4 py-3.5">Category & AI</th>
                  <th className="px-4 py-3.5">Department / Assignee</th>
                  <th className="px-4 py-3.5">Severity</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5">Signals</th>
                  <th className="px-4 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {issues.map((issue) => (
                  <tr key={issue.id} className="hover:bg-slate-50/70 transition">
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        {issue.primary_image_url && (
                          <img
                            src={issue.primary_image_url}
                            alt={issue.title}
                            className="h-12 w-14 shrink-0 rounded-lg object-cover border border-slate-200"
                          />
                        )}
                        <div className="min-w-0 max-w-xs">
                          <p className="text-xs font-bold text-slate-500">{issue.tracking_id}</p>
                          <p className="truncate font-semibold text-slate-900">{issue.title}</p>
                          <p className="truncate text-xs text-slate-500">
                            {issue.address_text || `${issue.latitude}, ${issue.longitude}`}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-4 space-y-1">
                      <p className="text-xs font-semibold text-slate-800">{issue.category_display}</p>
                      <AiStatusBadge aiStatus={issue.ai_status} confidence={issue.ai_confidence} />
                    </td>
                    <td className="px-4 py-4 text-xs">
                      <p className="font-semibold text-slate-800">
                        {issue.department_name || 'Unassigned'}
                      </p>
                      <p className="text-slate-500">
                        {issue.assigned_to_name || 'Pending officer'}
                      </p>
                    </td>
                    <td className="px-4 py-4">
                      <SeverityBadge severity={issue.severity} />
                    </td>
                    <td className="px-4 py-4">
                      <StatusBadge status={issue.status} />
                      <p className="mt-1 text-[11px] text-slate-400">
                        {formatDateTime(issue.created_at).split(',')[0]}
                      </p>
                    </td>
                    <td className="px-4 py-4 text-xs text-slate-600">
                      <p>{issue.report_count} report(s)</p>
                      <p className="text-slate-400">
                        {issue.confirmation_still_exists_count} still exists
                      </p>
                    </td>
                    <td className="px-4 py-4 text-right">
                      <Link
                        to={`/staff/issues/${issue.id}`}
                        className="inline-flex items-center gap-1 rounded-xl bg-[#0B1F3A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition"
                      >
                        Manage <ArrowRight className="h-3.5 w-3.5 text-emerald-400" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

