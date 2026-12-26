import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate, Link, useLocation } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { useQueryClient } from '@tanstack/react-query';
import {
  LayoutDashboard, User, Building2, Stethoscope, CalendarPlus, CalendarCheck,
  Bot, Bell, Settings, Users, Clock, HelpCircle, BarChart3, LogOut,
  HeartPulse, Menu, X, CreditCard, Ticket, MessageSquare, ShieldCheck,
  ClipboardList, ChevronLeft, ChevronRight, UserCheck,
} from 'lucide-react';
import { RootState, clearCredentials, setSelectedBranch, toggleSidebar, addToast } from '../store/store';
import { UserRole } from '../types';
import api from '../services/api';
import { getRefreshToken } from '../services/authStorage';
import { getSocket, disconnectSocket } from '../services/socket';
import ProfileMenu from '../components/ProfileMenu';

const ROLE_MENUS: Record<UserRole, { to: string; label: string; icon: any }[]> = {
  super_admin: [
    { to: '/admin/dashboard', label: 'Enterprise Dashboard', icon: LayoutDashboard },
    { to: '/admin/branches', label: 'Hospital Branches', icon: Building2 },
    { to: '/admin/departments', label: 'Departments', icon: ClipboardList },
    { to: '/admin/doctors', label: 'Doctors', icon: Stethoscope },
    { to: '/admin/receptionists', label: 'Receptionists', icon: UserCheck },
    { to: '/admin/patients', label: 'Patients', icon: Users },
    { to: '/admin/users', label: 'Users & Roles', icon: ShieldCheck },
    { to: '/admin/appointments', label: 'Appointments', icon: CalendarCheck },
    { to: '/admin/queue', label: 'Live Queue', icon: Clock },
    { to: '/admin/billing', label: 'Billing & Invoices', icon: CreditCard },
    { to: '/admin/kb', label: 'AI Knowledge & FAQs', icon: HelpCircle },
    { to: '/admin/reports', label: 'Reports & Analytics', icon: BarChart3 },
    { to: '/admin/tickets', label: 'Support Tickets', icon: Ticket },
    { to: '/admin/feedback', label: 'Patient Feedback', icon: MessageSquare },
    { to: '/admin/audit-logs', label: 'Audit Logs', icon: ShieldCheck },
    { to: '/admin/settings', label: 'Global Settings', icon: Settings },
  ],
  hospital_admin: [
    { to: '/hospital-admin/dashboard', label: 'Hospital Admin Dashboard', icon: LayoutDashboard },
    { to: '/hospital-admin/departments', label: 'Departments', icon: ClipboardList },
    { to: '/hospital-admin/doctors', label: 'Doctors', icon: Stethoscope },
    { to: '/hospital-admin/receptionists', label: 'Receptionists', icon: UserCheck },
    { to: '/hospital-admin/patients', label: 'Patients', icon: Users },
    { to: '/hospital-admin/users', label: 'Branch Users', icon: ShieldCheck },
    { to: '/hospital-admin/appointments', label: 'Appointments', icon: CalendarCheck },
    { to: '/hospital-admin/queue', label: 'Live Queue', icon: Clock },
    { to: '/hospital-admin/billing', label: 'Billing & Invoices', icon: CreditCard },
    { to: '/hospital-admin/kb', label: 'AI Knowledge & FAQs', icon: HelpCircle },
    { to: '/hospital-admin/reports', label: 'Reports & Analytics', icon: BarChart3 },
    { to: '/hospital-admin/tickets', label: 'Support Tickets', icon: Ticket },
    { to: '/hospital-admin/feedback', label: 'Patient Feedback', icon: MessageSquare },
  ],
  doctor: [
    { to: '/doctor/dashboard', label: 'Doctor Dashboard', icon: LayoutDashboard },
    { to: '/doctor/today-appointments', label: "Today's Appointments", icon: CalendarCheck },
    { to: '/doctor/appointments', label: 'All Appointments', icon: Clock },
    { to: '/doctor/queue', label: 'Patient Queue', icon: Users },
    { to: '/doctor/availability', label: 'Weekly Schedule', icon: CalendarPlus },
    { to: '/doctor/profile', label: 'My Profile', icon: User },
    { to: '/doctor/tickets', label: 'Support Tickets', icon: Ticket },
    { to: '/doctor/notifications', label: 'Notifications', icon: Bell },
  ],
  receptionist: [
    { to: '/reception/dashboard', label: 'Reception Desk', icon: LayoutDashboard },
    { to: '/reception/walk-in', label: 'Walk-In Registration', icon: Users },
    { to: '/reception/book', label: 'Book Appointment', icon: CalendarPlus },
    { to: '/reception/checkin', label: 'Check-In & Queue', icon: Clock },
    { to: '/reception/billing', label: 'Billing & Invoices', icon: CreditCard },
    { to: '/reception/tickets', label: 'Support Tickets', icon: Ticket },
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
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [branches, setBranches] = useState<any[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    api.get('/branches').then((r) => setBranches(r.data.data || [])).catch(() => {});
    api.get('/notifications').then((r) => setUnreadCount(r.data.unreadCount || 0)).catch(() => {});

    const socket = getSocket();
    const staffBranchId = user?.assignedBranch || user?.branch?._id;
    if (staffBranchId && user && ['hospital_admin', 'receptionist', 'doctor'].includes(user.role)) {
      socket.emit('join:branch', staffBranchId);
    }
    socket.on('notification:new', (notif: any) => {
      setUnreadCount((c) => c + 1);
      dispatch(addToast({ message: notif.title, type: 'info' }));
    });
    return () => {
      socket.off('notification:new');
    };
  }, [dispatch, user]);

  useEffect(() => {
    const socket = getSocket();
    if (user?.role === 'super_admin') {
      if (selectedBranchId) {
        socket.emit('join:branch', selectedBranchId);
      }
      return () => {
        if (selectedBranchId) {
          socket.emit('leave:branch', selectedBranchId);
        }
      };
    }
  }, [selectedBranchId, user?.role]);

  const handleBranchChange = (newBranchId: string) => {
    dispatch(setSelectedBranch(newBranchId));
    queryClient.invalidateQueries();
  };

  const staffBranchName =
    branches.find((b) => b._id === (user?.assignedBranch || user?.branch?._id))?.name ||
    user?.branch?.name ||
    '';

  const menu = user ? ROLE_MENUS[user.role] || [] : [];

  const handleLogout = async () => {
    try {
      const rt = getRefreshToken();
      await api.post('/auth/logout', rt ? { refreshToken: rt } : {});
    } catch {}
    disconnectSocket();
    queryClient.clear();
    dispatch(clearCredentials());
    navigate('/login');
  };

  const breadcrumbs = location.pathname.split('/').filter(Boolean);

  return (
    <div className="mc-app-canvas min-h-screen flex">
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 mc-glass-backdrop mc-modal-backdrop lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}
      <aside
        className={`mc-glass-sidebar fixed inset-y-0 left-0 z-40 h-screen text-slate-200 flex flex-col shrink-0 transition-[width,transform] duration-300 ease-out lg:sticky lg:top-0 ${
          collapsed ? 'w-20' : 'w-64'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-white/10 shrink-0">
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
          <div className="px-4 py-3 border-b border-white/10 bg-white/[0.04]">
            <p className="text-[11px] uppercase tracking-wider text-sky-300 font-semibold">{user?.role?.replace('_', ' ')}</p>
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
                  `group flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 ${
                    isActive ? 'mc-glass-nav-active' : 'text-slate-300 hover:bg-white/10 hover:text-white border border-transparent'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0 transition-transform duration-200 group-hover:scale-110" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        <div className="mc-glass-sidebar-footer p-3 shrink-0">
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-rose-300 hover:bg-rose-500/15 hover:text-rose-200 border border-transparent hover:border-rose-400/25"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>Logout</span>}
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="mc-glass-header h-16 border-b px-4 sm:px-6 flex items-center justify-between sticky top-0 z-30">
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
            {user?.role === 'super_admin' ? (
              <select
                aria-label="Select Hospital Branch"
                value={selectedBranchId}
                onChange={(e) => handleBranchChange(e.target.value)}
                className="mc-glass-control px-3 py-1.5 text-xs font-medium rounded-lg text-slate-700"
              >
                <option value="">All Branches</option>
                {branches.map((b) => (
                  <option key={b._id} value={b._id}>{b.name}</option>
                ))}
              </select>
            ) : staffBranchName ? (
              <span className="mc-glass-control hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg text-slate-700">
                <Building2 className="w-3.5 h-3.5 text-[#0F766E]" />
                {staffBranchName}
              </span>
            ) : null}
            <Link
              to={`/${user?.role === 'super_admin' ? 'admin/notifications' : user?.role === 'hospital_admin' ? 'hospital-admin/notifications' : user?.role === 'receptionist' ? 'reception/notifications' : `${user?.role}/notifications`}`}
              className="mc-glass-control relative p-2 rounded-lg text-slate-600"
            >
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span key={unreadCount} className="mc-badge-pop absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center shadow-sm">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </Link>
            <Link to="/" className="mc-glass-control text-xs font-medium px-3 py-1.5 rounded-lg text-slate-700">
              Public Site
            </Link>
            <ProfileMenu />
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <div key={location.pathname} className="mc-page-enter">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
