import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useDispatch, useSelector } from 'react-redux';
import { Users, Stethoscope, Building2, CalendarCheck, CreditCard, X, AlertTriangle, Bot, ArrowLeft, Plus, ShieldCheck } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import api from '../../services/api';
import { RootState, addToast } from '../../store/store';
import { MetricCard, SkeletonLoader, StatusBadge, ConfirmDialog } from '../../components/UI';
import {
  DateRangeKey,
  DateRangeFilter,
  ChartCard,
  AnalyticsBarChart,
  AnalyticsLineChart,
  AnalyticsAreaChart,
  AnalyticsDonutChart,
} from '../../components/DashboardCharts';

export function AdminDashboard() {
  const user = useSelector((s: RootState) => s.auth.user);
  const branchId = useSelector((s: RootState) => s.auth.selectedBranchId);
  const [range, setRange] = useState<DateRangeKey>('30d');
  const isHospitalAdmin = user?.role === 'hospital_admin';

  const { data, isLoading } = useQuery({
    queryKey: ['admin-dashboard', branchId],
    queryFn: async () => (await api.get('/dashboard/stats', { params: branchId ? { branch: branchId } : {} })).data,
  });

  const { data: analyticsData, isLoading: loadingCharts } = useQuery({
    queryKey: ['admin-analytics', branchId, range],
    queryFn: async () =>
      (await api.get('/dashboard/analytics', { params: { range, ...(branchId && { branch: branchId }) } })).data,
  });

  if (isLoading) return <SkeletonLoader rows={6} />;
  const stats = data?.stats || {};
  const charts = analyticsData?.charts || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-slate-900">
          {isHospitalAdmin ? 'Hospital Admin Dashboard' : 'Super Admin Dashboard'}
        </h1>
        <DateRangeFilter value={range} onChange={setRange} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <MetricCard label="Patients" value={stats.totalPatients ?? 0} icon={Users} />
        <MetricCard label="Active Doctors" value={stats.activeDoctors ?? 0} icon={Stethoscope} accent="text-[#0284C7] bg-sky-50" />
        <MetricCard label="Branches" value={stats.totalBranches ?? 0} icon={Building2} accent="text-indigo-700 bg-indigo-50" />
        <MetricCard label="Today Visits" value={stats.todayAppointments ?? 0} icon={CalendarCheck} accent="text-amber-700 bg-amber-50" />
        <MetricCard label="Revenue (Sim)" value={`$${stats.operationalRevenue ?? 0}`} icon={CreditCard} accent="text-emerald-700 bg-emerald-50" />
      </div>

      {isHospitalAdmin ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <ChartCard title="Daily Patient Registrations" subtitle="New patients registered in your branch" loading={loadingCharts} empty={!(charts.dailyRegistrations?.length)}>
            <AnalyticsLineChart data={charts.dailyRegistrations || []} xKey="period" lines={[{ key: 'registrations', label: 'Registrations' }]} />
          </ChartCard>
          <ChartCard title="Department-Wise Distribution" subtitle="Appointments by clinical department" loading={loadingCharts} empty={!(charts.departmentDistribution?.length)}>
            <AnalyticsBarChart data={charts.departmentDistribution || []} xKey="name" bars={[{ key: 'appointments', label: 'Appointments', color: '#0284C7' }]} />
          </ChartCard>
          <ChartCard title="Appointment Status" subtitle="Breakdown across workflow states" loading={loadingCharts} empty={!(charts.statusDistribution?.length)}>
            <AnalyticsDonutChart data={charts.statusDistribution || []} />
          </ChartCard>
          <ChartCard title="Branch Revenue Trends (Sim)" subtitle="Paid invoice revenue over time" loading={loadingCharts} empty={!(charts.revenueTrends?.length)}>
            <AnalyticsAreaChart data={charts.revenueTrends || []} xKey="period" areas={[{ key: 'revenue', label: 'Revenue ($)', color: '#10B981' }]} />
          </ChartCard>
          <ChartCard title="Doctor Availability Statistics" subtitle="Active doctors available vs unavailable" loading={loadingCharts} empty={!(charts.doctorAvailability?.length)}>
            <AnalyticsDonutChart data={charts.doctorAvailability || []} />
          </ChartCard>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <ChartCard title="Branch-Wise Patient Comparison" subtitle="Registered patients & visits by branch" loading={loadingCharts} empty={!(charts.branchPatientComparison?.length)}>
            <AnalyticsBarChart
              data={charts.branchPatientComparison || []}
              xKey="name"
              bars={[
                { key: 'patients', label: 'Patients', color: '#0F766E' },
                { key: 'appointments', label: 'Appointments', color: '#0284C7' },
              ]}
            />
          </ChartCard>
          <ChartCard title="Appointment Trends" subtitle="Scheduled vs completed appointments" loading={loadingCharts} empty={!(charts.appointmentTrends?.length)}>
            <AnalyticsLineChart
              data={charts.appointmentTrends || []}
              xKey="period"
              lines={[
                { key: 'appointments', label: 'Total', color: '#0284C7' },
                { key: 'completed', label: 'Completed', color: '#10B981' },
              ]}
            />
          </ChartCard>
          <ChartCard title="Overall Revenue Analytics (Sim)" subtitle="Paid invoices across selected scope" loading={loadingCharts} empty={!(charts.revenueAnalytics?.length)}>
            <AnalyticsAreaChart data={charts.revenueAnalytics || []} xKey="period" areas={[{ key: 'revenue', label: 'Revenue ($)', color: '#0F766E' }]} />
          </ChartCard>
          <ChartCard title="Appointment Status Distribution" subtitle="Status share across appointments" loading={loadingCharts} empty={!(charts.statusDistribution?.length)}>
            <AnalyticsDonutChart data={charts.statusDistribution || []} />
          </ChartCard>
          <ChartCard title="Doctor & Staff Distribution" subtitle="Active doctors and receptionists by branch" loading={loadingCharts} empty={!(charts.staffDistribution?.length)}>
            <AnalyticsBarChart
              data={charts.staffDistribution || []}
              xKey="name"
              bars={[
                { key: 'doctors', label: 'Doctors', color: '#0F766E' },
                { key: 'receptionists', label: 'Receptionists', color: '#F59E0B' },
              ]}
            />
          </ChartCard>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 font-semibold text-slate-900">Recent Appointments</div>
        <div className="divide-y divide-slate-100">
          {(data?.recentAppointments || []).map((a: any) => (
            <div key={a._id} className="px-6 py-3 flex items-center justify-between text-sm">
              <div>
                <p className="font-medium">{a.patient?.user?.name} → Dr. {a.doctor?.user?.name}</p>
                <p className="text-xs text-slate-500">{a.branch?.name} • {a.appointmentDate} {a.timeSlot}</p>
              </div>
              <StatusBadge status={a.status} />
            </div>
          ))}
        </div>
      </div>

      {Array.isArray(data?.branchComparison) && data.branchComparison.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <div className="px-6 py-4 border-b border-slate-200 font-semibold text-slate-900">
            Branch-Wise Operational Comparison (All Branches)
          </div>
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600">
              <tr>
                <th className="px-5 py-3">Code</th>
                <th className="px-5 py-3">Branch</th>
                <th className="px-5 py-3">Patients</th>
                <th className="px-5 py-3">Active Doctors</th>
                <th className="px-5 py-3">Appointments</th>
                <th className="px-5 py-3">Revenue (Sim)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.branchComparison.map((b: any) => (
                <tr key={b.branchId}>
                  <td className="px-5 py-3 font-bold text-[#0F766E]">{b.code}</td>
                  <td className="px-5 py-3 font-medium">{b.name}</td>
                  <td className="px-5 py-3">{b.patients}</td>
                  <td className="px-5 py-3">{b.activeDoctors}</td>
                  <td className="px-5 py-3">{b.appointments}</td>
                  <td className="px-5 py-3 font-semibold">${b.revenue}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function AdminBranchesPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const selectedBranchId = useSelector((s: RootState) => s.auth.selectedBranchId);
  const [editTarget, setEditTarget] = useState<any>(null);
  const [detailsTarget, setDetailsTarget] = useState<any>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);

  const { data: branches = [], isLoading } = useQuery({
    queryKey: ['admin-branches'],
    queryFn: async () => (await api.get('/branches', { params: { includeInactive: 'true' } })).data.data || [],
  });
  const visibleBranches = selectedBranchId ? branches.filter((b: any) => b._id === selectedBranchId) : branches;

  const openDetails = async (id: string) => {
    setLoadingDetails(true);
    try {
      const res = await api.get(`/branches/${id}/details`);
      setDetailsTarget(res.data.data);
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to load branch details', type: 'error' }));
    } finally {
      setLoadingDetails(false);
    }
  };

  const saveEdit = async () => {
    try {
      await api.put(`/branches/${editTarget._id}`, {
        name: editTarget.name,
        address: editTarget.address,
        city: editTarget.city,
        state: editTarget.state || '',
        pinCode: editTarget.pinCode || '',
        phone: editTarget.phone,
        email: editTarget.email || '',
        operatingHours: editTarget.operatingHours || '',
      });
      dispatch(addToast({ message: 'Branch updated', type: 'success' }));
      setEditTarget(null);
      qc.invalidateQueries({ queryKey: ['admin-branches'] });
      qc.invalidateQueries({ queryKey: ['branches'] });
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Update failed', type: 'error' }));
    }
  };

  const toggleStatus = async (id: string) => {
    try {
      await api.patch(`/branches/${id}/toggle-status`);
      dispatch(addToast({ message: 'Branch status updated', type: 'success' }));
      qc.invalidateQueries({ queryKey: ['admin-branches'] });
      qc.invalidateQueries({ queryKey: ['branches'] });
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to toggle status', type: 'error' }));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Hospital Branch Management</h1>
          <p className="text-sm text-slate-500 mt-0.5">Manage hospital campuses, operating hours, and branch administrators.</p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/admin/branches/new')}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-semibold rounded-lg shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>Create New Branch</span>
        </button>
      </div>

      {isLoading ? <SkeletonLoader /> : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600">
              <tr><th className="px-5 py-3">Code</th><th className="px-5 py-3">Name</th><th className="px-5 py-3">Location</th><th className="px-5 py-3">Status</th><th className="px-5 py-3 text-right">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleBranches.map((b: any) => (
                <tr key={b._id}>
                  <td className="px-5 py-3 font-bold text-[#0F766E]">{b.code}</td>
                  <td className="px-5 py-3 font-medium">{b.name}</td>
                  <td className="px-5 py-3">{b.address}, {b.city}{b.state ? `, ${b.state}` : ''}</td>
                  <td className="px-5 py-3"><StatusBadge status={b.isActive ? 'Active' : 'Inactive'} /></td>
                  <td className="px-5 py-3 text-right space-x-2 whitespace-nowrap">
                    <button
                      type="button"
                      disabled={loadingDetails}
                      onClick={() => openDetails(b._id)}
                      className="px-2.5 py-1 text-xs font-semibold border border-slate-300 text-slate-700 rounded hover:bg-slate-50"
                    >
                      View Details
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditTarget({ ...b })}
                      className="px-2.5 py-1 text-xs font-semibold border border-sky-200 text-[#0284C7] rounded hover:bg-sky-50"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleStatus(b._id)}
                      className={`px-2.5 py-1 text-xs font-semibold border rounded ${
                        b.isActive
                          ? 'border-red-200 text-red-700 hover:bg-red-50'
                          : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                      }`}
                    >
                      {b.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(detailsTarget)}
        title={`Branch Details — ${detailsTarget?.branch?.code || ''}`}
        message="Hospital location & assigned administrator"
        confirmLabel="Close"
        onConfirm={() => setDetailsTarget(null)}
        onCancel={() => setDetailsTarget(null)}
      >
        {detailsTarget && (
          <div className="space-y-3 text-xs text-slate-700">
            <div className="bg-slate-50 p-3.5 rounded-lg border border-slate-200 space-y-1.5">
              <div className="flex justify-between gap-3"><span className="text-slate-500">Branch Name:</span><strong>{detailsTarget.branch?.name}</strong></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Email:</span><strong>{detailsTarget.branch?.email || 'N/A'}</strong></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Phone:</span><strong>{detailsTarget.branch?.phone}</strong></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Address:</span><strong className="text-right">{detailsTarget.branch?.address}, {detailsTarget.branch?.city}{detailsTarget.branch?.state ? `, ${detailsTarget.branch.state}` : ''} {detailsTarget.branch?.pinCode || ''}</strong></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Working Hours:</span><strong>{detailsTarget.branch?.operatingHours}</strong></div>
              <div className="flex justify-between items-center gap-3"><span className="text-slate-500">Status:</span><StatusBadge status={detailsTarget.branch?.isActive ? 'Active' : 'Inactive'} /></div>
            </div>
            <div className="bg-teal-50/60 p-3.5 rounded-lg border border-teal-200 space-y-1.5">
              <p className="font-semibold text-[#0F766E]">Assigned Hospital Administrator(s)</p>
              {(detailsTarget.admins || []).length === 0 ? (
                <p className="text-slate-500">No hospital administrator assigned yet.</p>
              ) : (
                detailsTarget.admins.map((a: any) => (
                  <div key={a._id} className="border-t border-teal-100 pt-1.5 first:border-t-0 first:pt-0">
                    <p className="font-semibold text-slate-900">{a.name} {a.username ? `(@${a.username})` : ''}</p>
                    <p className="text-slate-600">{a.email} {a.phone ? `• ${a.phone}` : ''}</p>
                  </div>
                ))
              )}
            </div>
            <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
              <p className="font-semibold text-slate-800 mb-1">Assigned Departments ({detailsTarget.departments?.length || 0})</p>
              <p className="text-slate-600">{(detailsTarget.departments || []).map((d: any) => d.name).join(', ') || 'None'}</p>
            </div>
          </div>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(editTarget)}
        title="Edit Hospital Branch"
        message={`Update details for ${editTarget?.code || ''}`}
        confirmLabel="Save Changes"
        onConfirm={saveEdit}
        onCancel={() => setEditTarget(null)}
      >
        {editTarget && (
          <div className="space-y-2.5">
            <input value={editTarget.name} onChange={(e) => setEditTarget({ ...editTarget, name: e.target.value })} placeholder="Name" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <input value={editTarget.email || ''} onChange={(e) => setEditTarget({ ...editTarget, email: e.target.value })} placeholder="Email" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <input value={editTarget.address} onChange={(e) => setEditTarget({ ...editTarget, address: e.target.value })} placeholder="Address" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <div className="grid grid-cols-3 gap-2">
              <input value={editTarget.city} onChange={(e) => setEditTarget({ ...editTarget, city: e.target.value })} placeholder="City" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              <input value={editTarget.state || ''} onChange={(e) => setEditTarget({ ...editTarget, state: e.target.value })} placeholder="State" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              <input value={editTarget.pinCode || ''} onChange={(e) => setEditTarget({ ...editTarget, pinCode: e.target.value })} placeholder="PIN Code" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <input value={editTarget.phone} onChange={(e) => setEditTarget({ ...editTarget, phone: e.target.value })} placeholder="Phone" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <input value={editTarget.operatingHours || ''} onChange={(e) => setEditTarget({ ...editTarget, operatingHours: e.target.value })} placeholder="Working Hours" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}

export function CreateBranchAdminPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    name: '',
    code: '',
    email: '',
    phone: '',
    address: '',
    city: '',
    state: '',
    pinCode: '',
    isActive: true,
    operatingHours: 'Mon-Sat 08:00-20:00, Sun 09:00-14:00',
    departmentIds: [] as string[],
    adminName: '',
    adminEmail: '',
    adminPhone: '',
    adminUsername: '',
    adminPassword: '',
    adminConfirmPassword: '',
  });

  const { data: departments = [] } = useQuery({
    queryKey: ['departments'],
    queryFn: async () => (await api.get('/departments')).data.data || [],
  });

  const toggleDept = (id: string) => {
    setForm((prev) => ({
      ...prev,
      departmentIds: prev.departmentIds.includes(id)
        ? prev.departmentIds.filter((d) => d !== id)
        : [...prev.departmentIds, id],
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.adminPassword !== form.adminConfirmPassword) {
      return dispatch(addToast({ message: 'Password and Confirm Password must match.', type: 'error' }));
    }
    setSubmitting(true);
    try {
      await api.post('/branches/with-admin', form);
      dispatch(addToast({ message: `Created branch '${form.name}' and Hospital Admin '${form.adminName}'`, type: 'success' }));
      qc.invalidateQueries({ queryKey: ['admin-branches'] });
      qc.invalidateQueries({ queryKey: ['branches'] });
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      qc.invalidateQueries({ queryKey: ['departments'] });
      navigate('/admin/branches');
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to create branch and administrator', type: 'error' }));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Create New Branch</h1>
          <p className="text-sm text-slate-500 mt-0.5">Register a new hospital location and assign its administrator.</p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/admin/branches')}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-semibold border border-slate-300 text-slate-700 rounded-lg bg-white hover:bg-slate-50"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Branches</span>
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Building2 className="w-5 h-5 text-[#0F766E]" />
            <h2 className="font-semibold text-slate-900">Branch Information</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Branch Name *</label>
              <input required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. MedCare South Campus" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Unique Branch Code *</label>
              <input required minLength={2} maxLength={12} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="e.g. STH" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg uppercase" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Branch Email *</label>
              <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="south@medcarehospital.org" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Contact Number *</label>
              <input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+1-555-0190" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-600 mb-1">Complete Address *</label>
              <input required minLength={3} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="450 Healthcare Blvd" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:col-span-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">City *</label>
                <input required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="Metro City" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">State *</label>
                <input required value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} placeholder="State / Province" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">PIN Code *</label>
                <input required value={form.pinCode} onChange={(e) => setForm({ ...form, pinCode: e.target.value })} placeholder="100001" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#0F766E]" />
              <h2 className="font-semibold text-slate-900">Hospital Administrator</h2>
            </div>
            <span className="px-2.5 py-1 text-[11px] font-semibold rounded-full bg-teal-50 text-[#0F766E] border border-teal-200">
              Role: HOSPITAL_ADMIN
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Admin Full Name *</label>
              <input required minLength={2} value={form.adminName} onChange={(e) => setForm({ ...form, adminName: e.target.value })} placeholder="Dr. Anita Verma" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Admin Email *</label>
              <input required type="email" value={form.adminEmail} onChange={(e) => setForm({ ...form, adminEmail: e.target.value })} placeholder="admin.south@medcarehospital.org" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Mobile Number *</label>
              <input required value={form.adminPhone} onChange={(e) => setForm({ ...form, adminPhone: e.target.value })} placeholder="+1-555-0191" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Username *</label>
              <input required minLength={3} value={form.adminUsername} onChange={(e) => setForm({ ...form, adminUsername: e.target.value })} placeholder="admin.south" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Password *</label>
              <input required type="password" minLength={6} value={form.adminPassword} onChange={(e) => setForm({ ...form, adminPassword: e.target.value })} placeholder="Min 6 characters" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Confirm Password *</label>
              <input required type="password" minLength={6} value={form.adminConfirmPassword} onChange={(e) => setForm({ ...form, adminConfirmPassword: e.target.value })} placeholder="Re-enter password" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
          <h2 className="font-semibold text-slate-900 border-b border-slate-100 pb-3">Branch Settings</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Branch Status</label>
              <select
                value={form.isActive ? 'active' : 'inactive'}
                onChange={(e) => setForm({ ...form, isActive: e.target.value === 'active' })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Working Hours</label>
              <input value={form.operatingHours} onChange={(e) => setForm({ ...form, operatingHours: e.target.value })} placeholder="Mon-Sat 08:00-20:00" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-2">Department Assignment</label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {departments.map((d: any) => (
                <label key={d._id} className="flex items-center gap-2 text-xs text-slate-700 p-2 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.departmentIds.includes(d._id)}
                    onChange={() => toggleDept(d._id)}
                  />
                  <span className="truncate">{d.name}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => navigate('/admin/branches')}
            className="px-4 py-2.5 text-sm font-semibold border border-slate-300 text-slate-700 rounded-lg bg-white hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2.5 bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white text-sm font-semibold rounded-lg"
          >
            {submitting ? 'Creating Branch & Admin...' : 'Create Branch & Admin'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function AdminDepartmentsPage() {
  const dispatch = useDispatch();
  const qc = useQueryClient();
  const branchId = useSelector((s: RootState) => s.auth.selectedBranchId);
  const [form, setForm] = useState({ name: '', code: '', description: '', consultationFeeRange: '$50 - $150' });
  const [editTarget, setEditTarget] = useState<any>(null);
  const { data: depts = [], isLoading } = useQuery({
    queryKey: ['admin-depts', branchId],
    queryFn: async () => (await api.get('/departments', { params: { includeInactive: 'true', ...(branchId && { branch: branchId }) } })).data.data || [],
  });

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/departments', { ...form, ...(branchId && { branches: [branchId] }) });
      dispatch(addToast({ message: 'Department created', type: 'success' }));
      setForm({ name: '', code: '', description: '', consultationFeeRange: '$50 - $150' });
      qc.invalidateQueries({ queryKey: ['admin-depts'] });
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to create department', type: 'error' }));
    }
  };

  const saveEdit = async () => {
    try {
      await api.put(`/departments/${editTarget._id}`, {
        name: editTarget.name,
        description: editTarget.description,
        consultationFeeRange: editTarget.consultationFeeRange,
        location: editTarget.location,
      });
      dispatch(addToast({ message: 'Department updated', type: 'success' }));
      setEditTarget(null);
      qc.invalidateQueries({ queryKey: ['admin-depts'] });
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Update failed', type: 'error' }));
    }
  };

  const toggleStatus = async (id: string) => {
    try {
      await api.patch(`/departments/${id}/toggle-status`);
      dispatch(addToast({ message: 'Department status updated', type: 'success' }));
      qc.invalidateQueries({ queryKey: ['admin-depts'] });
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Toggle failed', type: 'error' }));
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Department Management</h1>
      <form onSubmit={create} className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-5 gap-3">
        <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Name" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="Code" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <input required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Description" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <input value={form.consultationFeeRange} onChange={(e) => setForm({ ...form, consultationFeeRange: e.target.value })} placeholder="Fee Range" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <button type="submit" className="px-4 py-2 bg-[#0F766E] text-white text-sm font-semibold rounded-lg">Add Department</button>
      </form>
      {isLoading ? <SkeletonLoader /> : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600">
              <tr><th className="px-5 py-3">Code</th><th className="px-5 py-3">Name</th><th className="px-5 py-3">Fee Range</th><th className="px-5 py-3">Status</th><th className="px-5 py-3 text-right">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {depts.map((d: any) => (
                <tr key={d._id}>
                  <td className="px-5 py-3 font-bold text-[#0F766E]">{d.code}</td>
                  <td className="px-5 py-3 font-medium">{d.name}</td>
                  <td className="px-5 py-3">{d.consultationFeeRange}</td>
                  <td className="px-5 py-3"><StatusBadge status={d.isActive ? 'Active' : 'Inactive'} /></td>
                  <td className="px-5 py-3 text-right space-x-3">
                    <button onClick={() => setEditTarget({ ...d })} className="text-xs font-semibold text-[#0284C7] hover:underline">Edit</button>
                    <button onClick={() => toggleStatus(d._id)} className="text-xs font-semibold text-slate-600 hover:underline">
                      {d.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(editTarget)}
        title="Edit Department"
        message={`Update ${editTarget?.code || ''}`}
        confirmLabel="Save Changes"
        onConfirm={saveEdit}
        onCancel={() => setEditTarget(null)}
      >
        {editTarget && (
          <div className="space-y-2.5">
            <input value={editTarget.name} onChange={(e) => setEditTarget({ ...editTarget, name: e.target.value })} placeholder="Name" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <input value={editTarget.description} onChange={(e) => setEditTarget({ ...editTarget, description: e.target.value })} placeholder="Description" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <input value={editTarget.consultationFeeRange} onChange={(e) => setEditTarget({ ...editTarget, consultationFeeRange: e.target.value })} placeholder="Fee Range" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}

export function AdminDoctorsPage() {
  const dispatch = useDispatch();
  const qc = useQueryClient();
  const branchId = useSelector((s: RootState) => s.auth.selectedBranchId);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState({ name: '', email: '', department: '', branch: '', specialization: '', qualification: 'MD', consultationFee: 100, roomNumber: 'Room 201' });
  const [editTarget, setEditTarget] = useState<any>(null);

  const { data: branches = [] } = useQuery({ queryKey: ['branches'], queryFn: async () => (await api.get('/branches')).data.data || [] });
  const { data: departments = [] } = useQuery({ queryKey: ['departments'], queryFn: async () => (await api.get('/departments')).data.data || [] });
  const { data: doctors = [], isLoading } = useQuery({
    queryKey: ['admin-doctors', branchId, search],
    queryFn: async () => (await api.get('/doctors', { params: { includeInactive: 'true', search, ...(branchId && { branch: branchId }) } })).data.data || [],
  });

  const createDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/doctors', { ...form, branch: form.branch || branchId || branches[0]?._id });
      dispatch(addToast({ message: 'Doctor created', type: 'success' }));
      setForm({ name: '', email: '', department: '', branch: '', specialization: '', qualification: 'MD', consultationFee: 100, roomNumber: 'Room 201' });
      qc.invalidateQueries({ queryKey: ['admin-doctors'] });
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to create doctor', type: 'error' }));
    }
  };

  const saveEdit = async () => {
    try {
      await api.put(`/doctors/${editTarget._id}`, {
        specialization: editTarget.specialization,
        qualification: editTarget.qualification,
        consultationFee: Number(editTarget.consultationFee),
        roomNumber: editTarget.roomNumber,
      });
      dispatch(addToast({ message: 'Doctor updated', type: 'success' }));
      setEditTarget(null);
      qc.invalidateQueries({ queryKey: ['admin-doctors'] });
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Update failed', type: 'error' }));
    }
  };

  const toggleStatus = async (id: string) => {
    try {
      await api.patch(`/doctors/${id}/toggle-status`);
      dispatch(addToast({ message: 'Doctor status updated', type: 'success' }));
      qc.invalidateQueries({ queryKey: ['admin-doctors'] });
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to update status', type: 'error' }));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Doctor Directory & Management</h1>
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search doctors..." className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white" />
      </div>

      <form onSubmit={createDoctor} className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-4 gap-3">
        <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Doctor Name" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="Email" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <select required value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
          <option value="">-- Department --</option>
          {departments.map((d: any) => <option key={d._id} value={d._id}>{d.name}</option>)}
        </select>
        <select value={form.branch} onChange={(e) => setForm({ ...form, branch: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
          <option value="">-- Default / Branch --</option>
          {branches.map((b: any) => <option key={b._id} value={b._id}>{b.name}</option>)}
        </select>
        <input required value={form.specialization} onChange={(e) => setForm({ ...form, specialization: e.target.value })} placeholder="Specialization" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <input required value={form.qualification} onChange={(e) => setForm({ ...form, qualification: e.target.value })} placeholder="Qualification" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <input type="number" min={0} value={form.consultationFee} onChange={(e) => setForm({ ...form, consultationFee: Number(e.target.value) })} placeholder="Fee ($)" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <button type="submit" className="px-4 py-2 bg-[#0F766E] text-white text-sm font-semibold rounded-lg">Add Doctor</button>
      </form>

      {isLoading ? <SkeletonLoader /> : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600">
              <tr><th className="px-5 py-3">Code</th><th className="px-5 py-3">Doctor</th><th className="px-5 py-3">Department</th><th className="px-5 py-3">Branch</th><th className="px-5 py-3">Fee</th><th className="px-5 py-3">Status</th><th className="px-5 py-3 text-right">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {doctors.map((d: any) => (
                <tr key={d._id}>
                  <td className="px-5 py-3 font-medium">{d.doctorCode}</td>
                  <td className="px-5 py-3">Dr. {d.user?.name}</td>
                  <td className="px-5 py-3">{d.department?.name}</td>
                  <td className="px-5 py-3">{d.branch?.name}</td>
                  <td className="px-5 py-3">${d.consultationFee}</td>
                  <td className="px-5 py-3"><StatusBadge status={d.isActive ? 'Active' : 'Inactive'} /></td>
                  <td className="px-5 py-3 text-right space-x-3">
                    <button onClick={() => setEditTarget({ ...d })} className="text-xs font-semibold text-[#0284C7] hover:underline">Edit</button>
                    <button onClick={() => toggleStatus(d._id)} className="text-xs font-semibold text-slate-600 hover:underline">
                      {d.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(editTarget)}
        title="Edit Doctor"
        message={`Update Dr. ${editTarget?.user?.name || ''}`}
        confirmLabel="Save Changes"
        onConfirm={saveEdit}
        onCancel={() => setEditTarget(null)}
      >
        {editTarget && (
          <div className="space-y-2.5">
            <input value={editTarget.specialization} onChange={(e) => setEditTarget({ ...editTarget, specialization: e.target.value })} placeholder="Specialization" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <input value={editTarget.qualification} onChange={(e) => setEditTarget({ ...editTarget, qualification: e.target.value })} placeholder="Qualification" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <input type="number" value={editTarget.consultationFee} onChange={(e) => setEditTarget({ ...editTarget, consultationFee: Number(e.target.value) })} placeholder="Fee" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <input value={editTarget.roomNumber} onChange={(e) => setEditTarget({ ...editTarget, roomNumber: e.target.value })} placeholder="Room" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}

export function AdminReceptionistsPage() {
  const dispatch = useDispatch();
  const qc = useQueryClient();
  const branchId = useSelector((s: RootState) => s.auth.selectedBranchId);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState({ name: '', email: '', phone: '', branch: '', deskNumber: 'Front Desk 1', shift: 'Morning' });
  const [editTarget, setEditTarget] = useState<any>(null);

  const { data: branches = [] } = useQuery({ queryKey: ['branches'], queryFn: async () => (await api.get('/branches')).data.data || [] });
  const { data: receptionists = [], isLoading } = useQuery({
    queryKey: ['admin-receptionists', branchId, search],
    queryFn: async () => (await api.get('/receptionists', { params: { includeInactive: 'true', search, ...(branchId && { branch: branchId }) } })).data.data || [],
  });

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/receptionists', { ...form, branch: form.branch || branchId || branches[0]?._id });
      dispatch(addToast({ message: 'Receptionist created', type: 'success' }));
      setForm({ name: '', email: '', phone: '', branch: '', deskNumber: 'Front Desk 1', shift: 'Morning' });
      qc.invalidateQueries({ queryKey: ['admin-receptionists'] });
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to create receptionist', type: 'error' }));
    }
  };

  const saveEdit = async () => {
    try {
      await api.put(`/receptionists/${editTarget._id}`, {
        deskNumber: editTarget.deskNumber,
        shift: editTarget.shift,
      });
      dispatch(addToast({ message: 'Receptionist updated', type: 'success' }));
      setEditTarget(null);
      qc.invalidateQueries({ queryKey: ['admin-receptionists'] });
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Update failed', type: 'error' }));
    }
  };

  const toggleStatus = async (id: string) => {
    try {
      await api.patch(`/receptionists/${id}/toggle-status`);
      dispatch(addToast({ message: 'Receptionist status updated', type: 'success' }));
      qc.invalidateQueries({ queryKey: ['admin-receptionists'] });
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to update status', type: 'error' }));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Receptionist Management</h1>
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search receptionists..." className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white" />
      </div>

      <form onSubmit={create} className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-6 gap-3">
        <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Name" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="Email" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <select value={form.branch} onChange={(e) => setForm({ ...form, branch: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
          <option value="">-- Default / Branch --</option>
          {branches.map((b: any) => <option key={b._id} value={b._id}>{b.name}</option>)}
        </select>
        <input value={form.deskNumber} onChange={(e) => setForm({ ...form, deskNumber: e.target.value })} placeholder="Desk" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <select value={form.shift} onChange={(e) => setForm({ ...form, shift: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
          {['Morning', 'Evening', 'Night'].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <button type="submit" className="px-4 py-2 bg-[#0F766E] text-white text-sm font-semibold rounded-lg">Add Staff</button>
      </form>

      {isLoading ? <SkeletonLoader /> : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600">
              <tr><th className="px-5 py-3">Code</th><th className="px-5 py-3">Name</th><th className="px-5 py-3">Branch</th><th className="px-5 py-3">Desk / Shift</th><th className="px-5 py-3">Status</th><th className="px-5 py-3 text-right">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {receptionists.map((r: any) => (
                <tr key={r._id}>
                  <td className="px-5 py-3 font-medium">{r.employeeCode}</td>
                  <td className="px-5 py-3">{r.user?.name}</td>
                  <td className="px-5 py-3">{r.branch?.name}</td>
                  <td className="px-5 py-3">{r.deskNumber} • {r.shift}</td>
                  <td className="px-5 py-3"><StatusBadge status={r.isActive ? 'Active' : 'Inactive'} /></td>
                  <td className="px-5 py-3 text-right space-x-3">
                    <button onClick={() => setEditTarget({ ...r })} className="text-xs font-semibold text-[#0284C7] hover:underline">Edit</button>
                    <button onClick={() => toggleStatus(r._id)} className="text-xs font-semibold text-slate-600 hover:underline">
                      {r.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(editTarget)}
        title="Edit Receptionist"
        message={`Update ${editTarget?.user?.name || ''}`}
        confirmLabel="Save Changes"
        onConfirm={saveEdit}
        onCancel={() => setEditTarget(null)}
      >
        {editTarget && (
          <div className="space-y-2.5">
            <input value={editTarget.deskNumber} onChange={(e) => setEditTarget({ ...editTarget, deskNumber: e.target.value })} placeholder="Desk" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <select value={editTarget.shift} onChange={(e) => setEditTarget({ ...editTarget, shift: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              {['Morning', 'Evening', 'Night'].map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}

export function AdminPatientsPage() {
  const dispatch = useDispatch();
  const qc = useQueryClient();
  const branchId = useSelector((s: RootState) => s.auth.selectedBranchId);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [viewPatient, setViewPatient] = useState<any>(null);
  const [loadingPatient, setLoadingPatient] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-patients', search, page, branchId],
    queryFn: async () => (await api.get('/patients', { params: { search, page, limit: 15, ...(branchId && { branch: branchId }) } })).data,
  });

  const openPatientDetails = async (id: string) => {
    setLoadingPatient(true);
    try {
      const res = await api.get(`/patients/${id}`);
      setViewPatient(res.data.data);
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to load patient details', type: 'error' }));
    } finally {
      setLoadingPatient(false);
    }
  };

  const toggleStatus = async (id: string) => {
    try {
      await api.patch(`/patients/${id}/toggle-status`);
      dispatch(addToast({ message: 'Patient account status updated', type: 'success' }));
      qc.invalidateQueries({ queryKey: ['admin-patients'] });
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to update status', type: 'error' }));
    }
  };

  const pag = data?.pagination || { page: 1, totalPages: 1 };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center gap-4">
        <h1 className="text-2xl font-bold text-slate-900">Patient Directory</h1>
        <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search patient..." className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white" />
      </div>
      {isLoading ? <SkeletonLoader /> : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600">
              <tr><th className="px-5 py-3">Code</th><th className="px-5 py-3">Name</th><th className="px-5 py-3">Email</th><th className="px-5 py-3">Blood Group</th><th className="px-5 py-3">Status</th><th className="px-5 py-3 text-right">Action</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.data || []).map((p: any) => (
                <tr key={p._id}>
                  <td className="px-5 py-3 font-medium">{p.patientCode}</td>
                  <td className="px-5 py-3">{p.user?.name}</td>
                  <td className="px-5 py-3">{p.user?.email}</td>
                  <td className="px-5 py-3">{p.bloodGroup}</td>
                  <td className="px-5 py-3"><StatusBadge status={p.user?.isActive ? 'Active' : 'Inactive'} /></td>
                  <td className="px-5 py-3 text-right space-x-2 whitespace-nowrap">
                    <button
                      onClick={() => openPatientDetails(p._id)}
                      disabled={loadingPatient}
                      className="px-2.5 py-1 text-xs font-semibold border border-slate-300 text-slate-700 rounded hover:bg-slate-50"
                    >
                      View Details
                    </button>
                    <button
                      onClick={() => toggleStatus(p._id)}
                      className={`px-2.5 py-1 text-xs font-semibold border rounded ${
                        p.user?.isActive
                          ? 'border-red-200 text-red-700 hover:bg-red-50'
                          : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                      }`}
                    >
                      {p.user?.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <span>Page {pag.page} of {pag.totalPages || 1}</span>
            <div className="space-x-2">
              <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-2.5 py-1 border rounded disabled:opacity-40">Prev</button>
              <button disabled={page >= pag.totalPages} onClick={() => setPage((p) => p + 1)} className="px-2.5 py-1 border rounded disabled:opacity-40">Next</button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(viewPatient)}
        title={`Patient — ${viewPatient?.patientCode || ''}`}
        message="Read-only patient profile & recent appointments"
        confirmLabel="Close"
        onConfirm={() => setViewPatient(null)}
        onCancel={() => setViewPatient(null)}
      >
        {viewPatient && (
          <div className="space-y-2 text-xs text-slate-700 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
            <div className="flex justify-between gap-3"><span className="text-slate-500">Name:</span><strong>{viewPatient.user?.name}</strong></div>
            <div className="flex justify-between gap-3"><span className="text-slate-500">Email:</span><strong>{viewPatient.user?.email}</strong></div>
            <div className="flex justify-between gap-3"><span className="text-slate-500">Phone:</span><strong>{viewPatient.user?.phone || 'N/A'}</strong></div>
            <div className="flex justify-between gap-3"><span className="text-slate-500">Blood Group:</span><strong>{viewPatient.bloodGroup || 'N/A'}</strong></div>
            <div className="flex justify-between gap-3"><span className="text-slate-500">Gender:</span><strong>{viewPatient.gender || 'N/A'}</strong></div>
            <div className="flex justify-between items-center gap-3"><span className="text-slate-500">Status:</span><StatusBadge status={viewPatient.user?.isActive ? 'Active' : 'Inactive'} /></div>
            <div className="pt-1 border-t border-slate-200">
              <span className="text-slate-500 block mb-1">Recent Appointments ({viewPatient.appointments?.length || 0}):</span>
              {(viewPatient.appointments || []).slice(0, 3).map((a: any) => (
                <div key={a._id} className="flex justify-between text-[11px] py-0.5">
                  <span>{a.appointmentRefId} • {a.appointmentDate}</span>
                  <span className="font-medium">{a.status}</span>
                </div>
              ))}
              {(!viewPatient.appointments || viewPatient.appointments.length === 0) && (
                <span className="text-slate-400">No appointments recorded.</span>
              )}
            </div>
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}

export function AdminUsersPage() {
  const dispatch = useDispatch();
  const qc = useQueryClient();
  const branchId = useSelector((s: RootState) => s.auth.selectedBranchId);
  const currentUser = useSelector((s: RootState) => s.auth.user);
  const isSuperAdmin = currentUser?.role === 'super_admin';

  const initialForm = {
    name: '',
    email: '',
    password: '',
    phone: '',
    role: 'hospital_admin',
    assignedBranch: '',
    department: '',
    specialization: '',
    qualification: '',
    experienceYears: '5',
    consultationFee: '90',
    roomNumber: 'Room 201',
    deskNumber: 'Front Desk 1',
    shift: 'Morning',
    gender: 'Prefer not to say',
    bloodGroup: 'Unknown',
    address: '',
    allergies: 'None reported',
  };

  const [form, setForm] = useState(initialForm);
  const [submitting, setSubmitting] = useState(false);
  const [editUser, setEditUser] = useState<any>(null);
  const [editForm, setEditForm] = useState({ name: '', phone: '', assignedBranch: '' });
  const [savingEdit, setSavingEdit] = useState(false);
  const [completeUser, setCompleteUser] = useState<any>(null);
  const [completeForm, setCompleteForm] = useState({
    assignedBranch: '',
    department: '',
    specialization: '',
    qualification: '',
    experienceYears: '5',
    consultationFee: '90',
    roomNumber: 'Room 201',
  });
  const [completingProfile, setCompletingProfile] = useState(false);

  const { data: branches = [] } = useQuery({ queryKey: ['branches'], queryFn: async () => (await api.get('/branches')).data.data || [] });
  const { data: departments = [] } = useQuery({ queryKey: ['departments'], queryFn: async () => (await api.get('/departments')).data.data || [] });
  const { data: users = [], isLoading } = useQuery({
    queryKey: ['admin-users', branchId],
    queryFn: async () => (await api.get('/users', { params: branchId ? { branch: branchId } : {} })).data.data || [],
  });

  const effectiveBranchId = form.assignedBranch || branchId || currentUser?.assignedBranch || '';
  const availableDepts = departments.filter((d: any) => {
    if (!effectiveBranchId || !Array.isArray(d.branches) || d.branches.length === 0) return true;
    return d.branches.some((b: any) => (b?._id || b) === effectiveBranchId);
  });

  const invalidateConnectedCaches = () => {
    qc.invalidateQueries({ queryKey: ['admin-users'] });
    qc.invalidateQueries({ queryKey: ['admin-doctors'] });
    qc.invalidateQueries({ queryKey: ['admin-receptionists'] });
    qc.invalidateQueries({ queryKey: ['admin-patients'] });
    qc.invalidateQueries({ queryKey: ['doctors'] });
    qc.invalidateQueries({ queryKey: ['book-doctors'] });
    qc.invalidateQueries({ queryKey: ['public-doctors'] });
    qc.invalidateQueries({ queryKey: ['rec-patients'] });
    qc.invalidateQueries({ queryKey: ['rec-doctors'] });
    qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
  };

  const createUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetBranch = form.role === 'super_admin' ? null : (effectiveBranchId || null);
    if (['hospital_admin', 'doctor', 'receptionist'].includes(form.role) && !targetBranch) {
      return dispatch(addToast({ message: 'Please select a hospital branch for this role.', type: 'error' }));
    }
    if (form.role === 'doctor' && (!form.department || !form.specialization.trim() || !form.qualification.trim())) {
      return dispatch(addToast({ message: 'Department, specialization, and qualification are required for doctors.', type: 'error' }));
    }

    setSubmitting(true);
    try {
      const payload: any = {
        name: form.name,
        email: form.email,
        password: form.password,
        phone: form.phone,
        role: form.role,
        assignedBranch: targetBranch,
      };
      if (form.role === 'doctor') {
        payload.department = form.department;
        payload.specialization = form.specialization;
        payload.qualification = form.qualification;
        payload.experienceYears = Number(form.experienceYears || 0);
        payload.consultationFee = Number(form.consultationFee || 0);
        payload.roomNumber = form.roomNumber;
      } else if (form.role === 'receptionist') {
        payload.deskNumber = form.deskNumber;
        payload.shift = form.shift;
      } else if (form.role === 'patient') {
        payload.gender = form.gender;
        payload.bloodGroup = form.bloodGroup;
        payload.address = form.address;
        payload.allergies = form.allergies;
      }

      await api.post('/users', payload);
      dispatch(addToast({ message: `Created ${form.role.replace('_', ' ')} account and linked hospital profile`, type: 'success' }));
      setForm(initialForm);
      invalidateConnectedCaches();
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to create user', type: 'error' }));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!editUser) return;
    setSavingEdit(true);
    try {
      await api.put(`/users/${editUser._id}`, {
        name: editForm.name,
        phone: editForm.phone,
        ...(isSuperAdmin && editUser.role !== 'super_admin' && { assignedBranch: editForm.assignedBranch || null }),
      });
      dispatch(addToast({ message: 'User & linked profile updated', type: 'success' }));
      setEditUser(null);
      invalidateConnectedCaches();
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to update user', type: 'error' }));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleCompleteProfile = async () => {
    if (!completeUser) return;
    if (!completeForm.assignedBranch || !completeForm.department || !completeForm.specialization.trim() || !completeForm.qualification.trim()) {
      return dispatch(addToast({ message: 'Branch, department, specialization, and qualification are required.', type: 'error' }));
    }
    setCompletingProfile(true);
    try {
      await api.post(`/users/${completeUser._id}/complete-profile`, {
        assignedBranch: completeForm.assignedBranch,
        department: completeForm.department,
        specialization: completeForm.specialization,
        qualification: completeForm.qualification,
        experienceYears: Number(completeForm.experienceYears || 5),
        consultationFee: Number(completeForm.consultationFee || 90),
        roomNumber: completeForm.roomNumber || 'Room 201',
      });
      dispatch(addToast({ message: `Doctor profile completed for ${completeUser.name}`, type: 'success' }));
      setCompleteUser(null);
      invalidateConnectedCaches();
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to complete profile', type: 'error' }));
    } finally {
      setCompletingProfile(false);
    }
  };

  const toggleStatus = async (id: string) => {
    try {
      await api.patch(`/users/${id}/toggle-status`);
      dispatch(addToast({ message: 'User status updated', type: 'success' }));
      invalidateConnectedCaches();
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to update status', type: 'error' }));
    }
  };

  const roleOptions = isSuperAdmin
    ? ['hospital_admin', 'doctor', 'receptionist', 'patient', 'super_admin']
    : ['hospital_admin', 'doctor', 'receptionist', 'patient'];

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Users & Role Management</h1>
      <form onSubmit={createUser} className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Full Name" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="Email" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          <input required type="password" minLength={6} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Password (min 6)" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="Phone (optional)" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
            {roleOptions.map((r) => <option key={r} value={r}>{r.replace('_', ' ')}</option>)}
          </select>
          {form.role !== 'super_admin' ? (
            <select
              required={['hospital_admin', 'doctor', 'receptionist'].includes(form.role)}
              value={form.assignedBranch}
              onChange={(e) => setForm({ ...form, assignedBranch: e.target.value, department: '' })}
              disabled={!isSuperAdmin}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
            >
              <option value="">{isSuperAdmin ? '-- Select Branch --' : 'Assigned Branch'}</option>
              {branches.map((b: any) => <option key={b._id} value={b._id}>{b.name}</option>)}
            </select>
          ) : (
            <div className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 text-slate-500 flex items-center">
              All Branches (Global)
            </div>
          )}
        </div>

        {form.role === 'doctor' && (
          <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <select required value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              <option value="">-- Department * --</option>
              {availableDepts.map((d: any) => <option key={d._id} value={d._id}>{d.name}</option>)}
            </select>
            <input required minLength={2} value={form.specialization} onChange={(e) => setForm({ ...form, specialization: e.target.value })} placeholder="Specialization *" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <input required minLength={2} value={form.qualification} onChange={(e) => setForm({ ...form, qualification: e.target.value })} placeholder="Qualification (e.g. MBBS, MD) *" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <input type="number" min={0} max={70} value={form.experienceYears} onChange={(e) => setForm({ ...form, experienceYears: e.target.value })} placeholder="Experience (yrs)" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <input type="number" min={0} max={10000} value={form.consultationFee} onChange={(e) => setForm({ ...form, consultationFee: e.target.value })} placeholder="Fee ($)" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <input value={form.roomNumber} onChange={(e) => setForm({ ...form, roomNumber: e.target.value })} placeholder="Room Number" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
        )}

        {form.role === 'receptionist' && (
          <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input value={form.deskNumber} onChange={(e) => setForm({ ...form, deskNumber: e.target.value })} placeholder="Desk Number (e.g. Front Desk 1)" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <select value={form.shift} onChange={(e) => setForm({ ...form, shift: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              {['Morning', 'Evening', 'Night'].map((s) => <option key={s} value={s}>{s} Shift</option>)}
            </select>
          </div>
        )}

        {form.role === 'patient' && (
          <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              {['Prefer not to say', 'Male', 'Female', 'Other'].map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
            <select value={form.bloodGroup} onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              {['Unknown', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((b) => <option key={b} value={b}>Blood Group: {b}</option>)}
            </select>
            <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Address (optional)" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <input value={form.allergies} onChange={(e) => setForm({ ...form, allergies: e.target.value })} placeholder="Allergies" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
        )}

        <div className="flex justify-end">
          <button type="submit" disabled={submitting} className="px-5 py-2 bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white text-sm font-semibold rounded-lg">
            {submitting ? 'Creating Account...' : 'Add User'}
          </button>
        </div>
      </form>

      {isLoading ? <SkeletonLoader /> : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600">
              <tr><th className="px-5 py-3">Name</th><th className="px-5 py-3">Email</th><th className="px-5 py-3">Role</th><th className="px-5 py-3">Branch</th><th className="px-5 py-3">Status</th><th className="px-5 py-3 text-right">Action</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u: any) => (
                <tr key={u._id}>
                  <td className="px-5 py-3 font-medium">{u.name}</td>
                  <td className="px-5 py-3">{u.email}</td>
                  <td className="px-5 py-3 capitalize">{u.role.replace('_', ' ')}</td>
                  <td className="px-5 py-3">{u.assignedBranch?.name || 'All / None'}</td>
                  <td className="px-5 py-3"><StatusBadge status={u.isActive ? 'Active' : 'Inactive'} /></td>
                  <td className="px-5 py-3 text-right space-x-2 whitespace-nowrap">
                    {u.role === 'doctor' && u.profileCompleted === false && (
                      <button
                        type="button"
                        onClick={() => {
                          setCompleteUser(u);
                          setCompleteForm({
                            assignedBranch: u.assignedBranch?._id || branchId || '',
                            department: '',
                            specialization: '',
                            qualification: '',
                            experienceYears: '5',
                            consultationFee: '90',
                            roomNumber: 'Room 201',
                          });
                        }}
                        className="px-2.5 py-1 text-xs font-semibold border border-amber-300 bg-amber-50 text-amber-800 rounded hover:bg-amber-100"
                      >
                        Complete Profile
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditUser(u);
                        setEditForm({ name: u.name || '', phone: u.phone || '', assignedBranch: u.assignedBranch?._id || '' });
                      }}
                      className="px-2.5 py-1 text-xs font-semibold border border-slate-300 text-slate-700 rounded hover:bg-slate-50"
                    >
                      Edit
                    </button>
                    {currentUser?.id === u._id ? (
                      <span className="px-2.5 py-1 text-xs font-medium text-slate-400 bg-slate-100 rounded border border-slate-200">
                        Current Session
                      </span>
                    ) : (
                      <button
                        onClick={() => toggleStatus(u._id)}
                        className={`px-2.5 py-1 text-xs font-semibold border rounded ${
                          u.isActive
                            ? 'border-red-200 text-red-700 hover:bg-red-50'
                            : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                        }`}
                      >
                        {u.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(editUser)}
        title={`Edit User — ${editUser?.email || ''}`}
        message="Update user details and synchronize with linked hospital profile."
        confirmLabel={savingEdit ? 'Saving...' : 'Save Changes'}
        onConfirm={handleSaveEdit}
        onCancel={() => !savingEdit && setEditUser(null)}
      >
        <div className="space-y-3">
          <input value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} placeholder="Full Name" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          <input value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} placeholder="Phone" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          {isSuperAdmin && editUser?.role !== 'super_admin' && (
            <select value={editForm.assignedBranch} onChange={(e) => setEditForm({ ...editForm, assignedBranch: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              <option value="">-- Branch --</option>
              {branches.map((b: any) => <option key={b._id} value={b._id}>{b.name}</option>)}
            </select>
          )}
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(completeUser)}
        title={`Complete Doctor Profile — ${completeUser?.name || ''}`}
        message="Assign branch, department, and clinical details so this doctor appears in Doctor Management and Appointment Booking."
        confirmLabel={completingProfile ? 'Saving...' : 'Save Doctor Profile'}
        onConfirm={handleCompleteProfile}
        onCancel={() => !completingProfile && setCompleteUser(null)}
      >
        <div className="space-y-3">
          <select value={completeForm.assignedBranch} onChange={(e) => setCompleteForm({ ...completeForm, assignedBranch: e.target.value, department: '' })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
            <option value="">-- Select Branch * --</option>
            {branches.map((b: any) => <option key={b._id} value={b._id}>{b.name}</option>)}
          </select>
          <select value={completeForm.department} onChange={(e) => setCompleteForm({ ...completeForm, department: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
            <option value="">-- Select Department * --</option>
            {departments
              .filter((d: any) => !completeForm.assignedBranch || !d.branches?.length || d.branches.some((b: any) => (b?._id || b) === completeForm.assignedBranch))
              .map((d: any) => <option key={d._id} value={d._id}>{d.name}</option>)}
          </select>
          <input value={completeForm.specialization} onChange={(e) => setCompleteForm({ ...completeForm, specialization: e.target.value })} placeholder="Specialization * (e.g. Cardiology)" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          <input value={completeForm.qualification} onChange={(e) => setCompleteForm({ ...completeForm, qualification: e.target.value })} placeholder="Qualification * (e.g. MBBS, MD)" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          <div className="grid grid-cols-3 gap-2">
            <input type="number" min={0} value={completeForm.experienceYears} onChange={(e) => setCompleteForm({ ...completeForm, experienceYears: e.target.value })} placeholder="Exp (yrs)" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <input type="number" min={0} value={completeForm.consultationFee} onChange={(e) => setCompleteForm({ ...completeForm, consultationFee: e.target.value })} placeholder="Fee ($)" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <input value={completeForm.roomNumber} onChange={(e) => setCompleteForm({ ...completeForm, roomNumber: e.target.value })} placeholder="Room" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
        </div>
      </ConfirmDialog>
    </div>
  );
}

export function AdminAppointmentsPage() {
  const dispatch = useDispatch();
  const qc = useQueryClient();
  const branchId = useSelector((s: RootState) => s.auth.selectedBranchId);
  const [statusFilter, setStatusFilter] = useState('All');
  const [page, setPage] = useState(1);
  const [riskModalOpen, setRiskModalOpen] = useState(false);
  const [riskLoading, setRiskLoading] = useState(false);
  const [riskError, setRiskError] = useState('');
  const [riskTarget, setRiskTarget] = useState<any>(null);
  const [riskResult, setRiskResult] = useState<any>(null);
  const [viewApt, setViewApt] = useState<any>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-appointments', branchId, statusFilter, page],
    queryFn: async () => (await api.get('/appointments', { params: { page, limit: 25, status: statusFilter, ...(branchId && { branch: branchId }) } })).data,
  });

  const updateStatus = async (id: string, status: string, cancellationReason = '') => {
    try {
      await api.patch(`/appointments/${id}/status`, { status, ...(cancellationReason && { cancellationReason }) });
      dispatch(addToast({ message: `Appointment updated to ${status}`, type: 'success' }));
      qc.invalidateQueries({ queryKey: ['admin-appointments'] });
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Update failed', type: 'error' }));
    }
  };

  const checkNoShowRisk = async (a: any) => {
    setRiskTarget(a);
    setRiskResult(null);
    setRiskError('');
    setRiskLoading(true);
    setRiskModalOpen(true);
    try {
      const res = await api.post('/ai/no-show-risk', { appointmentId: a._id });
      setRiskResult(res.data);
    } catch (err: any) {
      setRiskError(err.response?.data?.message || 'Failed to run no-show prediction.');
    } finally {
      setRiskLoading(false);
    }
  };

  const closeRiskModal = () => {
    setRiskModalOpen(false);
    setRiskTarget(null);
    setRiskResult(null);
    setRiskError('');
  };

  useEffect(() => {
    if (!riskModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRiskModal();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [riskModalOpen]);

  const riskProb = riskResult?.data?.riskProbability;
  const riskLevel =
    typeof riskProb === 'number'
      ? riskProb >= 0.6
        ? { label: 'High', cls: 'bg-rose-50 text-rose-700 border-rose-200' }
        : riskProb >= 0.3
        ? { label: 'Medium', cls: 'bg-amber-50 text-amber-700 border-amber-200' }
        : { label: 'Low', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
      : null;

  const pag = data?.pagination || { page: 1, totalPages: 1 };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Appointment Management</h1>
        <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
          {['All', 'Pending', 'Confirmed', 'Checked In', 'Waiting', 'In Progress', 'Completed', 'Cancelled', 'No Show'].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      {isLoading ? <SkeletonLoader /> : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600">
              <tr><th className="px-5 py-3">Ref ID</th><th className="px-5 py-3">Patient</th><th className="px-5 py-3">Doctor</th><th className="px-5 py-3">Branch</th><th className="px-5 py-3">Date & Slot</th><th className="px-5 py-3">Status</th><th className="px-5 py-3 text-right">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.data || []).map((a: any) => (
                <tr key={a._id}>
                  <td className="px-5 py-3 font-medium">{a.appointmentRefId}</td>
                  <td className="px-5 py-3">{a.patient?.user?.name}</td>
                  <td className="px-5 py-3">Dr. {a.doctor?.user?.name}</td>
                  <td className="px-5 py-3">{a.branch?.name}</td>
                  <td className="px-5 py-3">{a.appointmentDate} • {a.timeSlot}</td>
                  <td className="px-5 py-3"><StatusBadge status={a.status} /></td>
                  <td className="px-5 py-3 text-right space-x-2 whitespace-nowrap">
                    <button onClick={() => setViewApt(a)} className="px-2 py-1 rounded text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200">View Details</button>
                    <button onClick={() => checkNoShowRisk(a)} className="px-2 py-1 rounded text-xs font-semibold bg-sky-50 text-[#0284C7] hover:bg-sky-100">No-Show Est.</button>
                    {a.status === 'Pending' && <button onClick={() => updateStatus(a._id, 'Confirmed')} className="px-2 py-1 rounded text-xs font-semibold bg-teal-50 text-[#0F766E] hover:bg-teal-100">Confirm</button>}
                    {['Pending', 'Confirmed'].includes(a.status) && <button onClick={() => updateStatus(a._id, 'Cancelled', 'Cancelled by hospital admin')} className="px-2 py-1 rounded text-xs font-semibold bg-rose-50 text-rose-600 hover:bg-rose-100">Cancel</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <span>Page {pag.page} of {pag.totalPages || 1}</span>
            <div className="space-x-2">
              <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-2.5 py-1 border rounded disabled:opacity-40">Prev</button>
              <button disabled={page >= pag.totalPages} onClick={() => setPage((p) => p + 1)} className="px-2.5 py-1 border rounded disabled:opacity-40">Next</button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(viewApt)}
        title={`Appointment — ${viewApt?.appointmentRefId || ''}`}
        message="Read-only appointment details"
        confirmLabel="Close"
        onConfirm={() => setViewApt(null)}
        onCancel={() => setViewApt(null)}
      >
        {viewApt && (
          <div className="space-y-2 text-xs text-slate-700 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
            <div className="flex justify-between gap-3"><span className="text-slate-500">Patient:</span><strong>{viewApt.patient?.user?.name}</strong></div>
            <div className="flex justify-between gap-3"><span className="text-slate-500">Doctor:</span><strong>Dr. {viewApt.doctor?.user?.name}</strong></div>
            <div className="flex justify-between gap-3"><span className="text-slate-500">Branch:</span><strong>{viewApt.branch?.name}</strong></div>
            <div className="flex justify-between gap-3"><span className="text-slate-500">Date & Slot:</span><strong>{viewApt.appointmentDate} • {viewApt.timeSlot}</strong></div>
            <div className="flex justify-between items-center gap-3"><span className="text-slate-500">Status:</span><StatusBadge status={viewApt.status} /></div>
            <div className="pt-1 border-t border-slate-200"><span className="text-slate-500 block">Reason:</span><p>{viewApt.reasonForVisit}</p></div>
          </div>
        )}
      </ConfirmDialog>

      {riskModalOpen && (
        <div
          onClick={closeRiskModal}
          className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-20 px-4 bg-slate-900/40 backdrop-blur-[1px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="No-Show Estimation Result"
            className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 bg-[#0F766E] text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Bot className="w-5 h-5 shrink-0" />
                <div>
                  <h3 className="text-sm font-semibold">AI No-Show Risk Estimation</h3>
                  <p className="text-[11px] text-teal-100">Shadow Analytics Estimate • Non-Clinical</p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeRiskModal}
                aria-label="Close popup"
                className="p-1 rounded-lg text-teal-100 hover:text-white hover:bg-white/10 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-sm">
              {riskTarget && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                  <div>
                    <span className="text-slate-500 block">Appointment Ref</span>
                    <strong className="text-slate-900">{riskTarget.appointmentRefId}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Patient Name</span>
                    <strong className="text-slate-900">{riskTarget.patient?.user?.name || 'Patient'}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Appointment Date</span>
                    <strong className="text-slate-900">{riskTarget.appointmentDate} • {riskTarget.timeSlot}</strong>
                  </div>
                </div>
              )}

              {riskLoading ? (
                <div className="py-6 text-center text-sm text-slate-500">
                  Running no-show prediction model...
                </div>
              ) : riskError ? (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{riskError}</span>
                </div>
              ) : riskResult ? (
                <>
                  {riskResult.mlAvailable && typeof riskProb === 'number' && riskLevel ? (
                    <div className="grid grid-cols-3 gap-3">
                      <div className="p-3 rounded-xl border border-slate-200 bg-white">
                        <span className="text-[11px] text-slate-500 block">Probability</span>
                        <span className="text-xl font-bold text-[#0F172A]">{Math.round(riskProb * 100)}%</span>
                      </div>
                      <div className="p-3 rounded-xl border border-slate-200 bg-white">
                        <span className="text-[11px] text-slate-500 block">Risk Level</span>
                        <span className={`inline-flex mt-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${riskLevel.cls}`}>
                          {riskLevel.label}
                        </span>
                      </div>
                      <div className="p-3 rounded-xl border border-slate-200 bg-white">
                        <span className="text-[11px] text-slate-500 block">Lead Time</span>
                        <span className="text-xl font-bold text-[#0F172A]">{riskResult.data.leadDays}d</span>
                      </div>
                    </div>
                  ) : (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                      ML prediction service is currently unavailable. No estimate could be computed.
                    </div>
                  )}

                  {riskResult.data && (
                    <p className="text-xs text-slate-600">
                      <strong>Prediction Inputs:</strong> Lead time of {riskResult.data.leadDays} day(s) and {riskResult.data.priorNoshows} prior no-show record(s) for this patient.
                    </p>
                  )}

                  <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#0284C7]" />
                    <span>{riskResult.data?.disclaimer || 'Shadow analytics estimate only. Never use to deny or penalize patient care.'}</span>
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function AdminKbFaqsPage() {
  const dispatch = useDispatch();
  const qc = useQueryClient();
  const branchId = useSelector((s: RootState) => s.auth.selectedBranchId);
  const [faqForm, setFaqForm] = useState({ question: '', answer: '', category: 'General' });
  const [kbForm, setKbForm] = useState({ title: '', content: '', category: 'Hospital Policy', sourceRef: 'MedCare Admin Policy' });

  const { data: faqs = [] } = useQuery({
    queryKey: ['admin-faqs', branchId],
    queryFn: async () => (await api.get('/faqs', { params: branchId ? { branch: branchId } : { scope: 'all' } })).data.data || [],
  });
  const { data: kb = [] } = useQuery({
    queryKey: ['admin-kb', branchId],
    queryFn: async () => (await api.get('/knowledge-base', { params: branchId ? { branch: branchId } : { scope: 'all' } })).data.data || [],
  });

  const addFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/faqs', { ...faqForm, ...(branchId && { branch: branchId }) });
      dispatch(addToast({ message: 'FAQ added', type: 'success' }));
      setFaqForm({ question: '', answer: '', category: 'General' });
      qc.invalidateQueries({ queryKey: ['admin-faqs'] });
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to add FAQ', type: 'error' }));
    }
  };

  const deleteFaq = async (id: string) => {
    await api.delete(`/faqs/${id}`);
    dispatch(addToast({ message: 'FAQ deleted', type: 'success' }));
    qc.invalidateQueries({ queryKey: ['admin-faqs'] });
  };

  const addKb = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/knowledge-base', { ...kbForm, ...(branchId && { branch: branchId }) });
      dispatch(addToast({ message: 'Knowledge base entry added', type: 'success' }));
      setKbForm({ title: '', content: '', category: 'Hospital Policy', sourceRef: 'MedCare Admin Policy' });
      qc.invalidateQueries({ queryKey: ['admin-kb'] });
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to add KB entry', type: 'error' }));
    }
  };

  const deleteKb = async (id: string) => {
    await api.delete(`/knowledge-base/${id}`);
    dispatch(addToast({ message: 'Knowledge base entry deleted', type: 'success' }));
    qc.invalidateQueries({ queryKey: ['admin-kb'] });
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">AI Knowledge Base & FAQs</h1>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <h2 className="font-semibold text-slate-900">Published FAQs ({faqs.length})</h2>
          <form onSubmit={addFaq} className="space-y-2 border-b border-slate-100 pb-4">
            <input required value={faqForm.question} onChange={(e) => setFaqForm({ ...faqForm, question: e.target.value })} placeholder="Question" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <textarea required rows={2} value={faqForm.answer} onChange={(e) => setFaqForm({ ...faqForm, answer: e.target.value })} placeholder="Answer" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <button type="submit" className="px-4 py-1.5 bg-[#0F766E] text-white text-xs font-semibold rounded-lg">Add FAQ</button>
          </form>
          {faqs.map((f: any) => (
            <div key={f._id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-sm flex justify-between gap-3">
              <div>
                <p className="font-semibold">{f.question}</p>
                <p className="text-slate-600 mt-1">{f.answer}</p>
              </div>
              <button onClick={() => deleteFaq(f._id)} className="text-xs text-rose-600 font-semibold shrink-0 hover:underline">Delete</button>
            </div>
          ))}
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <h2 className="font-semibold text-slate-900">Semantic Knowledge Base ({kb.length})</h2>
          <form onSubmit={addKb} className="space-y-2 border-b border-slate-100 pb-4">
            <input required value={kbForm.title} onChange={(e) => setKbForm({ ...kbForm, title: e.target.value })} placeholder="Policy / Guide Title" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <textarea required rows={2} value={kbForm.content} onChange={(e) => setKbForm({ ...kbForm, content: e.target.value })} placeholder="Content" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <button type="submit" className="px-4 py-1.5 bg-[#0F766E] text-white text-xs font-semibold rounded-lg">Add Entry</button>
          </form>
          {kb.map((k: any) => (
            <div key={k._id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-sm flex justify-between gap-3">
              <div>
                <p className="font-semibold">{k.title}</p>
                <p className="text-slate-600 mt-1">{k.content}</p>
              </div>
              <button onClick={() => deleteKb(k._id)} className="text-xs text-rose-600 font-semibold shrink-0 hover:underline">Delete</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function AdminReportsPage() {
  const branchId = useSelector((s: RootState) => s.auth.selectedBranchId);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [dayOfWeek, setDayOfWeek] = useState(1);
  const [departmentId, setDepartmentId] = useState('');
  const [forecast, setForecast] = useState<any>(null);

  const { data: departments = [] } = useQuery({ queryKey: ['departments'], queryFn: async () => (await api.get('/departments')).data.data || [] });
  const { data: aiAnalytics } = useQuery({
    queryKey: ['admin-ai-analytics'],
    queryFn: async () => (await api.get('/ai/analytics')).data.data,
  });
  const { data, isLoading } = useQuery({
    queryKey: ['admin-reports', branchId, startDate, endDate],
    queryFn: async () => (await api.get('/reports/summary', {
      params: {
        ...(branchId && { branch: branchId }),
        ...(startDate && { startDate }),
        ...(endDate && { endDate }),
      },
    })).data.data,
  });

  const runForecast = async () => {
    const res = await api.post('/ai/demand-forecast', {
      dayOfWeek,
      ...(departmentId && { departmentId }),
      ...(branchId && { branchId }),
    });
    setForecast(res.data);
  };

  const exportCsv = () => {
    const rows = [
      ['Category', 'Label', 'Count / Total'],
      ...(data?.statusBreakdown || []).map((s: any) => ['Appointment Status', s._id, s.count]),
      ...(data?.departmentBreakdown || []).map((d: any) => ['Department', d.name, d.count]),
      ...(data?.branchBreakdown || []).map((b: any) => ['Branch', b.name, b.count]),
      ...(data?.revenueSummary || []).map((r: any) => ['Billing (' + r._id + ')', `${r.count} invoices`, r.total]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `medcare-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (isLoading) return <SkeletonLoader />;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Operational Reports & Analytics</h1>
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white" />
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white" />
          <button onClick={exportCsv} className="px-4 py-2 bg-[#0F766E] text-white text-xs font-semibold rounded-lg">
            Export CSV
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <MetricCard label="Patients in Scope" value={data?.totals?.patients ?? 0} icon={Users} />
        <MetricCard label="Active Doctors" value={data?.totals?.activeDoctors ?? 0} icon={Stethoscope} accent="text-[#0284C7] bg-sky-50" />
        <MetricCard
          label="Paid Revenue (Sim)"
          value={`$${(data?.revenueSummary || []).find((r: any) => r._id === 'Paid')?.total ?? 0}`}
          icon={CreditCard}
          accent="text-emerald-700 bg-emerald-50"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-6">
          <h2 className="font-semibold text-slate-900 mb-4">Appointments by Department</h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.departmentBreakdown || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" fill="#0284C7" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
          <h2 className="font-semibold text-slate-900">AI Demand Forecasting & Usage</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <select value={dayOfWeek} onChange={(e) => setDayOfWeek(Number(e.target.value))} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d, idx) => (
                <option key={d} value={idx}>{d}</option>
              ))}
            </select>
            <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              <option value="">All Departments</option>
              {departments.map((d: any) => <option key={d._id} value={d._id}>{d.name}</option>)}
            </select>
            <button onClick={runForecast} className="px-4 py-2 bg-[#0F766E] text-white text-sm font-semibold rounded-lg">
              Forecast Demand
            </button>
          </div>
          {forecast && (
            <div className="p-4 rounded-lg bg-teal-50 border border-teal-200 text-sm">
              <p className="font-semibold text-slate-900">
                {forecast.mlAvailable ? `Predicted Daily Volume: ${forecast.data.predictedAppointments} appointments` : 'ML Forecast Unavailable'}
              </p>
              <p className="text-xs text-slate-600 mt-1">Historical records in scope: {forecast.data.historicalAppointmentsCount}</p>
              <p className="text-xs text-slate-500 mt-1">{forecast.data.note}</p>
            </div>
          )}
          <div className="pt-2 border-t border-slate-100 text-xs text-slate-600 space-y-1">
            <p className="font-semibold text-slate-800">AI Assistant Conversations: {aiAnalytics?.totalConversations ?? 0}</p>
            {aiAnalytics?.modelMetrics?.intent_classifier && (
              <p>Intent Model Accuracy: {Math.round(aiAnalytics.modelMetrics.intent_classifier.accuracy * 100)}% ({aiAnalytics.modelMetrics.intent_classifier.num_intents} intents)</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function AdminAuditSettingsPage({ mode }: { mode: 'audit' | 'tickets' | 'settings' | 'feedback' }) {
  const dispatch = useDispatch();
  const qc = useQueryClient();
  const branchId = useSelector((s: RootState) => s.auth.selectedBranchId);
  const [settingsForm, setSettingsForm] = useState<any>(null);
  const [activeTicket, setActiveTicket] = useState<any>(null);
  const [replyText, setReplyText] = useState('');

  const { data: items = [], isLoading } = useQuery({
    queryKey: [`admin-${mode}`, branchId],
    queryFn: async () => {
      const params = branchId ? { branch: branchId } : {};
      if (mode === 'audit') return (await api.get('/audit-logs', { params })).data.data || [];
      if (mode === 'tickets') return (await api.get('/tickets', { params })).data.data || [];
      if (mode === 'feedback') return (await api.get('/feedback', { params })).data.data || [];
      const s = (await api.get('/settings')).data.data;
      return [s];
    },
  });

  useEffect(() => {
    if (mode === 'settings' && items[0] && !settingsForm) {
      setSettingsForm({ ...items[0] });
    }
  }, [mode, items, settingsForm]);

  const updateFeedbackStatus = async (id: string, status: string) => {
    await api.patch(`/feedback/${id}/status`, { status });
    dispatch(addToast({ message: `Feedback ${status}`, type: 'success' }));
    qc.invalidateQueries({ queryKey: ['admin-feedback'] });
  };

  const openTicket = async (id: string) => {
    const res = await api.get(`/tickets/${id}`);
    setActiveTicket(res.data.data);
  };

  const updateTicketStatus = async (id: string, status: string) => {
    await api.patch(`/tickets/${id}/status`, { status });
    dispatch(addToast({ message: `Ticket marked ${status}`, type: 'success' }));
    qc.invalidateQueries({ queryKey: ['admin-tickets'] });
    if (activeTicket?._id === id) setActiveTicket({ ...activeTicket, status });
  };

  const sendReply = async () => {
    if (!replyText.trim() || !activeTicket) return;
    await api.post(`/tickets/${activeTicket._id}/reply`, { message: replyText });
    setReplyText('');
    openTicket(activeTicket._id);
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.put('/settings', {
        hospitalName: settingsForm.hospitalName,
        supportEmail: settingsForm.supportEmail,
        emergencyPhone: settingsForm.emergencyPhone,
        defaultSlotDurationMinutes: Number(settingsForm.defaultSlotDurationMinutes),
        maxDailyBookingsPerPatient: Number(settingsForm.maxDailyBookingsPerPatient),
      });
      dispatch(addToast({ message: 'Global hospital settings saved', type: 'success' }));
      qc.invalidateQueries({ queryKey: ['admin-settings'] });
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to save settings', type: 'error' }));
    }
  };

  if (isLoading) return <SkeletonLoader />;

  if (mode === 'settings' && settingsForm) {
    return (
      <div className="max-w-2xl space-y-6">
        <h1 className="text-2xl font-bold text-slate-900">Global Hospital Settings</h1>
        <form onSubmit={saveSettings} className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Hospital Network Name</label>
            <input required value={settingsForm.hospitalName} onChange={(e) => setSettingsForm({ ...settingsForm, hospitalName: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Support Email</label>
              <input required type="email" value={settingsForm.supportEmail} onChange={(e) => setSettingsForm({ ...settingsForm, supportEmail: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Emergency Helpline</label>
              <input required value={settingsForm.emergencyPhone} onChange={(e) => setSettingsForm({ ...settingsForm, emergencyPhone: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Default Slot Duration (mins)</label>
              <select value={settingsForm.defaultSlotDurationMinutes} onChange={(e) => setSettingsForm({ ...settingsForm, defaultSlotDurationMinutes: Number(e.target.value) })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                {[15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{m} minutes</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Max Daily Bookings Per Patient</label>
              <input type="number" min={1} max={20} value={settingsForm.maxDailyBookingsPerPatient} onChange={(e) => setSettingsForm({ ...settingsForm, maxDailyBookingsPerPatient: Number(e.target.value) })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
          <button type="submit" className="px-5 py-2.5 bg-[#0F766E] text-white text-sm font-semibold rounded-lg">Save Settings</button>
        </form>
      </div>
    );
  }

  if (mode === 'feedback') {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-slate-900">Patient Feedback Moderation</h1>
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3 text-sm">
          {items.map((fb: any) => (
            <div key={fb._id} className="p-4 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-4">
              <div>
                <p className="font-semibold">{fb.patient?.user?.name || 'Patient'} — {fb.rating}/5 ★</p>
                <p className="text-slate-600 mt-1">{fb.comment}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <StatusBadge status={fb.status} />
                {fb.status !== 'Approved' && (
                  <button onClick={() => updateFeedbackStatus(fb._id, 'Approved')} className="text-xs font-semibold text-emerald-700 hover:underline">Approve</button>
                )}
                {fb.status !== 'Archived' && (
                  <button onClick={() => updateFeedbackStatus(fb._id, 'Archived')} className="text-xs font-semibold text-slate-600 hover:underline">Archive</button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900 capitalize">{mode === 'audit' ? 'System Audit Logs' : 'Support Tickets'}</h1>
      <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3 text-sm">
        {items.slice(0, 50).map((it: any, idx: number) => (
          <div key={it._id || idx} className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex justify-between items-center gap-4">
            <div>
              <span className="font-semibold">{it.action || `${it.ticketRef} — ${it.subject}`}</span>
              <p className="text-xs text-slate-600 mt-0.5">{it.details || it.category} {it.actor?.email ? `• ${it.actor.email}` : ''}</p>
            </div>
            {mode === 'tickets' ? (
              <div className="flex items-center gap-2 shrink-0">
                <StatusBadge status={it.status} />
                <button onClick={() => openTicket(it._id)} className="text-xs font-semibold text-[#0284C7] hover:underline">Manage</button>
              </div>
            ) : (
              <span className="text-xs text-slate-500 shrink-0">{it.actorRole}</span>
            )}
          </div>
        ))}
      </div>

      <ConfirmDialog
        open={Boolean(activeTicket)}
        title={`${activeTicket?.ticketRef || ''} — ${activeTicket?.subject || ''}`}
        message={`Status: ${activeTicket?.status || ''}`}
        confirmLabel="Send Reply"
        onConfirm={sendReply}
        onCancel={() => { setActiveTicket(null); setReplyText(''); }}
      >
        {activeTicket && (
          <div className="space-y-3">
            <div className="flex gap-2">
              {['Open', 'In Progress', 'Resolved', 'Closed'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => updateTicketStatus(activeTicket._id, st)}
                  className={`px-2.5 py-1 text-xs rounded border ${activeTicket.status === st ? 'bg-[#0F766E] text-white border-[#0F766E]' : 'bg-white border-slate-300'}`}
                >
                  {st}
                </button>
              ))}
            </div>
            <div className="max-h-36 overflow-y-auto space-y-1.5 text-xs">
              {(activeTicket.messages || []).map((m: any) => (
                <div key={m._id} className="p-2 rounded bg-slate-50 border border-slate-200">
                  <strong>{m.sender?.name || 'User'}:</strong> {m.message}
                </div>
              ))}
            </div>
            <textarea rows={2} value={replyText} onChange={(e) => setReplyText(e.target.value)} placeholder="Write a reply..." className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}
