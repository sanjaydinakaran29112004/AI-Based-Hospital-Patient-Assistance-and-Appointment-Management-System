import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate, Link, useLocation } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import {
  LayoutDashboard, User, Building2, Stethoscope, CalendarPlus, CalendarCheck,
  Bot, Bell, Settings, Users, Clock, HelpCircle, BarChart3, LogOut,
  HeartPulse, Menu, X, CreditCard, Ticket, MessageSquare, ShieldCheck,
  ClipboardList, ChevronLeft, ChevronRight,
} from 'lucide-react';
import { RootState, clearCredentials, setSelectedBranch, toggleSidebar, addToast } from '../store/store';
import { UserRole } from '../types';
import api from '../services/api';
import { getSocket, disconnectSocket } from '../services/socket';

const ROLE_MENUS: Record<UserRole, { to: string; label: string; icon: any }[]> = {
  super_admin: [
    { to: '/admin/dashboard', label: 'Enterprise Dashboard', icon: LayoutDashboard },
    { to: '/admin/branches', label: 'Hospital Branches', icon: Building2 },
    { to: '/admin/departments', label: 'Departments', icon: ClipboardList },
    { to: '/admin/doctors', label: 'Doctors', icon: Stethoscope },
    { to: '/admin/patients', label: 'Patients', icon: Users },
    { to: '/admin/appointments', label: 'Appointments', icon: CalendarCheck },
    { to: '/admin/queue', label: 'Live Queue', icon: Clock },
    { to: '/admin/billing', label: 'Billing & Invoices', icon: CreditCard },
    { to: '/admin/kb', label: 'AI Knowledge & FAQs', icon: HelpCircle },
    { to: '/admin/reports', label: 'Reports & Analytics', icon: BarChart3 },
    { to: '/admin/tickets', label: 'Support Tickets', icon: Ticket },
    { to: '/admin/audit-logs', label: 'Audit Logs', icon: ShieldCheck },
    { to: '/admin/settings', label: 'Global Settings', icon: Settings },
  ],
  hospital_admin: [
    { to: '/admin/dashboard', label: 'Branch Dashboard', icon: LayoutDashboard },
    { to: '/admin/departments', label: 'Departments', icon: ClipboardList },
    { to: '/admin/doctors', label: 'Doctors', icon: Stethoscope },
    { to: '/admin/patients', label: 'Patients', icon: Users },
    { to: '/admin/appointments', label: 'Appointments', icon: CalendarCheck },
    { to: '/admin/queue', label: 'Live Queue', icon: Clock },
    { to: '/admin/billing', label: 'Billing & Invoices', icon: CreditCard },
    { to: '/admin/kb', label: 'AI Knowledge & FAQs', icon: HelpCircle },
    { to: '/admin/reports', label: 'Reports & Analytics', icon: BarChart3 },
    { to: '/admin/tickets', label: 'Support Tickets', icon: Ticket },
  ],
  doctor: [
    { to: '/doctor/dashboard', label: 'Doctor Dashboard', icon: LayoutDashboard },
    { to: '/doctor/today-appointments', label: "Today's Appointments", icon: CalendarCheck },
    { to: '/doctor/appointments', label: 'All Appointments', icon: Clock },
    { to: '/doctor/queue', label: 'Patient Queue', icon: Users },
    { to: '/doctor/availability', label: 'Weekly Schedule', icon: CalendarPlus },
    { to: '/doctor/profile', label: 'My Profile', icon: User },
    { to: '/doctor/notifications', label: 'Notifications', icon: Bell },
  ],
  receptionist: [
    { to: '/reception/dashboard', label: 'Reception Desk', icon: LayoutDashboard },
    { to: '/reception/walk-in', label: 'Walk-In Registration', icon: Users },
    { to: '/reception/book', label: 'Book Appointment', icon: CalendarPlus },
    { to: '/reception/checkin', label: 'Check-In & Queue', icon: Clock },
    { to: '/reception/billing', label: 'Billing & Invoices', icon: CreditCard },
    { to: '/reception/notifications', label: 'Notifications', icon: Bell },
  ],
  patient: [
    { to: '/patient/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/patient/book-appointment', label: 'Book Appointment', icon: CalendarPlus },
    { to: '/patient/appointments', label: 'My Appointments', icon: CalendarCheck },
    { to: '/patient/queue', label: 'Live Queue Status', icon: Clock },
    { to: '/patient/invoices', label: 'My Invoices', icon: CreditCard },
    { to: '/patient/doctors', label: 'Find Doctors', icon: Stethoscope },
    { to: '/patient/ai-assistant', label: 'AI Assistant', icon: Bot },
    { to: '/patient/notifications', label: 'Notifications', icon: Bell },
    { to: '/patient/feedback', label: 'Feedback', icon: MessageSquare },
    { to: '/patient/tickets', label: 'Support Tickets', icon: Ticket },
    { to: '/patient/profile', label: 'My Profile', icon: User },
  ],
};

export default function DashboardLayout() {
  const user = useSelector((s: RootState) => s.auth.user);
  const selectedBranchId = useSelector((s: RootState) => s.auth.selectedBranchId);
  const collapsed = useSelector((s: RootState) => s.ui.sidebarCollapsed);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [branches, setBranches] = useState<any[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    api.get('/branches').then((r) => setBranches(r.data.data || [])).catch(() => {});
    api.get('/notifications').then((r) => setUnreadCount(r.data.unreadCount || 0)).catch(() => {});

    const socket = getSocket();
    socket.on('notification:new', (notif: any) => {
      setUnreadCount((c) => c + 1);
      dispatch(addToast({ message: notif.title, type: 'info' }));
    });
    return () => {
      socket.off('notification:new');
    };
  }, [dispatch]);

  const menu = user ? ROLE_MENUS[user.role] || [] : [];

  const handleLogout = async () => {
    try {
      await api.post('/auth/logout', { refreshToken: localStorage.getItem('medcare_refresh_token') });
    } catch {}
    disconnectSocket();
    dispatch(clearCredentials());
    navigate('/login');
  };

  const breadcrumbs = location.pathname.split('/').filter(Boolean);

  return (
    <div className="min-h-screen flex bg-[#F8FAFC]">
      <aside
        className={`fixed inset-y-0 left-0 z-40 bg-[#0F172A] text-slate-200 flex flex-col transition-all lg:static ${
          collapsed ? 'w-20' : 'w-64'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-800">
          <Link to="/" className="flex items-center gap-2.5 text-white font-bold overflow-hidden">
            <HeartPulse className="w-6 h-6 text-[#0284C7] shrink-0" />
            {!collapsed && <span className="truncate">MedCare CRM</span>}
          </Link>
          <button className="hidden lg:block text-slate-400 hover:text-white" onClick={() => dispatch(toggleSidebar())}>
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
          <button className="lg:hidden text-slate-400" onClick={() => setMobileOpen(false)}>
            <X className="w-5 h-5" />
          </button>
        </div>

        {!collapsed && (
          <div className="px-4 py-3 border-b border-slate-800">
            <p className="text-[11px] uppercase tracking-wider text-sky-400 font-semibold">{user?.role?.replace('_', ' ')}</p>
            <p className="text-sm font-medium text-white truncate mt-0.5">{user?.name}</p>
          </div>
        )}

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {menu.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                    isActive ? 'bg-[#0F766E] text-white' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800">
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-rose-300 hover:bg-slate-800"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>Logout</span>}
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <button className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100" onClick={() => setMobileOpen(true)}>
              <Menu className="w-5 h-5" />
            </button>
            <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-500 capitalize">
              {breadcrumbs.map((b, i) => (
                <span key={i} className="flex items-center gap-1.5">
                  {i > 0 && <span>/</span>}
                  <span className={i === breadcrumbs.length - 1 ? 'font-semibold text-slate-800' : ''}>{b.replace(/-/g, ' ')}</span>
                </span>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3">
            {user?.role === 'super_admin' && (
              <select
                value={selectedBranchId}
                onChange={(e) => dispatch(setSelectedBranch(e.target.value))}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
              >
                <option value="">All Branches</option>
                {branches.map((b) => (
                  <option key={b._id} value={b._id}>{b.name}</option>
                ))}
              </select>
            )}
            <Link
              to={`/${user?.role === 'super_admin' || user?.role === 'hospital_admin' ? 'admin/dashboard' : user?.role === 'receptionist' ? 'reception/notifications' : `${user?.role}/notifications`}`}
              className="relative p-2 rounded-lg text-slate-600 hover:bg-slate-100"
            >
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </Link>
            <Link to="/" className="text-xs font-medium px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">
              Public Site
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
