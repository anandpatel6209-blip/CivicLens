import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Lock, ShieldCheck, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import ErrorBanner from '../components/ErrorBanner';

export default function StaffLoginPage() {
  const { staffLogin } = useAuth();
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await staffLogin(identifier, password);
      navigate('/staff/dashboard', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemoStaff = (username) => {
    setIdentifier(username);
    setPassword('Staff@1234');
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-140px)] max-w-5xl items-center justify-center px-4 py-12">
      <div className="grid w-full overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl md:grid-cols-12">
        <div className="bg-gradient-to-br from-[#0B1F3A] to-slate-900 p-8 text-white md:col-span-5 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
              <ShieldCheck className="h-4 w-4" />
              Municipal Operations Access
            </div>
            <h1 className="mt-4 font-display text-2xl font-bold">
              Government Staff Portal
            </h1>
            <p className="mt-2 text-sm text-slate-300 leading-relaxed">
              Authorized department engineers, field inspectors, and municipal admins can triage
              complaints, assign crews, update official statuses, and upload resolution proofs.
            </p>
          </div>

          <div className="mt-8 space-y-2.5 rounded-2xl border border-white/10 bg-white/5 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
              Demo Staff Credentials
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => fillDemoStaff('civic_admin')}
                className="rounded-xl bg-emerald-500/20 px-3 py-2 text-left text-xs text-emerald-100 hover:bg-emerald-500/30 transition"
              >
                <span className="font-semibold block">City Operations Admin</span>
                <span className="text-slate-300">civic_admin / Staff@1234</span>
              </button>
              <button
                type="button"
                onClick={() => fillDemoStaff('inspector_roads')}
                className="rounded-xl bg-white/10 px-3 py-2 text-left text-xs text-slate-100 hover:bg-white/20 transition"
              >
                <span className="font-semibold block">Senior Road Inspector</span>
                <span className="text-slate-300">inspector_roads / Staff@1234</span>
              </button>
            </div>
          </div>
        </div>

        <div className="p-8 md:col-span-7">
          <h2 className="font-display text-2xl font-bold text-slate-900">
            Authorized Staff Sign In
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Role-verified authentication for municipal staff accounts only.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <ErrorBanner message={error} />

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Staff Username or Gov Email
              </label>
              <div className="relative">
                <UserCheck className="absolute top-3 left-3.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="inspector_roads or admin@civiclens.gov"
                  className="w-full rounded-xl border border-slate-300 py-2.5 pr-3.5 pl-10 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute top-3 left-3.5 h-4 w-4 text-slate-400" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter staff password"
                  className="w-full rounded-xl border border-slate-300 py-2.5 pr-3.5 pl-10 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0B1F3A] px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition"
            >
              {submitting ? 'Verifying Role...' : 'Enter Command Center'}
              <ArrowRight className="h-4 w-4 text-emerald-400" />
            </button>
          </form>

          <p className="mt-6 border-t border-slate-100 pt-5 text-sm text-slate-600">
            Are you a citizen reporting an issue?{' '}
            <Link to="/login" className="font-semibold text-emerald-600 hover:text-emerald-700">
              Go to Citizen Login
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

