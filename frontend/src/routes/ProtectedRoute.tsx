import { Navigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { RootState } from '../store/store';
import { UserRole } from '../types';

export function getRoleHome(role?: UserRole): string {
  switch (role) {
    case 'super_admin':
    case 'hospital_admin':
      return '/admin/dashboard';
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
  const user = useSelector((s: RootState) => s.auth.user);
  if (!user) return <Navigate to="/login" replace />;
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={getRoleHome(user.role)} replace />;
  }
  return children;
}
