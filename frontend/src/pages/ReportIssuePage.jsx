import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  GitMerge,
  Loader2,
  MapPin,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import { issuesApi } from '../api/client';
import {
  DEFAULT_MAP_CENTER,
  ISSUE_CATEGORIES,
  ISSUE_SEVERITIES,
  formatDistance,
} from '../constants/civic';
import LocationPickerMap from '../components/LocationPickerMap';
import StatusBadge from '../components/StatusBadge';
import SeverityBadge from '../components/SeverityBadge';
import ErrorBanner from '../components/ErrorBanner';

export default function ReportIssuePage() {
  const navigate = useNavigate();

  const [step, setStep] = useState(1); // 1: Photo & Location, 2: Review AI/Manual Details, 3: Duplicate Check & Submit
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [userHint, setUserHint] = useState('');

  const [latitude, setLatitude] = useState(DEFAULT_MAP_CENTER.lat);
  const [longitude, setLongitude] = useState(DEFAULT_MAP_CENTER.lng);
  const [pinTouched, setPinTouched] = useState(false);
  const [addressText, setAddressText] = useState('');
  const [wardOrArea, setWardOrArea] = useState('');

  // Server analysis state
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeResult, setAnalyzeResult] = useState(null);

  // Editable details (Step 2)
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('POTHOLE');
  const [severity, setSeverity] = useState('MEDIUM');
  const [description, setDescription] = useState('');
  const [departmentCode, setDepartmentCode] = useState('');
  const [userCorrectedAi, setUserCorrectedAi] = useState(false);

  // Duplicate search state (Step 3)
  const [checkingDupes, setCheckingDupes] = useState(false);
  const [duplicates, setDuplicates] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [aiPlatform, setAiPlatform] = useState(null);

  useEffect(() => {
    issuesApi.publicStats().then(setAiPlatform).catch(() => {});
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFileSelect = (file) => {
    setError('');
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Please select a valid JPEG, PNG, or WEBP photograph.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Image size must be 10 MB or smaller.');
      return;
    }
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setAnalyzeResult(null);
  };

  const handleAnalyzePhoto = async () => {
    if (!selectedFile) {
      setError('Please upload a photograph of the civic issue first.');
      return;
    }
    setError('');
    setAnalyzing(true);
    try {
      const formData = new FormData();
      formData.append('image', selectedFile);
      if (userHint.trim()) formData.append('note', userHint.trim());

      const res = await issuesApi.analyzeImage(formData);
      setAnalyzeResult(res);

      // Sync EXIF GPS if extracted from photo and user hasn't explicitly placed pin yet
      if (!pinTouched && res.exif_latitude != null && res.exif_longitude != null) {
        setLatitude(res.exif_latitude);
        setLongitude(res.exif_longitude);
      }

      if (res.ai_status === 'ANALYZED' && res.analysis) {
        setTitle(res.analysis.title || '');
        setCategory(res.analysis.suggested_category || 'OTHER');
        setSeverity(res.analysis.severity || 'MEDIUM');
        setDescription(res.analysis.description || '');
        setDepartmentCode(res.analysis.department || '');
        setUserCorrectedAi(false);
      } else if (res.fallback_required) {
        // Graceful manual fallback — never invent fake AI data
        setTitle('');
        setCategory('POTHOLE');
        setSeverity('MEDIUM');
        setDescription(userHint.trim());
        setDepartmentCode('');
        setUserCorrectedAi(false);
      }

      setStep(2);
    } catch (err) {
      setError(err.message);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCheckDuplicates = async (e) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) {
      setError('Please provide both a short title and description for the issue.');
      return;
    }
    setError('');
    setCheckingDupes(true);
    try {
      const res = await issuesApi.checkDuplicates({
        latitude,
        longitude,
        category,
        title: title.trim(),
        description: description.trim(),
        temp_image_id: analyzeResult?.temp_image_id,
        radius_km: 5.0,
      });
      setDuplicates(res.candidates || []);
      setStep(3);
    } catch (err) {
      setError(err.message);
    } finally {
      setCheckingDupes(false);
    }
  };

  const handleFinalSubmit = async (linkedCandidate = null) => {
    setError('');
    setSubmitting(true);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        category,
        severity,
        latitude,
        longitude,
        address_text: addressText.trim(),
        ward_or_area: wardOrArea.trim(),
        temp_image_id: analyzeResult?.temp_image_id,
        user_corrected_ai: userCorrectedAi,
        department_code: departmentCode,
      };
      if (linkedCandidate) {
        payload.link_to_issue_id = linkedCandidate.id;
        payload.similarity_score = linkedCandidate.similarity_score;
        payload.similarity_breakdown = linkedCandidate.similarity_breakdown;
        payload.distance_meters = linkedCandidate.distance_meters;
      }

      const created = await issuesApi.create(payload);
      navigate(`/issues/${created.issue.id}`, {
        state: { justSubmitted: true, linkedToExisting: created.linked_to_existing },
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const isFlaggedNonCivic = analyzeResult?.ai_status === 'FLAGGED_UNCLEAR';

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Header & Stepper */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-600">
            Guided Civic Reporting
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-slate-900 sm:text-3xl">
            Report a Civic Issue
          </h1>
        </div>

        <div className="flex items-center gap-2 text-xs font-semibold">
          {[
            { num: 1, label: 'Photo & GPS' },
            { num: 2, label: 'AI Review' },
            { num: 3, label: 'Duplicate Check' },
          ].map((s, idx) => (
            <div key={s.num} className="flex items-center gap-2">
              <div
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 ${
                  step === s.num
                    ? 'bg-[#0B1F3A] text-white'
                    : step > s.num
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-200 text-slate-500'
                }`}
              >
                <span>{s.num}.</span>
                <span>{s.label}</span>
              </div>
              {idx < 2 && <span className="text-slate-300">/</span>}
            </div>
          ))}
        </div>
      </div>

      <ErrorBanner message={error} />

      {aiPlatform && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-xs ${
            aiPlatform.gemini_configured
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <Sparkles className={`h-4 w-4 ${aiPlatform.gemini_configured ? 'text-emerald-600' : 'text-amber-600'}`} />
            {aiPlatform.gemini_configured ? (
              <>
                Backend Gemini Vision Connected (<strong>{aiPlatform.gemini_model}</strong>)
              </>
            ) : (
              <>
                Backend connected, but <code>GEMINI_API_KEY</code> is not set in{' '}
                <code>backend/.env</code> — manual fallback active (reports labeled{' '}
                <strong>Awaiting AI Analysis</strong>).
              </>
            )}
          </span>
        </div>
      )}

      {/* STEP 1: Photo Upload + GPS / Map Pin */}
      {step === 1 && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-5 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
              <Camera className="h-5 w-5 text-emerald-600" />
              1. Upload Issue Photo
            </h2>
            <p className="text-xs text-slate-500">
              Accepted: JPEG, PNG, or WEBP up to 10 MB. Clear street-level photos give the most
              accurate Gemini inspection.
            </p>

            <label
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) handleFileSelect(dropped);
              }}
              className={`relative flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center transition ${
                isDragging
                  ? 'border-emerald-500 bg-emerald-50 ring-4 ring-emerald-500/15'
                  : 'border-slate-300 bg-slate-50 hover:border-emerald-500 hover:bg-emerald-50/40'
              }`}
            >
              {previewUrl ? (
                <div className="relative w-full">
                  <img
                    src={previewUrl}
                    alt="Preview"
                    className="max-h-56 w-full rounded-xl object-cover shadow-sm"
                  />
                  {analyzing && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center rounded-xl bg-[#0B1F3A]/80 text-white backdrop-blur-xs">
                      <Loader2 className="h-7 w-7 animate-spin text-emerald-400" />
                      <span className="mt-2 text-xs font-semibold">
                        Gemini Vision inspecting street photo...
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <UploadCloud className="h-10 w-10 text-emerald-600 mb-2" />
                  <span className="text-sm font-semibold text-slate-800">
                    Drag &amp; drop or click to choose photo
                  </span>
                  <span className="mt-1 text-xs text-slate-500">
                    Pothole, garbage, drain, broken pole, or water leak
                  </span>
                </>
              )}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => handleFileSelect(e.target.files?.[0])}
              />
            </label>

            {selectedFile && (
              <p className="text-xs text-slate-500">
                Selected: <strong>{selectedFile.name}</strong> ({(selectedFile.size / 1024).toFixed(0)} KB)
              </p>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Optional Context Note (helps AI & field crews)
              </label>
              <textarea
                rows={2}
                value={userHint}
                onChange={(e) => setUserHint(e.target.value)}
                placeholder="e.g., Large pothole near school crosswalk..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
              <MapPin className="h-5 w-5 text-emerald-600" />
              2. Pin Exact Location
            </h2>

            <LocationPickerMap
              latitude={latitude}
              longitude={longitude}
              onChange={({ latitude: lat, longitude: lng }) => {
                setLatitude(lat);
                setLongitude(lng);
                setPinTouched(true);
              }}
            />

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Street / Landmark Address
                </label>
                <input
                  type="text"
                  value={addressText}
                  onChange={(e) => setAddressText(e.target.value)}
                  placeholder="Church Street & Brigade Rd"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Ward / Area
                </label>
                <input
                  type="text"
                  value={wardOrArea}
                  onChange={(e) => setWardOrArea(e.target.value)}
                  placeholder="Ward 111 / Indiranagar"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={handleAnalyzePhoto}
                disabled={analyzing || !selectedFile}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 transition"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Inspecting With Gemini AI...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Analyze Photo & Continue
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 2: AI Result / Flagged Non-Civic / Manual Fallback */}
      {step === 2 && analyzeResult && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-5 space-y-4">
            <img
              src={analyzeResult.image_url || previewUrl}
              alt="Uploaded civic evidence"
              className="h-56 w-full rounded-2xl object-cover border border-slate-200"
            />

            {isFlaggedNonCivic && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 space-y-2">
                <div className="flex items-center gap-2 font-bold text-rose-800 text-sm">
                  <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0" />
                  Unclear or Non-Civic Image Flagged
                </div>
                <p className="text-xs text-rose-700 leading-relaxed">
                  {analyzeResult.analysis?.rejection_reason ||
                    'Gemini Vision could not verify a public civic problem in this photo.'}
                </p>
                <p className="text-xs font-semibold text-rose-800">
                  To prevent false complaints, please upload a clear photograph showing the actual
                  street or municipal issue.
                </p>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Upload Another Photo
                </button>
              </div>
            )}

            {analyzeResult.fallback_required && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 space-y-2">
                <div className="flex items-center gap-2 font-bold text-amber-900 text-sm">
                  <Clock className="h-5 w-5 text-amber-600 shrink-0" />
                  Manual Reporting Fallback Active
                </div>
                <p className="text-xs text-amber-800 leading-relaxed">
                  {analyzeResult.error_message}
                </p>
                <span className="inline-block rounded-full bg-amber-200/70 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                  Report will be labeled: Awaiting AI Analysis
                </span>
              </div>
            )}

            {analyzeResult.ai_status === 'ANALYZED' && analyzeResult.analysis && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800">
                    <Sparkles className="h-4 w-4 text-emerald-600" />
                    Gemini Vision Analysis
                  </span>
                  <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-bold text-white">
                    {Math.round((analyzeResult.analysis.confidence || 0) * 100)}% Confidence
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-emerald-100">
                  <div
                    className="h-full rounded-full bg-emerald-600 transition-all duration-500"
                    style={{ width: `${Math.round((analyzeResult.analysis.confidence || 0) * 100)}%` }}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-white p-2.5 border border-emerald-100">
                    <span className="text-slate-500 block">Suggested Type</span>
                    <strong className="text-slate-900">{analyzeResult.analysis.issue_type}</strong>
                  </div>
                  <div className="rounded-xl bg-white p-2.5 border border-emerald-100">
                    <span className="text-slate-500 block">Department</span>
                    <strong className="text-slate-900">{analyzeResult.analysis.department_name}</strong>
                  </div>
                </div>
                <div className="rounded-xl bg-white p-2.5 border border-emerald-100 text-xs">
                  <span className="text-slate-500 block font-medium">Recommended Crew Action</span>
                  <p className="mt-0.5 text-slate-800">{analyzeResult.analysis.recommended_action}</p>
                </div>
              </div>
            )}
          </div>

          <form
            onSubmit={handleCheckDuplicates}
            className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Confirm or Edit Issue Details
              </h2>
              {userCorrectedAi && (
                <span className="rounded-full bg-sky-50 border border-sky-200 px-2.5 py-0.5 text-xs font-semibold text-sky-700">
                  Citizen Edited
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              {isFlaggedNonCivic
                ? 'Submission is disabled until a clear civic problem photograph is uploaded.'
                : 'Please review the classification, severity, and description before checking for nearby duplicates.'}
            </p>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Issue Title *</label>
              <input
                type="text"
                required
                disabled={isFlaggedNonCivic}
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (analyzeResult.ai_status === 'ANALYZED') setUserCorrectedAi(true);
                }}
                placeholder="e.g., Deep Pothole on Main Road"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm disabled:bg-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Category *</label>
                <select
                  disabled={isFlaggedNonCivic}
                  value={category}
                  onChange={(e) => {
                    setCategory(e.target.value);
                    if (analyzeResult.ai_status === 'ANALYZED') setUserCorrectedAi(true);
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm disabled:bg-slate-100 focus:border-emerald-500 focus:outline-none"
                >
                  {ISSUE_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Severity *</label>
                <select
                  disabled={isFlaggedNonCivic}
                  value={severity}
                  onChange={(e) => {
                    setSeverity(e.target.value);
                    if (analyzeResult.ai_status === 'ANALYZED') setUserCorrectedAi(true);
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm disabled:bg-slate-100 focus:border-emerald-500 focus:outline-none"
                >
                  {ISSUE_SEVERITIES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Detailed Description *
              </label>
              <textarea
                rows={4}
                required
                disabled={isFlaggedNonCivic}
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  if (analyzeResult.ai_status === 'ANALYZED') setUserCorrectedAi(true);
                }}
                placeholder="Describe exact hazards, obstruction, and nearby landmarks..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm disabled:bg-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to Photo & GPS
              </button>

              <button
                type="submit"
                disabled={isFlaggedNonCivic || checkingDupes}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0B1F3A] px-6 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 transition"
              >
                {checkingDupes ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                    Scanning 5 km Radius...
                  </>
                ) : (
                  <>
                    <GitMerge className="h-4 w-4 text-emerald-400" />
                    Check Nearby Duplicates
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* STEP 3: Duplicate Detection Review & Final Submission */}
      {step === 3 && (
        <div className="space-y-6">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900 flex items-center gap-2">
                  <GitMerge className="h-5 w-5 text-emerald-600" />
                  5 km Smart Duplicate Check Results
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  We compared existing issues within 5 km across category, visual signature,
                  description similarity, and GPS proximity.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Edit Details
              </button>
            </div>

            {duplicates.length === 0 ? (
              <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6 text-center space-y-3">
                <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
                <h3 className="font-display text-lg font-bold text-slate-900">
                  No matching duplicate issues found within 5 km
                </h3>
                <p className="mx-auto max-w-lg text-sm text-slate-600">
                  Your report appears to be a distinct civic issue. Click below to create a new
                  tracked complaint and notify the municipal queue.
                </p>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleFinalSubmit(null)}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60 transition"
                >
                  {submitting ? 'Submitting Report...' : 'Submit New Civic Issue'}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="mt-6 space-y-4">
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                  <strong>{duplicates.length} possible duplicate(s) detected:</strong> These are{' '}
                  <em>possible matches</em> (not yet confirmed). If your photo shows the same
                  problem, link your report to strengthen priority while keeping your individual
                  submission record.
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  {duplicates.map((cand) => (
                    <div
                      key={cand.id}
                      className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-3"
                    >
                      <div className="flex gap-3.5">
                        {cand.primary_image_url && (
                          <img
                            src={cand.primary_image_url}
                            alt={cand.title}
                            className="h-24 w-24 shrink-0 rounded-xl object-cover border border-slate-200"
                          />
                        )}
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800">
                              {cand.match_label} ({Math.round(cand.similarity_score * 100)}%)
                            </span>
                            <StatusBadge status={cand.status} />
                          </div>
                          <p className="text-xs font-bold text-slate-500">
                            {cand.tracking_id} &bull; {formatDistance(cand.distance_meters)} away
                          </p>
                          <h3 className="font-semibold text-sm text-slate-900 line-clamp-1">
                            {cand.title}
                          </h3>
                          <p className="text-xs text-slate-600 line-clamp-2">{cand.description}</p>
                        </div>
                      </div>

                      <div className="space-y-2 border-t border-slate-200 pt-3">
                        <div className="grid grid-cols-3 gap-2 text-[11px]">
                          {[
                            { label: 'Visual', val: cand.similarity_breakdown?.visual_score || 0 },
                            { label: 'Description', val: cand.similarity_breakdown?.text_score || 0 },
                            { label: 'Proximity', val: cand.similarity_breakdown?.proximity_score || 0 },
                          ].map((metric) => (
                            <div key={metric.label} className="rounded-lg bg-white p-2 border border-slate-200">
                              <div className="flex justify-between text-slate-600 font-medium">
                                <span>{metric.label}</span>
                                <span className="text-slate-900 font-bold">
                                  {Math.round(metric.val * 100)}%
                                </span>
                              </div>
                              <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-slate-100">
                                <div
                                  className="h-full rounded-full bg-emerald-500"
                                  style={{ width: `${Math.round(metric.val * 100)}%` }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                        <div className="flex items-center justify-between pt-1">
                          <span className="text-xs font-medium text-slate-600">
                            {cand.report_count} {cand.report_count === 1 ? 'citizen' : 'citizens'} already reported
                          </span>
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => handleFinalSubmit(cand)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B1F3A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                          >
                            <GitMerge className="h-3.5 w-3.5 text-emerald-400" />
                            Link to This Issue
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-5">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <SeverityBadge severity={severity} />
                    <span>Not the same problem? You can still create a distinct complaint.</span>
                  </div>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleFinalSubmit(null)}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {submitting ? 'Submitting...' : 'Submit as New Separate Issue'}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

