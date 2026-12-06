import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Lock, Mail, ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import ErrorBanner from '../components/ErrorBanner';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const from = location.state?.from || '/dashboard';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const user = await login(identifier, password);
      if (user.role === 'STAFF' || user.role === 'ADMIN') {
        navigate('/staff/dashboard', { replace: true });
      } else {
        navigate(from, { replace: true });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemoCitizen = () => {
    setIdentifier('ananya_sharma');
    setPassword('Citizen@1234');
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-140px)] max-w-5xl items-center justify-center px-4 py-12">
      <div className="grid w-full overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl md:grid-cols-12">
        <div className="bg-[#0B1F3A] p-8 text-white md:col-span-5 flex flex-col justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-semibold text-emerald-300">
              <Sparkles className="h-3.5 w-3.5" />
              Citizen Portal
            </span>
            <h1 className="mt-4 font-display text-2xl font-bold">
              Welcome back to CivicLens
            </h1>
            <p className="mt-2 text-sm text-slate-300">
              Report street issues with AI analysis, verify nearby complaints within 5 km, and track
              every repair step transparently.
            </p>
          </div>

          <div className="mt-8 rounded-2xl border border-white/10 bg-white/5 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
              Hackathon Demo Account
            </p>
            <p className="mt-1 text-xs text-slate-300">
              Username: <code className="text-white">ananya_sharma</code>
              <br />
              Password: <code className="text-white">Citizen@1234</code>
            </p>
            <button
              type="button"
              onClick={fillDemoCitizen}
              className="mt-3 w-full rounded-xl bg-emerald-500/20 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 transition"
            >
              Auto-fill Demo Citizen
            </button>
          </div>
        </div>

        <div className="p-8 md:col-span-7">
          <h2 className="font-display text-2xl font-bold text-slate-900">Citizen Sign In</h2>
          <p className="mt-1 text-sm text-slate-500">
            Sign in with your username or email address.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <ErrorBanner message={error} />

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Username or Email
              </label>
              <div className="relative">
                <Mail className="absolute top-3 left-3.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="ananya_sharma or ananya@civiclens.demo"
                  className="w-full rounded-xl border border-slate-300 py-2.5 pr-3.5 pl-10 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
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
                  placeholder="Enter your password"
                  className="w-full rounded-xl border border-slate-300 py-2.5 pr-3.5 pl-10 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60 transition"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5 text-sm">
            <p className="text-slate-600">
              New to CivicLens?{' '}
              <Link to="/register" className="font-semibold text-emerald-600 hover:text-emerald-700">
                Create Citizen Account
              </Link>
            </p>
            <Link
              to="/staff/login"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-[#0B1F3A]"
            >
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Government Staff Portal
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

