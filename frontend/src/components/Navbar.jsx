import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Headset, HeartPulse, FlaskConical, Menu, ShieldCheck, Stethoscope, User, X } from 'lucide-react';
import { cn } from '../lib/utils';

export const PANELS = [
  { to: '/patient', label: 'Patient', icon: User },
  { to: '/doctor', label: 'Doctor', icon: Stethoscope },
  { to: '/lab', label: 'Lab Worker', icon: FlaskConical },
  { to: '/employee', label: 'Employee', icon: Headset },
  { to: '/admin', label: 'Admin', icon: ShieldCheck },
];

const linkClass = ({ isActive }) =>
  cn(
    'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
    isActive ? 'bg-teal-50 text-teal-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
  );

export default function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
      <nav aria-label="Main" className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
        <Link to="/" className="flex items-center gap-2 text-lg font-bold text-teal-700">
          <HeartPulse className="h-6 w-6" aria-hidden="true" />
          MediCare AI <span className="text-xs font-semibold text-slate-400">v3</span>
        </Link>

        <ul className="hidden items-center gap-1 md:flex">
          {PANELS.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <NavLink to={to} className={linkClass}>
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
              </NavLink>
            </li>
          ))}
        </ul>

        <button
          type="button"
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 md:hidden"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={menuOpen}
          aria-controls="mobile-menu"
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <X className="h-6 w-6" aria-hidden="true" /> : <Menu className="h-6 w-6" aria-hidden="true" />}
        </button>
      </nav>

      {menuOpen && (
        <ul id="mobile-menu" className="space-y-1 border-t border-slate-200 bg-white px-4 py-3 md:hidden">
          {PANELS.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <NavLink to={to} className={linkClass}>
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      )}
    </header>
  );
}