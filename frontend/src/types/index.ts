export type UserRole = 'super_admin' | 'hospital_admin' | 'doctor' | 'receptionist' | 'patient';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  permissions: string[];
  assignedBranch?: string | null;
  phone?: string;
  avatarUrl?: string;
  patientId?: string;
  patientCode?: string;
  doctorId?: string;
  doctorCode?: string;
  branch?: { _id: string; name: string; code: string };
}

export interface ToastItem {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info';
}
