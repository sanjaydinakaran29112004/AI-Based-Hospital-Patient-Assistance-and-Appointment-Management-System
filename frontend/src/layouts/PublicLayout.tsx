import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { useQueryClient } from '@tanstack/react-query';
import { HeartPulse, Menu, X, PhoneCall } from 'lucide-react';
import { RootState, clearCredentials } from '../store/store';
import { getRoleHome } from '../routes/ProtectedRoute';
import api from '../services/api';
import { getRefreshToken } from '../services/authStorage';
import { disconnectSocket } from '../services/socket';

const NAV_LINKS = [
  { to: '/', label: 'Home' },
  { to: '/branches', label: 'Branches' },
  { to: '/departments', label: 'Departments' },
  { to: '/doctors', label: 'Find a Doctor' },
  { to: '/services', label: 'Services' },
  { to: '/facilities', label: 'Facilities' },
  { to: '/book-appointment', label: 'Book' },
  { to: '/ai-assistant', label: 'AI Assistant' },
  { to: '/faq', label: 'FAQ' },
  { to: '/contact', label: 'Contact' },
];

export default function PublicLayout() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const user = useSelector((s: RootState) => s.auth.user);
  const dispatch = useDispatch();
  const queryClient = useQueryClient();

  const handleLogout = async () => {
    try {
      const rt = getRefreshToken();
      await api.post('/auth/logout', rt ? { refreshToken: rt } : {});
    } catch {}
    disconnectSocket();
    queryClient.clear();
    dispatch(clearCredentials());
    setOpen(false);
  };

  return (
    <div className="mc-public-canvas min-h-screen flex flex-col">
      <div className="bg-[#0F172A]/92 backdrop-blur-md text-slate-200 text-xs py-2 px-4 border-b border-white/10">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>MedCare General Hospital (Fictional Demo Data) • OPD: Mon–Sat 8:00 AM – 8:00 PM | Sun 9:00 AM – 2:00 PM</span>
          <span className="flex items-center gap-1.5 text-sky-300 font-medium">
            <PhoneCall className="w-3.5 h-3.5" /> 24/7 Emergency Helpline: +1 (555) 911-0000
          </span>
        </div>
      </div>

      <header className="mc-glass-header border-b sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 rounded-lg bg-[#0F766E] text-white flex items-center justify-center">
              <HeartPulse className="w-5 h-5" />
            </div>
            <div>
              <span className="font-bold text-slate-900 text-base block leading-tight">MedCare</span>
              <span className="text-[11px] text-slate-500 block leading-tight">Enterprise Healthcare</span>
            </div>
          </Link>

          <nav className="hidden xl:flex items-center gap-1">
            {NAV_LINKS.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                className={({ isActive }) =>
                  `px-2.5 py-2 rounded-lg text-sm font-medium transition-all duration-200 ${
                    isActive
                      ? 'bg-teal-50/80 text-[#0F766E] border border-teal-200/70 shadow-xs backdrop-blur-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60 border border-transparent'
                  }`
                }
              >
                {l.label}
              </NavLink>
            ))}
          </nav>

          <div className="hidden xl:flex items-center gap-2">
            {user ? (
              <>
                <Link to={getRoleHome(user.role)} className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#0F766E] text-white hover:bg-[#115E59]">
                  Portal Dashboard
                </Link>
                <button onClick={handleLogout} className="px-3 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100">
                  Logout
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className="px-4 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100">
                  Login
                </Link>
                <Link to="/register" className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#0F766E] text-white hover:bg-[#115E59]">
                  Register
                </Link>
              </>
            )}
          </div>

          <button className="xl:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100" onClick={() => setOpen(!open)}>
            {open ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>

        {open && (
          <div className="mc-glass-dropdown mc-dropdown-enter origin-top xl:hidden border-t px-4 py-3 space-y-1">
            {NAV_LINKS.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                onClick={() => setOpen(false)}
                className={({ isActive }) => `block px-3 py-2 rounded-lg text-sm font-medium ${isActive ? 'bg-teal-50 text-[#0F766E]' : 'text-slate-700'}`}
              >
                {l.label}
              </NavLink>
            ))}
            <div className="pt-2 border-t border-slate-100 flex gap-2">
              {user ? (
                <Link to={getRoleHome(user.role)} onClick={() => setOpen(false)} className="flex-1 text-center py-2 rounded-lg text-sm font-semibold bg-[#0F766E] text-white">
                  Dashboard
                </Link>
              ) : (
                <>
                  <Link to="/login" onClick={() => setOpen(false)} className="flex-1 text-center py-2 rounded-lg text-sm border border-slate-300">Login</Link>
                  <Link to="/register" onClick={() => setOpen(false)} className="flex-1 text-center py-2 rounded-lg text-sm bg-[#0F766E] text-white">Register</Link>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        <div key={location.pathname} className="mc-page-enter">
          <Outlet />
        </div>
      </main>

      <footer className="mc-glass-footer text-slate-300 mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-4 gap-8">
          <div>
            <div className="flex items-center gap-2 text-white font-bold text-lg">
              <HeartPulse className="w-5 h-5 text-[#0284C7]" /> MedCare General Hospital
            </div>
            <p className="mt-3 text-sm text-slate-400">Enterprise hospital patient assistance, queue coordination, and multi-branch appointment management.</p>
          </div>
          <div>
            <h4 className="text-white font-semibold text-sm mb-3">Hospital</h4>
            <ul className="space-y-2 text-sm">
              <li><Link to="/about" className="hover:text-white">About Hospital</Link></li>
              <li><Link to="/branches" className="hover:text-white">Hospital Branches</Link></li>
              <li><Link to="/facilities" className="hover:text-white">Facilities</Link></li>
              <li><Link to="/health-resources" className="hover:text-white">Health Resources</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="text-white font-semibold text-sm mb-3">Legal & Support</h4>
            <ul className="space-y-2 text-sm">
              <li><Link to="/privacy" className="hover:text-white">Privacy Policy</Link></li>
              <li><Link to="/terms" className="hover:text-white">Terms & Conditions</Link></li>
              <li><Link to="/faq" className="hover:text-white">FAQs</Link></li>
              <li><Link to="/contact" className="hover:text-white">Contact</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="text-white font-semibold text-sm mb-3">Central Campus</h4>
            <p className="text-sm text-slate-400">450 Healthcare Boulevard<br />Metro City 560001<br />+1 (555) 234-5678</p>
          </div>
        </div>
        <div className="border-t border-slate-800 py-4 text-center text-xs text-slate-500">
          © {new Date().getFullYear()} MedCare General Hospital • Enterprise Development Build (Fictional Data Only)
        </div>
      </footer>
    </div>
  );
}
