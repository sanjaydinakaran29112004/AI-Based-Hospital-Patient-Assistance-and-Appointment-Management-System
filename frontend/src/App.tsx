import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { RootState, setValidatedUser, clearCredentials } from './store/store';
import api from './services/api';
import { getAccessToken } from './services/authStorage';
import ProtectedRoute, { getRoleHome } from './routes/ProtectedRoute';
import PublicLayout from './layouts/PublicLayout';
import DashboardLayout from './layouts/DashboardLayout';
import { ToastContainer } from './components/UI';

import {
  HomePage, BranchesPage, DepartmentsPage, DepartmentDetailsPage,
  FindDoctorsPage, DoctorDetailsPage, AboutPage, ServicesFacilitiesPage,
  AiAssistantPage, FaqPage, ContactPage, LegalPage,
} from './pages/public/PublicPages';
import { LoginPage, RegisterPage } from './pages/public/AuthPages';

import {
  PatientDashboard, BookAppointmentPage, MyAppointmentsPage,
  PatientQueuePage, PatientInvoicesPage, PatientProfilePage, PatientFeedbackTicketsPage,
} from './pages/patient/PatientPortal';

import {
  DoctorDashboard, DoctorAppointmentsPage, DoctorQueuePage,
  DoctorAvailabilityPage, DoctorProfilePage,
} from './pages/doctor/DoctorPortal';

import {
  ReceptionDashboard, WalkInRegistrationPage, ReceptionBookPage,
  CheckInQueuePage, ReceptionBillingPage,
} from './pages/reception/ReceptionPortal';

import {
  AdminDashboard, AdminBranchesPage, CreateBranchAdminPage, AdminDepartmentsPage, AdminDoctorsPage,
  AdminReceptionistsPage, AdminPatientsPage, AdminUsersPage, AdminAppointmentsPage,
  AdminKbFaqsPage, AdminReportsPage, AdminAuditSettingsPage,
} from './pages/admin/AdminPortal';

import NotificationsPage from './pages/shared/NotificationsPage';
import { SupportTicketsPage } from './pages/shared/SupportTicketsPage';

function BookRedirect() {
  const user = useSelector((s: RootState) => s.auth.user);
  if (user?.role === 'patient') return <Navigate to="/patient/book-appointment" replace />;
  if (user) return <Navigate to={getRoleHome(user.role)} replace />;
  return <Navigate to="/login" replace />;
}

export default function App() {
  const dispatch = useDispatch();

  useEffect(() => {
    const token = getAccessToken();
    if (!token) return;
    api
      .get('/auth/me')
      .then((res) => {
        if (res.data?.user?.role) {
          dispatch(setValidatedUser(res.data.user));
        } else {
          dispatch(clearCredentials());
        }
      })
      .catch(() => {
        dispatch(clearCredentials());
      });
  }, [dispatch]);

  return (
    <BrowserRouter>
      <ToastContainer />
      <Routes>
        <Route element={<PublicLayout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/branches" element={<BranchesPage />} />
          <Route path="/departments" element={<DepartmentsPage />} />
          <Route path="/departments/:id" element={<DepartmentDetailsPage />} />
          <Route path="/services" element={<ServicesFacilitiesPage mode="services" />} />
          <Route path="/facilities" element={<ServicesFacilitiesPage mode="facilities" />} />
          <Route path="/health-resources" element={<ServicesFacilitiesPage mode="resources" />} />
          <Route path="/doctors" element={<FindDoctorsPage />} />
          <Route path="/doctors/:id" element={<DoctorDetailsPage />} />
          <Route path="/book-appointment" element={<BookRedirect />} />
          <Route path="/ai-assistant" element={<AiAssistantPage />} />
          <Route path="/faq" element={<FaqPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/privacy" element={<LegalPage type="privacy" />} />
          <Route path="/terms" element={<LegalPage type="terms" />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
        </Route>

        <Route path="/patient" element={<ProtectedRoute allowedRoles={['patient']}><DashboardLayout /></ProtectedRoute>}>
          <Route path="dashboard" element={<PatientDashboard />} />
          <Route path="book-appointment" element={<BookAppointmentPage />} />
          <Route path="appointments" element={<MyAppointmentsPage />} />
          <Route path="queue" element={<PatientQueuePage />} />
          <Route path="invoices" element={<PatientInvoicesPage />} />
          <Route path="doctors" element={<FindDoctorsPage />} />
          <Route path="ai-assistant" element={<AiAssistantPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="feedback" element={<PatientFeedbackTicketsPage mode="feedback" />} />
          <Route path="tickets" element={<PatientFeedbackTicketsPage mode="tickets" />} />
          <Route path="profile" element={<PatientProfilePage />} />
        </Route>

        <Route path="/doctor" element={<ProtectedRoute allowedRoles={['doctor']}><DashboardLayout /></ProtectedRoute>}>
          <Route path="dashboard" element={<DoctorDashboard />} />
          <Route path="today-appointments" element={<DoctorAppointmentsPage mode="today" />} />
          <Route path="appointments" element={<DoctorAppointmentsPage mode="all" />} />
          <Route path="queue" element={<DoctorQueuePage />} />
          <Route path="availability" element={<DoctorAvailabilityPage />} />
          <Route path="profile" element={<DoctorProfilePage />} />
          <Route path="tickets" element={<SupportTicketsPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
        </Route>

        <Route path="/reception" element={<ProtectedRoute allowedRoles={['receptionist']}><DashboardLayout /></ProtectedRoute>}>
          <Route path="dashboard" element={<ReceptionDashboard />} />
          <Route path="walk-in" element={<WalkInRegistrationPage />} />
          <Route path="book" element={<ReceptionBookPage />} />
          <Route path="checkin" element={<CheckInQueuePage />} />
          <Route path="billing" element={<ReceptionBillingPage />} />
          <Route path="tickets" element={<SupportTicketsPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
        </Route>

        <Route path="/admin" element={<ProtectedRoute allowedRoles={['super_admin']}><DashboardLayout /></ProtectedRoute>}>
          <Route path="dashboard" element={<AdminDashboard />} />
          <Route path="branches" element={<AdminBranchesPage />} />
          <Route path="branches/new" element={<CreateBranchAdminPage />} />
          <Route path="departments" element={<AdminDepartmentsPage />} />
          <Route path="doctors" element={<AdminDoctorsPage />} />
          <Route path="receptionists" element={<AdminReceptionistsPage />} />
          <Route path="patients" element={<AdminPatientsPage />} />
          <Route path="users" element={<AdminUsersPage />} />
          <Route path="appointments" element={<AdminAppointmentsPage />} />
          <Route path="queue" element={<CheckInQueuePage />} />
          <Route path="billing" element={<ReceptionBillingPage />} />
          <Route path="kb" element={<AdminKbFaqsPage />} />
          <Route path="reports" element={<AdminReportsPage />} />
          <Route path="tickets" element={<AdminAuditSettingsPage mode="tickets" />} />
          <Route path="feedback" element={<AdminAuditSettingsPage mode="feedback" />} />
          <Route path="audit-logs" element={<AdminAuditSettingsPage mode="audit" />} />
          <Route path="settings" element={<AdminAuditSettingsPage mode="settings" />} />
          <Route path="notifications" element={<NotificationsPage />} />
        </Route>

        <Route path="/hospital-admin" element={<ProtectedRoute allowedRoles={['hospital_admin']}><DashboardLayout /></ProtectedRoute>}>
          <Route path="dashboard" element={<AdminDashboard />} />
          <Route path="departments" element={<AdminDepartmentsPage />} />
          <Route path="doctors" element={<AdminDoctorsPage />} />
          <Route path="receptionists" element={<AdminReceptionistsPage />} />
          <Route path="patients" element={<AdminPatientsPage />} />
          <Route path="users" element={<AdminUsersPage />} />
          <Route path="appointments" element={<AdminAppointmentsPage />} />
          <Route path="queue" element={<CheckInQueuePage />} />
          <Route path="billing" element={<ReceptionBillingPage />} />
          <Route path="kb" element={<AdminKbFaqsPage />} />
          <Route path="reports" element={<AdminReportsPage />} />
          <Route path="tickets" element={<AdminAuditSettingsPage mode="tickets" />} />
          <Route path="feedback" element={<AdminAuditSettingsPage mode="feedback" />} />
          <Route path="notifications" element={<NotificationsPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
