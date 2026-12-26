import { Navigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { RootState } from '../store/store';
import { UserRole } from '../types';

export function getRoleHome(role?: UserRole): string {
  switch (role) {
    case 'super_admin':
      return '/admin/dashboard';
    case 'hospital_admin':
      return '/hospital-admin/dashboard';
    case 'doctor':
      return '/doctor/dashboard';
    case 'receptionist':
      return '/reception/dashboard';
    case 'patient':
      return '/patient/dashboard';
    default:
      return '/login';
  }
}

export default function ProtectedRoute({ children, allowedRoles }: { children: JSX.Element; allowedRoles?: UserRole[] }) {
  const { user, authChecked } = useSelector((s: RootState) => s.auth);
  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] text-sm text-slate-500">
        Verifying session...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={getRoleHome(user.role)} replace />;
  }
  return children;
}
