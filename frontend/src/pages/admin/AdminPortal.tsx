import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useDispatch, useSelector } from 'react-redux';
import { Users, Stethoscope, Building2, CalendarCheck, CreditCard } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import api from '../../services/api';
import { RootState, addToast } from '../../store/store';
import { MetricCard, SkeletonLoader, StatusBadge } from '../../components/UI';

export function AdminDashboard() {
  const branchId = useSelector((s: RootState) => s.auth.selectedBranchId);
  const { data, isLoading } = useQuery({
    queryKey: ['admin-dashboard', branchId],
    queryFn: async () => (await api.get('/dashboard/stats', { params: branchId ? { branch: branchId } : {} })).data,
  });

  if (isLoading) return <SkeletonLoader rows={6} />;
  const stats = data?.stats || {};
  const chartData = [
    { name: 'Pending', count: stats.pendingAppointments ?? 0 },
    { name: 'Confirmed', count: stats.confirmedAppointments ?? 0 },
    { name: 'Waiting', count: stats.waitingPatients ?? 0 },
    { name: 'Completed', count: stats.completedAppointments ?? 0 },
    { name: 'Cancelled', count: stats.cancelledAppointments ?? 0 },
  ];

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Enterprise Admin CRM</h1>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <MetricCard label="Patients" value={stats.totalPatients ?? 0} icon={Users} />
        <MetricCard label="Active Doctors" value={stats.activeDoctors ?? 0} icon={Stethoscope} accent="text-[#0284C7] bg-sky-50" />
        <MetricCard label="Branches" value={stats.totalBranches ?? 0} icon={Building2} accent="text-indigo-700 bg-indigo-50" />
        <MetricCard label="Today Visits" value={stats.todayAppointments ?? 0} icon={CalendarCheck} accent="text-amber-700 bg-amber-50" />
        <MetricCard label="Revenue (Sim)" value={`$${stats.operationalRevenue ?? 0}`} icon={CreditCard} accent="text-emerald-700 bg-emerald-50" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-6">
          <h2 className="font-semibold text-slate-900 mb-4">Appointment Status Distribution</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#0F766E" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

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
      </div>
    </div>
  );
}

export function AdminBranchesPage() {
  const dispatch = useDispatch();
  const qc = useQueryClient();
  const [form, setForm] = useState({ name: '', code: '', address: '', city: 'Metro City', phone: '' });
  const { data: branches = [], isLoading } = useQuery({
    queryKey: ['admin-branches'],
    queryFn: async () => (await api.get('/branches', { params: { includeInactive: 'true' } })).data.data || [],
  });

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.post('/branches', form);
    dispatch(addToast({ message: 'Branch created', type: 'success' }));
    setForm({ name: '', code: '', address: '', city: 'Metro City', phone: '' });
    qc.invalidateQueries({ queryKey: ['admin-branches'] });
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Hospital Branch Management</h1>
      <form onSubmit={create} className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-5 gap-3">
        <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Branch Name" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="Code" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <input required value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Address" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="Phone" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <button type="submit" className="px-4 py-2 bg-[#0F766E] text-white text-sm font-semibold rounded-lg">Add Branch</button>
      </form>
      {isLoading ? <SkeletonLoader /> : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600">
              <tr><th className="px-5 py-3">Code</th><th className="px-5 py-3">Name</th><th className="px-5 py-3">Address</th><th className="px-5 py-3">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {branches.map((b: any) => (
                <tr key={b._id}>
                  <td className="px-5 py-3 font-bold text-[#0F766E]">{b.code}</td>
                  <td className="px-5 py-3 font-medium">{b.name}</td>
                  <td className="px-5 py-3">{b.address}, {b.city}</td>
                  <td className="px-5 py-3"><StatusBadge status={b.isActive ? 'Active' : 'Inactive'} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function AdminDepartmentsPage() {
  const dispatch = useDispatch();
  const qc = useQueryClient();
  const [form, setForm] = useState({ name: '', code: '', description: '' });
  const { data: depts = [], isLoading } = useQuery({
    queryKey: ['admin-depts'],
    queryFn: async () => (await api.get('/departments', { params: { includeInactive: 'true' } })).data.data || [],
  });

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.post('/departments', form);
    dispatch(addToast({ message: 'Department created', type: 'success' }));
    setForm({ name: '', code: '', description: '' });
    qc.invalidateQueries({ queryKey: ['admin-depts'] });
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Department Management</h1>
      <form onSubmit={create} className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-4 gap-3">
        <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Name" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="Code" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <input required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Description" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <button type="submit" className="px-4 py-2 bg-[#0F766E] text-white text-sm font-semibold rounded-lg">Add Department</button>
      </form>
      {isLoading ? <SkeletonLoader /> : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600">
              <tr><th className="px-5 py-3">Code</th><th className="px-5 py-3">Name</th><th className="px-5 py-3">Fee Range</th><th className="px-5 py-3">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {depts.map((d: any) => (
                <tr key={d._id}>
                  <td className="px-5 py-3 font-bold text-[#0F766E]">{d.code}</td>
                  <td className="px-5 py-3 font-medium">{d.name}</td>
                  <td className="px-5 py-3">{d.consultationFeeRange}</td>
                  <td className="px-5 py-3"><StatusBadge status={d.isActive ? 'Active' : 'Inactive'} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function AdminDoctorsPage() {
  const { data: doctors = [], isLoading } = useQuery({
    queryKey: ['admin-doctors'],
    queryFn: async () => (await api.get('/doctors', { params: { includeInactive: 'true' } })).data.data || [],
  });
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Doctor Directory & Management</h1>
      {isLoading ? <SkeletonLoader /> : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600">
              <tr><th className="px-5 py-3">Code</th><th className="px-5 py-3">Doctor</th><th className="px-5 py-3">Department</th><th className="px-5 py-3">Branch</th><th className="px-5 py-3">Fee</th><th className="px-5 py-3">Status</th></tr>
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function AdminPatientsPage() {
  const [search, setSearch] = useState('');
  const { data, isLoading } = useQuery({
    queryKey: ['admin-patients', search],
    queryFn: async () => (await api.get('/patients', { params: { search, limit: 25 } })).data,
  });
  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center gap-4">
        <h1 className="text-2xl font-bold text-slate-900">Patient Directory</h1>
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search patient..." className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white" />
      </div>
      {isLoading ? <SkeletonLoader /> : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600">
              <tr><th className="px-5 py-3">Code</th><th className="px-5 py-3">Name</th><th className="px-5 py-3">Email</th><th className="px-5 py-3">Blood Group</th><th className="px-5 py-3">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.data || []).map((p: any) => (
                <tr key={p._id}>
                  <td className="px-5 py-3 font-medium">{p.patientCode}</td>
                  <td className="px-5 py-3">{p.user?.name}</td>
                  <td className="px-5 py-3">{p.user?.email}</td>
                  <td className="px-5 py-3">{p.bloodGroup}</td>
                  <td className="px-5 py-3"><StatusBadge status={p.user?.isActive ? 'Active' : 'Inactive'} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function AdminAppointmentsPage() {
  const { data: appointments = [], isLoading } = useQuery({
    queryKey: ['admin-appointments'],
    queryFn: async () => (await api.get('/appointments', { params: { limit: 50 } })).data.data || [],
  });
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Appointment Management</h1>
      {isLoading ? <SkeletonLoader /> : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600">
              <tr><th className="px-5 py-3">Ref ID</th><th className="px-5 py-3">Patient</th><th className="px-5 py-3">Doctor</th><th className="px-5 py-3">Branch</th><th className="px-5 py-3">Date & Slot</th><th className="px-5 py-3">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {appointments.map((a: any) => (
                <tr key={a._id}>
                  <td className="px-5 py-3 font-medium">{a.appointmentRefId}</td>
                  <td className="px-5 py-3">{a.patient?.user?.name}</td>
                  <td className="px-5 py-3">Dr. {a.doctor?.user?.name}</td>
                  <td className="px-5 py-3">{a.branch?.name}</td>
                  <td className="px-5 py-3">{a.appointmentDate} • {a.timeSlot}</td>
                  <td className="px-5 py-3"><StatusBadge status={a.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function AdminKbFaqsPage() {
  const { data: faqs = [] } = useQuery({ queryKey: ['admin-faqs'], queryFn: async () => (await api.get('/faqs')).data.data || [] });
  const { data: kb = [] } = useQuery({ queryKey: ['admin-kb'], queryFn: async () => (await api.get('/knowledge-base')).data.data || [] });
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">AI Knowledge Base & FAQs</h1>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <h2 className="font-semibold text-slate-900">Published FAQs ({faqs.length})</h2>
          {faqs.map((f: any) => (
            <div key={f._id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-sm">
              <p className="font-semibold">{f.question}</p>
              <p className="text-slate-600 mt-1">{f.answer}</p>
            </div>
          ))}
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <h2 className="font-semibold text-slate-900">Semantic Knowledge Base ({kb.length})</h2>
          {kb.map((k: any) => (
            <div key={k._id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-sm">
              <p className="font-semibold">{k.title}</p>
              <p className="text-slate-600 mt-1">{k.content}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function AdminReportsPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-reports'],
    queryFn: async () => (await api.get('/reports/summary')).data.data,
  });
  if (isLoading) return <SkeletonLoader />;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Operational Reports & Analytics</h1>
      {/* TODO: [INTERN TASK 09] Add date-range filters, comparative analytics, and authorized CSV/PDF export */}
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
    </div>
  );
}

export function AdminAuditSettingsPage({ mode }: { mode: 'audit' | 'tickets' | 'settings' }) {
  const { data: items = [], isLoading } = useQuery({
    queryKey: [`admin-${mode}`],
    queryFn: async () => {
      if (mode === 'audit') return (await api.get('/audit-logs')).data.data || [];
      if (mode === 'tickets') return (await api.get('/tickets')).data.data || [];
      return [(await api.get('/settings')).data.data];
    },
  });
  if (isLoading) return <SkeletonLoader />;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900 capitalize">{mode === 'audit' ? 'System Audit Logs' : mode === 'tickets' ? 'Support Tickets' : 'Global Hospital Settings'}</h1>
      <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3 text-sm">
        {items.slice(0, 30).map((it: any, idx: number) => (
          <div key={it._id || idx} className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex justify-between">
            <span>{it.action || it.subject || it.hospitalName} — {it.details || it.category || it.supportEmail}</span>
            <span className="text-xs text-slate-500">{it.actorRole || it.status || `${it.defaultSlotDurationMinutes}m slots`}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
