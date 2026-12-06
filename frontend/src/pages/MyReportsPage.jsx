import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Camera, Clock, FileText, GitMerge } from 'lucide-react';
import { issuesApi } from '../api/client';
import { formatDateTime, formatDistance } from '../constants/civic';
import StatusBadge from '../components/StatusBadge';
import SeverityBadge from '../components/SeverityBadge';
import AiStatusBadge from '../components/AiStatusBadge';
import LoadingState from '../components/LoadingState';
import EmptyState from '../components/EmptyState';
import ErrorBanner from '../components/ErrorBanner';

export default function MyReportsPage() {
  const [reports, setReports] = useState([]);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [hasPrev, setHasPrev] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadReports = async (targetPage = page) => {
    setLoading(true);
    setError('');
    try {
      const res = await issuesApi.myReports(targetPage);
      setReports(res.results || res || []);
      setHasNext(Boolean(res?.next));
      setHasPrev(Boolean(res?.previous));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReports(page);
  }, [page]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-600">
            Submission Audit Trail
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-slate-900 sm:text-3xl">
            My Civic Reports
          </h1>
          <p className="text-sm text-slate-500">
            Every complaint you filed or linked to an existing duplicate group, with full municipal
            status history.
          </p>
        </div>

        <Link
          to="/report"
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          <Camera className="h-4 w-4" />
          New Report
        </Link>
      </div>

      <ErrorBanner message={error} onRetry={() => loadReports(page)} />

      {loading ? (
        <LoadingState label="Loading your submitted reports..." />
      ) : reports.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No reports yet"
          description="You haven't submitted any civic issue reports yet."
          action={
            <Link
              to="/report"
              className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white"
            >
              Report a Civic Issue
            </Link>
          }
        />
      ) : (
        <div className="space-y-5">
          {reports.map((rep) => (
            <div
              key={rep.id}
              className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-slate-500">
                      {rep.issue_tracking_id}
                    </span>
                    <StatusBadge status={rep.issue_status} />
                    <SeverityBadge severity={rep.severity} />
                    <AiStatusBadge aiStatus={rep.ai_status} />
                    {!rep.is_primary && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                        <GitMerge className="h-3 w-3" />
                        Linked Confirmed Duplicate
                        {rep.distance_meters != null && ` (${formatDistance(rep.distance_meters)})`}
                      </span>
                    )}
                  </div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    {rep.issue_title || rep.title}
                  </h2>
                  <p className="text-sm text-slate-600">{rep.description}</p>
                  <p className="text-xs text-slate-500">
                    Department: <strong>{rep.issue_department_name || 'Pending routing'}</strong>{' '}
                    &bull; Total citizens reporting this issue:{' '}
                    <strong>{rep.issue_report_count}</strong> &bull; Filed{' '}
                    {formatDateTime(rep.created_at)}
                  </p>
                </div>

                <Link
                  to={`/issues/${rep.issue}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  Open Issue Page <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              {/* Status History Timeline */}
              {rep.issue_status_history?.length > 0 && (
                <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                  <p className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                    <Clock className="h-3.5 w-3.5 text-emerald-600" />
                    Status History
                  </p>
                  <div className="space-y-2">
                    {rep.issue_status_history.map((hist) => (
                      <div
                        key={hist.id}
                        className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700"
                      >
                        <div className="flex items-center gap-2">
                          <span className="h-2 w-2 rounded-full bg-emerald-500" />
                          <span className="font-semibold">
                            {hist.from_status ? `${hist.from_status} → ${hist.to_status}` : hist.to_status}
                          </span>
                          <span className="text-slate-500">— {hist.note}</span>
                        </div>
                        <span className="text-slate-400">{formatDateTime(hist.created_at)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}

          {(hasPrev || hasNext) && (
            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                disabled={!hasPrev}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 disabled:opacity-40"
              >
                Previous
              </button>
              <span className="text-xs font-medium text-slate-500">Page {page}</span>
              <button
                type="button"
                disabled={!hasNext}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

