import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Clock,
  GitMerge,
  MapPin,
  ShieldCheck,
  Sparkles,
  ThumbsUp,
  Users,
} from 'lucide-react';
import { issuesApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatDateTime, formatDistance } from '../constants/civic';
import IssueMap from '../components/IssueMap';
import StatusBadge from '../components/StatusBadge';
import StatusStepper from '../components/StatusStepper';
import SeverityBadge from '../components/SeverityBadge';
import AiStatusBadge from '../components/AiStatusBadge';
import ImageLightbox from '../components/ImageLightbox';
import LoadingState from '../components/LoadingState';
import ErrorBanner from '../components/ErrorBanner';

export default function IssueDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const { isAuthenticated, isStaff } = useAuth();

  const [issue, setIssue] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [confirmNote, setConfirmNote] = useState('');
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmFeedback, setConfirmFeedback] = useState('');
  const [lightboxImage, setLightboxImage] = useState(null);

  const loadIssue = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await issuesApi.detail(id);
      setIssue(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadIssue();
  }, [loadIssue]);

  const handleConfirm = async (confirmationType) => {
    setConfirmBusy(true);
    setConfirmFeedback('');
    setError('');
    try {
      await issuesApi.confirm(id, {
        confirmation_type: confirmationType,
        note: confirmNote.trim(),
      });
      setConfirmFeedback(
        confirmationType === 'STILL_EXISTS'
          ? 'Thank you! Confirmed that this issue is still present.'
          : 'Thank you! Reported that this issue appears to have been fixed.'
      );
      setConfirmNote('');
      await loadIssue();
    } catch (err) {
      setError(err.message);
    } finally {
      setConfirmBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10">
        <LoadingState label="Loading civic issue details..." />
      </div>
    );
  }

  if (error && !issue) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10 space-y-4">
        <ErrorBanner message={error} onRetry={loadIssue} />
        <Link to="/explore" className="text-sm font-semibold text-emerald-600">
          ← Back to Explore Map
        </Link>
      </div>
    );
  }

  const reportPhotos = (issue.images || []).filter((img) => img.image_type === 'REPORT_PHOTO');
  const proofPhotos = (issue.images || []).filter((img) => img.image_type === 'PROOF_OF_RESOLUTION');

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/explore"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Explore Issues
        </Link>

        {isStaff && (
          <Link
            to={`/staff/issues/${issue.id}`}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            Manage in Staff Portal
          </Link>
        )}
      </div>

      {location.state?.justSubmitted && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-sm text-emerald-900">
          <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
          <span>
            {location.state.linkedToExisting
              ? 'Your report has been linked to this canonical civic issue as a confirmed duplicate.'
              : `Your civic complaint (${issue.tracking_id}) has been submitted and queued for review.`}
          </span>
        </div>
      )}

      <ErrorBanner message={error} />

      {/* Header Card */}
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">
            {issue.tracking_id}
          </span>
          <StatusBadge status={issue.status} />
          <SeverityBadge severity={issue.severity} />
          <AiStatusBadge aiStatus={issue.ai_status} confidence={issue.ai_confidence} />
          {issue.duplicate_group && (
            <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
              <GitMerge className="h-3.5 w-3.5" />
              Confirmed Duplicate Group {issue.duplicate_group.group_code}
            </span>
          )}
        </div>

        <h1 className="font-display text-2xl font-bold text-slate-900 sm:text-3xl">
          {issue.title}
        </h1>
        <p className="text-sm leading-relaxed text-slate-700">{issue.description}</p>

        <StatusStepper status={issue.status} />

        <div className="flex flex-wrap gap-5 border-t border-slate-100 pt-4 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="h-4 w-4 text-emerald-600" />
            {issue.address_text || `${issue.latitude}, ${issue.longitude}`}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Building2 className="h-4 w-4 text-sky-600" />
            Department: <strong>{issue.department_name || 'Unassigned'}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Users className="h-4 w-4 text-indigo-600" />
            <strong>{issue.report_count}</strong>{' '}
            {issue.report_count === 1 ? 'citizen reported' : 'citizens reported'} &bull;{' '}
            <strong>{issue.confirmation_still_exists_count}</strong> confirmed still exists
          </span>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          {/* Photos */}
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Citizen Evidence Photographs ({reportPhotos.length})
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {reportPhotos.map((img) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setLightboxImage(img)}
                  className="group overflow-hidden rounded-2xl border border-slate-200 text-left focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <img
                    src={img.image_url}
                    alt={img.caption || issue.title}
                    className="h-52 w-full object-cover group-hover:scale-[1.03] transition duration-300"
                  />
                  <div className="flex items-center justify-between bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
                    <span>Uploaded by {img.uploaded_by_name}</span>
                    <span className="font-semibold text-emerald-700">Click to zoom</span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Proof of Resolution */}
          {(issue.status === 'RESOLVED' || proofPhotos.length > 0) && (
            <div className="rounded-3xl border border-emerald-200 bg-emerald-50/60 p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-2 text-emerald-900">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                <h2 className="font-display text-lg font-bold">
                  Official Resolution & Proof
                </h2>
              </div>
              {issue.resolution_notes && (
                <p className="rounded-2xl bg-white p-4 text-sm text-slate-700 border border-emerald-100">
                  {issue.resolution_notes}
                </p>
              )}
              {proofPhotos.length > 0 && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {proofPhotos.map((img) => (
                    <button
                      key={img.id}
                      type="button"
                      onClick={() => setLightboxImage(img)}
                      className="group overflow-hidden rounded-2xl border border-emerald-200 bg-white text-left focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      <img
                        src={img.image_url}
                        alt={img.caption || 'Proof of resolution'}
                        className="h-48 w-full object-cover group-hover:scale-[1.03] transition duration-300"
                      />
                      <div className="flex items-center justify-between px-3 py-2 text-xs font-medium text-emerald-800">
                        <span>{img.caption || 'Verified Proof of Repair'}</span>
                        <span className="text-[11px] font-semibold">Zoom</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Citizen Community Confirmation */}
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Community Verification
            </h2>
            <p className="text-xs text-slate-500">
              Help keep city status accurate by confirming whether this problem still exists or has
              already been fixed on site.
            </p>

            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
                <p className="font-display text-2xl font-bold text-slate-900">
                  {issue.confirmation_still_exists_count}
                </p>
                <p className="text-xs font-medium text-slate-500">Confirmed Still Exists</p>
              </div>
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3">
                <p className="font-display text-2xl font-bold text-emerald-700">
                  {issue.confirmation_fixed_count}
                </p>
                <p className="text-xs font-medium text-emerald-700">Citizens Reported Fixed</p>
              </div>
            </div>

            {confirmFeedback && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
                {confirmFeedback}
              </div>
            )}

            {isAuthenticated ? (
              <div className="space-y-3 pt-1">
                <input
                  type="text"
                  value={confirmNote}
                  onChange={(e) => setConfirmNote(e.target.value)}
                  placeholder="Optional observation (e.g., Saw repair crew on-site today)..."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled={confirmBusy}
                    onClick={() => handleConfirm('STILL_EXISTS')}
                    className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition ${
                      issue.my_confirmation?.confirmation_type === 'STILL_EXISTS'
                        ? 'bg-[#0B1F3A] text-white'
                        : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <ThumbsUp className="h-3.5 w-3.5" />
                    Confirm Issue Still Exists
                  </button>
                  <button
                    type="button"
                    disabled={confirmBusy}
                    onClick={() => handleConfirm('REPORTED_FIXED')}
                    className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition ${
                      issue.my_confirmation?.confirmation_type === 'REPORTED_FIXED'
                        ? 'bg-emerald-600 text-white'
                        : 'border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Report Issue as Fixed
                  </button>
                </div>
              </div>
            ) : (
              <Link
                to="/login"
                className="inline-block rounded-xl bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white"
              >
                Sign in to confirm this issue
              </Link>
            )}
          </div>
        </div>

        {/* Right Column: Map, AI Analysis, Duplicate Reporters, Timeline */}
        <div className="space-y-6 lg:col-span-5">
          <IssueMap
            issues={[issue]}
            center={{ lat: issue.latitude, lng: issue.longitude }}
            zoom={15}
            heightClass="h-64"
          />

          {/* AI Inspection Card */}
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
            <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-emerald-600" />
              Gemini AI Inspection
            </h2>
            {issue.ai_status === 'AWAITING_AI' ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-800">
                This report was filed via manual reporting fallback and is currently{' '}
                <strong>Awaiting AI Analysis</strong>.
              </div>
            ) : (
              <div className="space-y-2 text-xs text-slate-700">
                <p>
                  <strong>Classification:</strong> {issue.category_display} &bull;{' '}
                  <strong>Confidence:</strong>{' '}
                  {issue.ai_confidence != null ? `${Math.round(issue.ai_confidence * 100)}%` : '—'}
                </p>
                {issue.recommended_action && (
                  <p className="rounded-xl bg-slate-50 p-3 border border-slate-100">
                    <strong>Recommended Action:</strong> {issue.recommended_action}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Individual Reporter Records */}
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
            <h2 className="font-display text-base font-bold text-slate-900">
              Linked Citizen Reports ({issue.reports?.length || 0})
            </h2>
            <div className="space-y-2.5">
              {(issue.reports || []).map((rep) => (
                <div
                  key={rep.id}
                  className="rounded-2xl border border-slate-100 bg-slate-50 p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <strong className="text-slate-900">{rep.reporter_name}</strong>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        rep.is_primary
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-indigo-100 text-indigo-800'
                      }`}
                    >
                      {rep.is_primary ? 'Primary Report' : 'Confirmed Duplicate'}
                    </span>
                  </div>
                  <p className="text-slate-600">{rep.title}</p>
                  {rep.distance_meters != null && (
                    <p className="text-[11px] text-slate-500">
                      {formatDistance(rep.distance_meters)} away
                      {rep.similarity_score != null &&
                        ` • ${Math.round(rep.similarity_score * 100)}% match`}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Audit Timeline */}
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
            <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <Clock className="h-4 w-4 text-emerald-600" />
              Official Status Timeline
            </h2>
            <div className="space-y-3">
              {(issue.status_history || []).map((entry) => (
                <div key={entry.id} className="border-l-2 border-emerald-500 pl-3 text-xs space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">
                      {entry.from_status ? `${entry.from_status} → ${entry.to_status}` : entry.to_status}
                    </span>
                    <span className="text-slate-400">{formatDateTime(entry.created_at)}</span>
                  </div>
                  <p className="text-slate-600">{entry.note}</p>
                  <p className="text-[11px] text-slate-400">
                    By {entry.changed_by_name} ({entry.actor_role})
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <ImageLightbox image={lightboxImage} onClose={() => setLightboxImage(null)} />
    </div>
  );
}

