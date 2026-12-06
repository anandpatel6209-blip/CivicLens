import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Compass,
  GitMerge,
  MapPin,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { issuesApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import SeverityBadge from '../components/SeverityBadge';
import AiStatusBadge from '../components/AiStatusBadge';

export default function LandingPage() {
  const { isAuthenticated, isStaff } = useAuth();
  const [stats, setStats] = useState(null);
  const [recentIssues, setRecentIssues] = useState([]);

  useEffect(() => {
    issuesApi.publicStats().then(setStats).catch(() => {});
    issuesApi
      .list({ page_size: 3 })
      .then((res) => setRecentIssues((res.results || res || []).slice(0, 3)))
      .catch(() => {});
  }, []);

  const steps = [
    {
      num: '01',
      icon: Camera,
      title: 'Capture & Pin GPS',
      desc: 'Snap a photo of a pothole, broken pole, garbage pile, or water leak and confirm the exact spot on OpenStreetMap.',
    },
    {
      num: '02',
      icon: Sparkles,
      title: 'Gemini Vision Inspection',
      desc: 'Backend Gemini AI classifies the issue, estimates severity, drafts a clean description, and filters out blurry or non-civic images.',
    },
    {
      num: '03',
      icon: GitMerge,
      title: '5 km Smart Deduplication',
      desc: 'PostGIS geospatial search plus visual and text similarity finds probable duplicates within 5 km so citizens confirm instead of flooding queues.',
    },
    {
      num: '04',
      icon: CheckCircle2,
      title: 'Track & Verify Resolution',
      desc: 'Municipal departments assign field crews, update official milestones, and upload proof-of-resolution photographs.',
    },
  ];

  return (
    <div className="bg-slate-50">
      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#0B1F3A] via-[#0F294A] to-[#0B1F3A] text-white">
        <div className="bg-civic-grid absolute inset-0 opacity-70" />
        <div className="absolute -top-24 right-0 h-96 w-96 rounded-full bg-emerald-500/15 blur-3xl" />
        <div className="absolute -bottom-24 left-0 h-80 w-80 rounded-full bg-sky-500/10 blur-3xl" />

        <div className="relative mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <div className="grid items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-semibold text-emerald-300">
                <Sparkles className="h-3.5 w-3.5" />
                AI-Powered Smart City Issue Resolution Platform
              </div>

              <h1 className="mt-5 font-display text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl">
                See it. Report it.{' '}
                <span className="text-emerald-400">Track it. Fix it.</span>
              </h1>

              <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
                CivicLens turns citizen street photos into structured municipal work orders using
                Google Gemini vision analysis, 5 km PostGIS duplicate detection, and transparent
                government resolution tracking.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <Link
                  to={isAuthenticated ? (isStaff ? '/staff/dashboard' : '/report') : '/report'}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-emerald-950/40 hover:bg-emerald-400 transition"
                >
                  {isStaff ? 'Open Gov Command Center' : 'Report a Civic Issue'}
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/explore"
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-600 bg-white/5 px-6 py-3.5 text-sm font-semibold text-white hover:bg-white/10 transition"
                >
                  <MapPin className="h-4 w-4 text-emerald-400" />
                  Explore Nearby Map
                </Link>
                {!isAuthenticated && (
                  <Link
                    to="/staff/login"
                    className="inline-flex items-center gap-2 rounded-xl px-4 py-3.5 text-sm font-medium text-emerald-300 hover:text-emerald-200 transition"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    Government Staff Login
                  </Link>
                )}
              </div>
            </div>

            {/* Live Platform Stats Card */}
            <div className="lg:col-span-5">
              <div className="rounded-3xl border border-white/10 bg-white/5 p-6 backdrop-blur-md shadow-2xl">
                <div className="flex items-center justify-between border-b border-white/10 pb-4">
                  <div className="flex items-center gap-2">
                    <Compass className="h-5 w-5 text-emerald-400" />
                    <span className="text-sm font-semibold text-white">Live Civic Pulse</span>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Active Network
                  </span>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-4">
                  <div className="rounded-2xl bg-slate-900/60 p-4 border border-white/5">
                    <p className="text-xs font-medium text-slate-400">Tracked Issues</p>
                    <p className="mt-1 font-display text-3xl font-bold text-white">
                      {stats?.total_issues ?? '—'}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-slate-900/60 p-4 border border-white/5">
                    <p className="text-xs font-medium text-slate-400">Resolved With Proof</p>
                    <p className="mt-1 font-display text-3xl font-bold text-emerald-400">
                      {stats?.resolved_issues ?? '—'}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-slate-900/60 p-4 border border-white/5">
                    <p className="text-xs font-medium text-slate-400">In Progress</p>
                    <p className="mt-1 font-display text-3xl font-bold text-amber-300">
                      {stats?.in_progress_issues ?? '—'}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-slate-900/60 p-4 border border-white/5">
                    <p className="text-xs font-medium text-slate-400">Active Departments</p>
                    <p className="mt-1 font-display text-3xl font-bold text-sky-300">
                      {stats?.active_departments ?? '6'}
                    </p>
                  </div>
                </div>

                <div className="mt-5 space-y-2.5">
                  <div className="flex items-center justify-between rounded-2xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
                    <span className="flex items-center gap-2">
                      <Users className="h-4 w-4 text-emerald-400" />
                      5 km PostGIS + Visual Duplicate Grouping
                    </span>
                    <span className="font-semibold text-emerald-300">
                      {stats?.total_reports ?? '—'} reports
                    </span>
                  </div>

                  {stats && (
                    <div
                      className={`flex items-center justify-between rounded-2xl border px-4 py-2.5 text-xs ${
                        stats.gemini_configured
                          ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-200'
                          : 'border-amber-400/30 bg-amber-500/10 text-amber-200'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <Sparkles className="h-4 w-4" />
                        {stats.gemini_configured
                          ? `Gemini AI Connected (${stats.gemini_model})`
                          : 'Gemini API Key Missing — Manual Fallback Ready'}
                      </span>
                      <span className="font-semibold">
                        {stats.gemini_configured ? 'Live' : 'Setup'}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Supported Smart-City Issue Categories */}
      <section className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6 lg:px-8">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Detects &amp; Routes:
          </span>
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-700">
            {[
              { label: 'Potholes', dot: 'bg-orange-500' },
              { label: 'Damaged Roads', dot: 'bg-amber-500' },
              { label: 'Broken Electric Poles', dot: 'bg-rose-500' },
              { label: 'Overflowing Drains', dot: 'bg-sky-600' },
              { label: 'Garbage Piles', dot: 'bg-lime-600' },
              { label: 'Water Leakage', dot: 'bg-cyan-500' },
              { label: 'Streetlight Outages', dot: 'bg-violet-500' },
            ].map((item) => (
              <span
                key={item.label}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1"
              >
                <span className={`h-2 w-2 rounded-full ${item.dot}`} />
                {item.label}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto">
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-600">
            End-to-End Civic Workflow
          </p>
          <h2 className="mt-2 font-display text-3xl font-bold text-slate-900 sm:text-4xl">
            From street photograph to verified municipal repair
          </h2>
          <p className="mt-3 text-sm text-slate-600 sm:text-base">
            Designed to reduce duplicate complaint clutter while giving citizens complete visibility
            into every department dispatch.
          </p>
        </div>

        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((step) => {
            const Icon = step.icon;
            return (
              <div
                key={step.num}
                className="group rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm hover:border-emerald-300 hover:shadow-md transition"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 group-hover:bg-emerald-600 group-hover:text-white transition">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="font-display text-sm font-bold text-slate-300">{step.num}</span>
                </div>
                <h3 className="mt-5 font-display text-lg font-bold text-slate-900">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{step.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Live Sample Reports */}
      {recentIssues.length > 0 && (
        <section className="border-t border-slate-200/80 bg-white py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-emerald-600">
                  Public Transparency Feed
                </p>
                <h2 className="mt-1 font-display text-2xl font-bold text-slate-900 sm:text-3xl">
                  Recent Civic Issues Reported Nearby
                </h2>
              </div>
              <Link
                to="/explore"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-600 hover:text-emerald-700"
              >
                Open Interactive Map
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="mt-8 grid gap-6 md:grid-cols-3">
              {recentIssues.map((issue) => (
                <Link
                  key={issue.id}
                  to={`/issues/${issue.id}`}
                  className="group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm hover:border-emerald-300 hover:shadow-md transition"
                >
                  <div className="relative h-44 w-full bg-slate-100">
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
                    <div className="absolute top-3 left-3 flex gap-1.5">
                      <StatusBadge status={issue.status} />
                    </div>
                  </div>
                  <div className="p-5">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="font-semibold text-slate-700">{issue.tracking_id}</span>
                      <SeverityBadge severity={issue.severity} />
                    </div>
                    <h3 className="mt-2 line-clamp-1 font-display text-base font-bold text-slate-900">
                      {issue.title}
                    </h3>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-600">{issue.description}</p>
                    <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                      <AiStatusBadge aiStatus={issue.ai_status} confidence={issue.ai_confidence} />
                      <span className="text-xs font-medium text-slate-500">
                        {issue.report_count} {issue.report_count === 1 ? 'report' : 'reports'}
                      </span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Dual-Role Entry Cards */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-6 md:grid-cols-2">
          <div className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
            <div>
              <span className="inline-block rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
                For Citizens
              </span>
              <h3 className="mt-3 font-display text-2xl font-bold text-slate-900">
                Report issues in under 30 seconds
              </h3>
              <p className="mt-2 text-sm text-slate-600">
                Snap a photo, verify AI-generated details, confirm nearby duplicates within 5 km, and
                follow every status milestone until repair proof is posted.
              </p>
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                to="/report"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 transition"
              >
                <Camera className="h-4 w-4" />
                Submit a Report
              </Link>
              <Link
                to="/explore"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                Browse Nearby Map
              </Link>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-3xl bg-[#0B1F3A] p-8 text-white shadow-sm">
            <div>
              <span className="inline-block rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-bold text-emerald-300">
                For Municipal Departments
              </span>
              <h3 className="mt-3 font-display text-2xl font-bold text-white">
                Citywide triage &amp; verified resolution
              </h3>
              <p className="mt-2 text-sm text-slate-300">
                Prioritize high-severity alerts, review grouped citizen duplicates, dispatch field
                officers, and publish proof-of-resolution photos with an immutable audit log.
              </p>
            </div>
            <div className="mt-6">
              <Link
                to={isStaff ? '/staff/dashboard' : '/staff/login'}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-[#0B1F3A] hover:bg-slate-100 transition"
              >
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                {isStaff ? 'Go to Command Center' : 'Government Staff Portal'}
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

