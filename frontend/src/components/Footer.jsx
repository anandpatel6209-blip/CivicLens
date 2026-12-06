import { Link } from 'react-router-dom';
import { Compass, ShieldCheck } from 'lucide-react';

export default function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-[#0B1F3A] text-slate-300">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white">
            <Compass className="h-5 w-5" />
          </div>
          <div>
            <p className="font-display text-base font-bold text-white">
              Civic<span className="text-emerald-400">Lens</span>
            </p>
            <p className="text-xs text-slate-400">
              See it. Report it. Track it. Fix it. — Smart-city issue intelligence & municipal resolution.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-sm">
          <Link to="/explore" className="hover:text-emerald-300 transition">
            Explore Nearby Issues
          </Link>
          <Link to="/report" className="hover:text-emerald-300 transition">
            Report an Issue
          </Link>
          <Link to="/staff/login" className="inline-flex items-center gap-1.5 text-emerald-300 hover:text-emerald-200 transition">
            <ShieldCheck className="h-4 w-4" />
            Government Staff Portal
          </Link>
        </div>
      </div>
    </footer>
  );
}

