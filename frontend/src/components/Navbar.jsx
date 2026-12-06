import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Camera,
  Compass,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Navbar() {
  const { user, isAuthenticated, isStaff, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleLogout = () => {
    logout();
    setMenuOpen(false);
    navigate('/');
  };

  const navLinkClass = ({ isActive }) =>
    `inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
      isActive
        ? 'bg-emerald-500/15 text-emerald-300'
        : 'text-slate-200 hover:bg-white/10 hover:text-white'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#0B1F3A]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
        {/* Brand */}
        <Link to="/" className="flex items-center gap-2.5 text-white">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-emerald-600 shadow-sm shadow-emerald-950/50">
            <Compass className="h-5 w-5 text-white" />
          </div>
          <div>
            <span className="font-display text-lg font-bold tracking-tight text-white">
              Civic<span className="text-emerald-400">Lens</span>
            </span>
            <p className="hidden text-[10px] font-medium uppercase tracking-widest text-slate-400 sm:block">
              See it. Report it. Track it. Fix it.
            </p>
          </div>
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden items-center gap-1 md:flex">
          <NavLink to="/explore" className={navLinkClass}>
            <Compass className="h-4 w-4" />
            Explore Map
          </NavLink>

          {isAuthenticated && !isStaff && (
            <>
              <NavLink to="/dashboard" className={navLinkClass}>
                <LayoutDashboard className="h-4 w-4" />
                Dashboard
              </NavLink>
              <NavLink to="/report" className={navLinkClass}>
                <Camera className="h-4 w-4" />
                Report Issue
              </NavLink>
              <NavLink to="/my-reports" className={navLinkClass}>
                <FileText className="h-4 w-4" />
                My Reports
              </NavLink>
            </>
          )}

          {isStaff && (
            <NavLink to="/staff/dashboard" className={navLinkClass}>
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              Gov Command Center
            </NavLink>
          )}
        </nav>

        {/* Right Actions */}
        <div className="hidden items-center gap-2.5 md:flex">
          {isAuthenticated ? (
            <>
              <Link
                to="/profile"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/70 px-3 py-1.5 text-sm font-medium text-slate-100 hover:border-emerald-500/50 hover:bg-slate-800 transition"
              >
                <User className="h-4 w-4 text-emerald-400" />
                <span className="max-w-[140px] truncate">{user?.display_name || user?.username}</span>
                {isStaff && (
                  <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-emerald-300">
                    Staff
                  </span>
                )}
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-1.5 text-sm font-medium text-slate-300 hover:bg-white/10 hover:text-white transition"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            </>
          ) : (
            <>
              <Link
                to="/staff/login"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 transition"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                Staff Portal
              </Link>
              <Link
                to="/login"
                className="rounded-xl px-3.5 py-2 text-sm font-medium text-slate-200 hover:bg-white/10 transition"
              >
                Citizen Login
              </Link>
              <Link
                to="/register"
                className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-600 transition"
              >
                Get Started
              </Link>
            </>
          )}
        </div>

        {/* Mobile menu button */}
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          className="rounded-lg p-2 text-slate-200 hover:bg-white/10 md:hidden"
          aria-label="Toggle Menu"
        >
          {menuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {menuOpen && (
        <div className="border-t border-slate-800 bg-[#0B1F3A] px-4 py-4 md:hidden">
          <div className="flex flex-col gap-1.5">
            <NavLink to="/explore" className={navLinkClass} onClick={() => setMenuOpen(false)}>
              <Compass className="h-4 w-4" />
              Explore Map
            </NavLink>
            {isAuthenticated && !isStaff && (
              <>
                <NavLink to="/dashboard" className={navLinkClass} onClick={() => setMenuOpen(false)}>
                  <LayoutDashboard className="h-4 w-4" />
                  Dashboard
                </NavLink>
                <NavLink to="/report" className={navLinkClass} onClick={() => setMenuOpen(false)}>
                  <Camera className="h-4 w-4" />
                  Report Issue
                </NavLink>
                <NavLink to="/my-reports" className={navLinkClass} onClick={() => setMenuOpen(false)}>
                  <FileText className="h-4 w-4" />
                  My Reports
                </NavLink>
              </>
            )}
            {isStaff && (
              <NavLink to="/staff/dashboard" className={navLinkClass} onClick={() => setMenuOpen(false)}>
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                Gov Command Center
              </NavLink>
            )}
            <div className="my-2 border-t border-slate-800" />
            {isAuthenticated ? (
              <>
                <NavLink to="/profile" className={navLinkClass} onClick={() => setMenuOpen(false)}>
                  <User className="h-4 w-4 text-emerald-400" />
                  Profile ({user?.display_name || user?.username})
                </NavLink>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-left text-sm font-medium text-rose-300 hover:bg-white/10"
                >
                  <LogOut className="h-4 w-4" />
                  Sign Out
                </button>
              </>
            ) : (
              <div className="flex flex-col gap-2 pt-1">
                <Link
                  to="/login"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-xl border border-slate-700 px-4 py-2.5 text-center text-sm font-medium text-white"
                >
                  Citizen Login
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-xl bg-emerald-500 px-4 py-2.5 text-center text-sm font-semibold text-white"
                >
                  Register as Citizen
                </Link>
                <Link
                  to="/staff/login"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-xl bg-slate-800 px-4 py-2.5 text-center text-sm font-medium text-emerald-300"
                >
                  Government Staff Login
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

