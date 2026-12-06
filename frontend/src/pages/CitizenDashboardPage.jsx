import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  Compass,
  FileText,
  Wrench,
} from 'lucide-react';
import { issuesApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatDateTime } from '../constants/civic';
import StatusBadge from '../components/StatusBadge';
import SeverityBadge from '../components/SeverityBadge';
import AiStatusBadge from '../components/AiStatusBadge';
import LoadingState from '../components/LoadingState';
import EmptyState from '../components/EmptyState';
import ErrorBanner from '../components/ErrorBanner';

export default function CitizenDashboardPage() {
  const { user } = useAuth();
  const [summary, setSummary] = useState(null);
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [sumRes, repRes] = await Promise.all([
        issuesApi.citizenSummary(),
        issuesApi.myReports(1),
      ]);
      setSummary(sumRes);
      setReports(repRes.results || repRes || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <LoadingState label="Loading your citizen civic dashboard..." />
      </div>
    );
  }

  const cards = [
    {
      label: 'Total Reports',
      value: summary?.total_reports ?? 0,
      icon: FileText,
      tone: 'bg-slate-900 text-white',
      iconTone: 'bg-white/10 text-emerald-400',
    },
    {
      label: 'Pending Issues',
      value: summary?.pending_count ?? 0,
      icon: Clock,
      tone: 'bg-white text-slate-900 border border-slate-200',
      iconTone: 'bg-amber-50 text-amber-600',
    },
    {
      label: 'In Progress',
      value: summary?.in_progress_count ?? 0,
      icon: Wrench,
      tone: 'bg-white text-slate-900 border border-slate-200',
      iconTone: 'bg-sky-50 text-sky-600',
    },
    {
      label: 'Resolved Issues',
      value: summary?.resolved_count ?? 0,
      icon: CheckCircle2,
      tone: 'bg-white text-slate-900 border border-slate-200',
      iconTone: 'bg-emerald-50 text-emerald-600',
    },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-600">
            Citizen Dashboard
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-slate-900 sm:text-3xl">
            Hello, {user?.display_name || user?.username}
          </h1>
          <p className="text-sm text-slate-500">
            Monitor your civic submissions, duplicate confirmations, and municipal progress.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Link
            to="/explore"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            <Compass className="h-4 w-4 text-emerald-600" />
            Explore 5 km Map
          </Link>
          <Link
            to="/report"
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 transition"
          >
            <Camera className="h-4 w-4" />
            Report New Issue
          </Link>
        </div>
      </div>

      <ErrorBanner message={error} onRetry={loadData} />

      {/* Overview KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className={`rounded-2xl p-5 shadow-sm ${card.tone}`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide opacity-75">
                  {card.label}
                </span>
                <div className={`flex h-9 w-9 items-center justify-center rounded-xl ${card.iconTone}`}>
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-3 font-display text-3xl font-bold">{card.value}</p>
            </div>
          );
        })}
      </div>

      {/* Recent Reports */}
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">Your Recent Reports</h2>
            <p className="text-xs text-slate-500">
              Includes both new complaints and reports linked to existing duplicate groups.
            </p>
          </div>
          <Link
            to="/my-reports"
            className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-600 hover:text-emerald-700"
          >
            Full History <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {reports.length === 0 ? (
          <EmptyState
            title="No civic reports submitted yet"
            description="Snap a photo of a pothole, broken streetlight, garbage dump, or water leak to get started."
            action={
              <Link
                to="/report"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                <Camera className="h-4 w-4" />
                Submit Your First Report
              </Link>
            }
          />
        ) : (
          <div className="divide-y divide-slate-100">
            {reports.slice(0, 6).map((rep) => (
              <Link
                key={rep.id}
                to={`/issues/${rep.issue}`}
                className="flex flex-col gap-3 py-4 hover:bg-slate-50/70 rounded-xl px-2 transition sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-slate-500">{rep.issue_tracking_id}</span>
                    <StatusBadge status={rep.issue_status} />
                    <SeverityBadge severity={rep.severity} />
                    {!rep.is_primary && (
                      <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                        Linked Duplicate
                      </span>
                    )}
                  </div>
                  <p className="font-semibold text-slate-900">{rep.issue_title || rep.title}</p>
                  <p className="text-xs text-slate-500">
                    {rep.address_text || 'Pinned GPS coordinates'} &bull; Submitted {formatDateTime(rep.created_at)}
                  </p>
                </div>

                <div className="flex items-center gap-3 self-start sm:self-center">
                  <AiStatusBadge aiStatus={rep.ai_status} />
                  <ArrowRight className="h-4 w-4 text-slate-400" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

