import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  GitMerge,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  UserCheck,
} from 'lucide-react';
import { authApi, issuesApi, staffApi } from '../api/client';
import { ISSUE_STATUSES, formatDateTime, formatDistance } from '../constants/civic';
import IssueMap from '../components/IssueMap';
import StatusBadge from '../components/StatusBadge';
import StatusStepper from '../components/StatusStepper';
import SeverityBadge from '../components/SeverityBadge';
import AiStatusBadge from '../components/AiStatusBadge';
import ImageLightbox from '../components/ImageLightbox';
import LoadingState from '../components/LoadingState';
import ErrorBanner from '../components/ErrorBanner';

export default function StaffIssueDetailPage() {
  const { id } = useParams();

  const [issue, setIssue] = useState(null);
  const [departments, setDepartments] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  // Assignment form
  const [deptId, setDeptId] = useState('');
  const [staffId, setStaffId] = useState('');
  const [assignNote, setAssignNote] = useState('');

  // Status update form
  const [nextStatus, setNextStatus] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [resolutionNotes, setResolutionNotes] = useState('');

  // Proof of resolution upload
  const proofInputRef = useRef(null);
  const [proofFile, setProofFile] = useState(null);
  const [proofCaption, setProofCaption] = useState('Verified repair completed on site');
  const [markResolved, setMarkResolved] = useState(true);

  // Merge duplicate form
  const [canonicalId, setCanonicalId] = useState('');

  const [busyAction, setBusyAction] = useState('');
  const [lightboxImage, setLightboxImage] = useState(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [issueData, deptsData, staffData] = await Promise.all([
        issuesApi.detail(id),
        authApi.departments(),
        authApi.staffMembers(),
      ]);
      setIssue(issueData);
      setDepartments(deptsData || []);
      setStaffList(staffData || []);
      setDeptId(issueData.department ? String(issueData.department) : '');
      setStaffId(issueData.assigned_to ? String(issueData.assigned_to) : '');
      setNextStatus(issueData.status || 'SUBMITTED');
      setResolutionNotes(issueData.resolution_notes || '');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleAssign = async (e) => {
    e.preventDefault();
    setBusyAction('assign');
    setToast('');
    setError('');
    try {
      const updated = await staffApi.assign(id, {
        department_id: deptId ? Number(deptId) : null,
        staff_id: staffId ? Number(staffId) : null,
        note: assignNote.trim(),
      });
      setIssue(updated);
      setAssignNote('');
      setToast('Department / staff assignment updated.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction('');
    }
  };

  const handleStatusUpdate = async (e) => {
    e.preventDefault();
    setBusyAction('status');
    setToast('');
    setError('');
    try {
      const updated = await staffApi.updateStatus(id, {
        status: nextStatus,
        note: statusNote.trim(),
        resolution_notes: resolutionNotes.trim(),
      });
      setIssue(updated);
      setStatusNote('');
      setToast(`Official status updated to ${updated.status_display}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction('');
    }
  };

  const handleProofUpload = async (e) => {
    e.preventDefault();
    if (!proofFile) {
      setError('Please choose a proof-of-resolution photograph first.');
      return;
    }
    setBusyAction('proof');
    setToast('');
    setError('');
    try {
      const formData = new FormData();
      formData.append('image', proofFile);
      formData.append('caption', proofCaption.trim());
      formData.append('resolution_notes', resolutionNotes.trim());
      formData.append('mark_resolved', String(markResolved));

      const res = await staffApi.uploadResolutionProof(id, formData);
      setIssue(res.issue);
      setNextStatus(res.issue.status);
      setProofFile(null);
      if (proofInputRef.current) proofInputRef.current.value = '';
      setToast('Proof-of-resolution photo uploaded successfully.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction('');
    }
  };

  const handleRetryAi = async () => {
    setBusyAction('ai');
    setToast('');
    setError('');
    try {
      const updated = await staffApi.retryAi(id);
      setIssue(updated);
      setToast('Gemini AI inspection completed.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction('');
    }
  };

  const handleMerge = async (e) => {
    e.preventDefault();
    if (!canonicalId.trim()) return;
    setBusyAction('merge');
    setToast('');
    setError('');
    try {
      await staffApi.mergeDuplicate(id, {
        canonical_issue_id: Number(canonicalId),
        note: 'Merged duplicate during staff triage.',
      });
      await loadAll();
      setCanonicalId('');
      setToast('Issue merged into canonical duplicate group.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction('');
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10">
        <LoadingState label="Loading staff issue management workspace..." />
      </div>
    );
  }

  if (!issue) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10 space-y-4">
        <ErrorBanner message={error} onRetry={loadAll} />
        <Link to="/staff/dashboard" className="text-sm font-semibold text-emerald-600">
          ← Back to Gov Command Center
        </Link>
      </div>
    );
  }

  const reportPhotos = (issue.images || []).filter((img) => img.image_type === 'REPORT_PHOTO');
  const proofPhotos = (issue.images || []).filter((img) => img.image_type === 'PROOF_OF_RESOLUTION');

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/staff/dashboard"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Gov Command Center
        </Link>
        <Link
          to={`/issues/${issue.id}`}
          className="text-xs font-semibold text-emerald-600 hover:text-emerald-700"
        >
          View Citizen Public Page →
        </Link>
      </div>

      {toast && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          {toast}
        </div>
      )}

      <ErrorBanner message={error} />

      {/* Top Issue Overview Banner */}
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-lg bg-[#0B1F3A] px-2.5 py-1 text-xs font-bold text-white">
            {issue.tracking_id}
          </span>
          <StatusBadge status={issue.status} />
          <SeverityBadge severity={issue.severity} />
          <AiStatusBadge aiStatus={issue.ai_status} confidence={issue.ai_confidence} />
          {issue.duplicate_group && (
            <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
              Group {issue.duplicate_group.group_code}
            </span>
          )}
        </div>
        <h1 className="font-display text-2xl font-bold text-slate-900">{issue.title}</h1>
        <p className="text-sm text-slate-700">{issue.description}</p>
        <StatusStepper status={issue.status} />
        <div className="flex flex-wrap gap-5 pt-2 text-xs text-slate-500">
          <span>
            Reports: <strong className="text-slate-800">{issue.report_count}</strong>
          </span>
          <span>
            Confirmed Still Exists:{' '}
            <strong className="text-slate-800">{issue.confirmation_still_exists_count}</strong>
          </span>
          <span>
            Reported Fixed:{' '}
            <strong className="text-emerald-700">{issue.confirmation_fixed_count}</strong>
          </span>
          <span>
            Location: <strong className="text-slate-800">{issue.address_text || `${issue.latitude}, ${issue.longitude}`}</strong>
          </span>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Evidence, AI Analysis, Duplicate Reports, Map */}
        <div className="space-y-6 lg:col-span-7">
          {/* Citizen & Proof Photos */}
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Uploaded Photographs ({reportPhotos.length} Citizen, {proofPhotos.length} Resolution Proof)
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
                    alt={img.caption}
                    className="h-48 w-full object-cover group-hover:scale-[1.03] transition duration-300"
                  />
                  <div className="flex items-center justify-between bg-slate-50 px-3 py-1.5 text-[11px] text-slate-600">
                    <span>Citizen Report &bull; {img.uploaded_by_name}</span>
                    <span className="font-semibold text-emerald-700">Zoom</span>
                  </div>
                </button>
              ))}
              {proofPhotos.map((img) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setLightboxImage(img)}
                  className="group overflow-hidden rounded-2xl border-2 border-emerald-400 text-left focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <img
                    src={img.image_url}
                    alt={img.caption}
                    className="h-48 w-full object-cover group-hover:scale-[1.03] transition duration-300"
                  />
                  <div className="flex items-center justify-between bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold text-emerald-800">
                    <span>Resolution Proof &bull; {img.uploaded_by_name}</span>
                    <span>Zoom</span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Gemini AI Analysis Card */}
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-emerald-600" />
                Gemini AI Analysis Payload
              </h2>
              {issue.ai_status === 'AWAITING_AI' && (
                <button
                  type="button"
                  onClick={handleRetryAi}
                  disabled={busyAction === 'ai'}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${busyAction === 'ai' ? 'animate-spin' : ''}`} />
                  Run Gemini Inspection
                </button>
              )}
            </div>

            {issue.ai_status === 'AWAITING_AI' ? (
              <p className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
                This complaint is labeled <strong>Awaiting AI Analysis</strong>. Configure{' '}
                <code>GEMINI_API_KEY</code> on the backend and click &ldquo;Run Gemini
                Inspection&rdquo; to enrich it with structured AI diagnostics.
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 text-xs">
                <div className="rounded-2xl bg-slate-50 p-3.5 border border-slate-100">
                  <span className="text-slate-500 block">Detected Type & Severity</span>
                  <strong className="text-slate-900">
                    {issue.ai_analysis?.issue_type || issue.category} &bull;{' '}
                    {issue.ai_analysis?.severity || issue.severity}
                  </strong>
                </div>
                <div className="rounded-2xl bg-slate-50 p-3.5 border border-slate-100">
                  <span className="text-slate-500 block">Model & Confidence</span>
                  <strong className="text-slate-900">
                    {issue.ai_analysis?.model_name || 'Gemini'} (
                    {issue.ai_confidence != null ? `${Math.round(issue.ai_confidence * 100)}%` : '—'})
                  </strong>
                </div>
                {issue.recommended_action && (
                  <div className="sm:col-span-2 rounded-2xl bg-emerald-50/70 p-3.5 border border-emerald-100">
                    <span className="text-emerald-800 font-semibold block">Recommended Crew Action</span>
                    <p className="mt-0.5 text-slate-800">{issue.recommended_action}</p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Map & Individual Citizen Reports */}
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900">
              GPS Pin & Citizen Reporters ({issue.reports?.length || 0})
            </h2>
            <IssueMap
              issues={[issue]}
              center={{ lat: issue.latitude, lng: issue.longitude }}
              zoom={15}
              heightClass="h-56"
              detailBasePath="/staff/issues"
            />
            <div className="space-y-2">
              {(issue.reports || []).map((rep) => (
                <div
                  key={rep.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-100 bg-slate-50 p-3 text-xs"
                >
                  <div>
                    <strong className="text-slate-900">{rep.reporter_name}</strong>:{' '}
                    <span className="text-slate-600">{rep.title}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {rep.distance_meters != null && (
                      <span className="text-slate-500">{formatDistance(rep.distance_meters)}</span>
                    )}
                    <span className="rounded-full bg-white border border-slate-200 px-2 py-0.5 font-semibold text-slate-700">
                      {rep.link_type}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Staff Action Forms & Audit Trail */}
        <div className="space-y-6 lg:col-span-5">
          {/* 1. Assign Department & Officer */}
          <form
            onSubmit={handleAssign}
            className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-3.5"
          >
            <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-emerald-600" />
              Assign Department & Staff
            </h2>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Department</label>
              <select
                value={deptId}
                onChange={(e) => setDeptId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              >
                <option value="">Select department...</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Field Staff / Officer
              </label>
              <select
                value={staffId}
                onChange={(e) => setStaffId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              >
                <option value="">Department queue (unassigned officer)</option>
                {staffList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.display_name} — {s.designation} ({s.department?.code})
                  </option>
                ))}
              </select>
            </div>
            <input
              type="text"
              value={assignNote}
              onChange={(e) => setAssignNote(e.target.value)}
              placeholder="Dispatch note (optional)..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busyAction === 'assign'}
              className="w-full rounded-xl bg-[#0B1F3A] px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {busyAction === 'assign' ? 'Saving Assignment...' : 'Save Assignment'}
            </button>
          </form>

          {/* 2. Update Official Status */}
          <form
            onSubmit={handleStatusUpdate}
            className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-3.5"
          >
            <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Update Official Status
            </h2>
            <select
              value={nextStatus}
              onChange={(e) => setNextStatus(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium focus:border-emerald-500 focus:outline-none"
            >
              {ISSUE_STATUSES.map((st) => (
                <option key={st.value} value={st.value}>
                  {st.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={statusNote}
              onChange={(e) => setStatusNote(e.target.value)}
              placeholder="Audit trail comment (e.g., Crew verified leak on site)..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
            <textarea
              rows={2}
              value={resolutionNotes}
              onChange={(e) => setResolutionNotes(e.target.value)}
              placeholder="Official resolution summary notes..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busyAction === 'status'}
              className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {busyAction === 'status' ? 'Updating Status...' : 'Commit Status Update'}
            </button>
          </form>

          {/* 3. Proof of Resolution Upload */}
          <form
            onSubmit={handleProofUpload}
            className="rounded-3xl border border-emerald-200 bg-emerald-50/40 p-6 shadow-sm space-y-3.5"
          >
            <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <UploadCloud className="h-4 w-4 text-emerald-600" />
              Upload Proof-of-Resolution Photo
            </h2>
            <input
              ref={proofInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setProofFile(e.target.files?.[0] || null)}
              className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-xl file:border-0 file:bg-[#0B1F3A] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-slate-800"
            />
            <input
              type="text"
              value={proofCaption}
              onChange={(e) => setProofCaption(e.target.value)}
              placeholder="Photo caption..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            />
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={markResolved}
                onChange={(e) => setMarkResolved(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-600"
              />
              Automatically transition issue status to Resolved
            </label>
            <button
              type="submit"
              disabled={busyAction === 'proof' || !proofFile}
              className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {busyAction === 'proof' ? 'Uploading Proof...' : 'Upload Resolution Proof'}
            </button>
          </form>

          {/* 4. Manual Duplicate Merge */}
          <form
            onSubmit={handleMerge}
            className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
          >
            <h2 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
              <GitMerge className="h-4 w-4 text-indigo-600" />
              Merge Into Existing Canonical Issue
            </h2>
            <div className="flex gap-2">
              <input
                type="number"
                min="1"
                value={canonicalId}
                onChange={(e) => setCanonicalId(e.target.value)}
                placeholder="Target Issue ID (e.g., 1)"
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={busyAction === 'merge' || !canonicalId}
                className="rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
              >
                Merge
              </button>
            </div>
          </form>

          {/* 5. Audit Trail */}
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
            <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <Clock className="h-4 w-4 text-emerald-600" />
              Immutable Audit Trail
            </h2>
            <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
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
                    {entry.changed_by_name} ({entry.actor_role})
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

