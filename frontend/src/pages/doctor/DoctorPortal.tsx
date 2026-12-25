import { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useDispatch } from 'react-redux';
import { CalendarCheck, Clock, CheckCircle2, Users } from 'lucide-react';
import api from '../../services/api';
import { addToast } from '../../store/store';
import { MetricCard, SkeletonLoader, EmptyState, StatusBadge, ConfirmDialog } from '../../components/UI';

export function DoctorDashboard() {
  const { data, isLoading } = useQuery({
    queryKey: ['doctor-dashboard'],
    queryFn: async () => (await api.get('/dashboard/stats')).data,
  });
  if (isLoading) return <SkeletonLoader rows={6} />;
  const stats = data?.stats || {};
  const recent = data?.recentAppointments || [];

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Doctor Workspace</h1>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard label="Today's Appointments" value={stats.todayAppointments ?? 0} icon={CalendarCheck} />
        <MetricCard label="Confirmed" value={stats.confirmedAppointments ?? 0} icon={Clock} accent="text-[#0284C7] bg-sky-50" />
        <MetricCard label="Waiting Queue" value={stats.waitingPatients ?? 0} icon={Users} accent="text-purple-700 bg-purple-50" />
        <MetricCard label="Completed" value={stats.completedAppointments ?? 0} icon={CheckCircle2} accent="text-emerald-700 bg-emerald-50" />
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <div className="px-6 py-4 border-b border-slate-200 font-semibold text-slate-900">Assigned Appointments</div>
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-600">
            <tr>
              <th className="px-5 py-3">Ref ID</th>
              <th className="px-5 py-3">Patient</th>
              <th className="px-5 py-3">Date & Slot</th>
              <th className="px-5 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {recent.map((a: any) => (
              <tr key={a._id}>
                <td className="px-5 py-3 font-medium">{a.appointmentRefId}</td>
                <td className="px-5 py-3">{a.patient?.user?.name}</td>
                <td className="px-5 py-3">{a.appointmentDate} • {a.timeSlot}</td>
                <td className="px-5 py-3"><StatusBadge status={a.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function DoctorAppointmentsPage({ mode = 'all' }: { mode?: 'today' | 'all' }) {
  const dispatch = useDispatch();
  const qc = useQueryClient();
  const [cancelTarget, setCancelTarget] = useState<any>(null);
  const [cancelReason, setCancelReason] = useState('');
  const todayStr = new Date().toISOString().slice(0, 10);

  const { data: appointments = [], isLoading } = useQuery({
    queryKey: ['doctor-appointments', mode],
    queryFn: async () => (await api.get('/appointments', { params: mode === 'today' ? { date: todayStr } : {} })).data.data || [],
  });

  const updateStatus = async (id: string, status: string, reason = '') => {
    try {
      await api.patch(`/appointments/${id}/status`, { status, ...(reason && { cancellationReason: reason }) });
      dispatch(addToast({ message: `Appointment updated to ${status}`, type: 'success' }));
      qc.invalidateQueries({ queryKey: ['doctor-appointments'] });
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Update failed', type: 'error' }));
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">{mode === 'today' ? "Today's Appointments" : 'All Assigned Appointments'}</h1>
      {isLoading ? <SkeletonLoader /> : appointments.length === 0 ? <EmptyState title="No appointments found" /> : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600">
              <tr>
                <th className="px-5 py-3">Ref ID</th>
                <th className="px-5 py-3">Patient</th>
                <th className="px-5 py-3">Date & Slot</th>
                <th className="px-5 py-3">Reason</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {appointments.map((a: any) => (
                <tr key={a._id}>
                  <td className="px-5 py-3 font-medium">{a.appointmentRefId}</td>
                  <td className="px-5 py-3">{a.patient?.user?.name}</td>
                  <td className="px-5 py-3">{a.appointmentDate} • {a.timeSlot}</td>
                  <td className="px-5 py-3 max-w-xs truncate">{a.reasonForVisit}</td>
                  <td className="px-5 py-3"><StatusBadge status={a.status} /></td>
                  <td className="px-5 py-3 text-right space-x-2 whitespace-nowrap">
                    {a.status === 'Pending' && <button onClick={() => updateStatus(a._id, 'Confirmed')} className="text-xs font-semibold text-[#0F766E] hover:underline">Confirm</button>}
                    {['Waiting', 'Checked In', 'Confirmed'].includes(a.status) && <button onClick={() => updateStatus(a._id, 'In Progress')} className="text-xs font-semibold text-[#0284C7] hover:underline">Start</button>}
                    {a.status === 'In Progress' && <button onClick={() => updateStatus(a._id, 'Completed')} className="text-xs font-semibold text-emerald-700 hover:underline">Complete</button>}
                    {['Pending', 'Confirmed', 'Waiting'].includes(a.status) && <button onClick={() => setCancelTarget(a)} className="text-xs font-semibold text-rose-600 hover:underline">Cancel</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel Appointment"
        message={`Cancel ${cancelTarget?.appointmentRefId}?`}
        variant="danger"
        onConfirm={() => {
          if (!cancelReason.trim()) return dispatch(addToast({ message: 'Reason required.', type: 'error' }));
          updateStatus(cancelTarget._id, 'Cancelled', cancelReason);
          setCancelTarget(null);
          setCancelReason('');
        }}
        onCancel={() => { setCancelTarget(null); setCancelReason(''); }}
      >
        <textarea rows={3} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Cancellation reason..." className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
      </ConfirmDialog>
    </div>
  );
}

export function DoctorQueuePage() {
  const dispatch = useDispatch();
  const qc = useQueryClient();
  const { data: tokens = [], isLoading } = useQuery({
    queryKey: ['doctor-queue'],
    queryFn: async () => (await api.get('/queue')).data.data || [],
  });

  const advance = async (id: string, status: string) => {
    await api.patch(`/queue/${id}/status`, { status });
    dispatch(addToast({ message: `Queue updated to ${status}`, type: 'success' }));
    qc.invalidateQueries({ queryKey: ['doctor-queue'] });
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Patient Queue</h1>
      {isLoading ? <SkeletonLoader /> : tokens.length === 0 ? <EmptyState title="No patients in queue today" /> : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600">
              <tr>
                <th className="px-5 py-3">Token</th>
                <th className="px-5 py-3">Patient</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tokens.map((t: any) => (
                <tr key={t._id}>
                  <td className="px-5 py-3 font-bold text-[#0F766E]">{t.tokenNumber}</td>
                  <td className="px-5 py-3">{t.patient?.user?.name}</td>
                  <td className="px-5 py-3"><StatusBadge status={t.status} /></td>
                  <td className="px-5 py-3 text-right space-x-2">
                    {t.status === 'Waiting' && <button onClick={() => advance(t._id, 'In Progress')} className="text-xs font-semibold text-[#0284C7] hover:underline">Call Next</button>}
                    {t.status === 'In Progress' && <button onClick={() => advance(t._id, 'Completed')} className="text-xs font-semibold text-emerald-700 hover:underline">Complete</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function DoctorAvailabilityPage() {
  const dispatch = useDispatch();
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const [doctorId, setDoctorId] = useState('');
  const [schedule, setSchedule] = useState<any[]>([]);
  const [form, setForm] = useState({ dayOfWeek: 1, startTime: '09:00', endTime: '17:00', breakStart: '13:00', breakEnd: '14:00', slotDurationMinutes: 30 });

  const load = async (id: string) => {
    const res = await api.get(`/schedules/${id}`);
    setSchedule(res.data.data || []);
  };

  useEffect(() => {
    api.get('/doctors/me/profile').then((r) => {
      const id = r.data.data?._id;
      setDoctorId(id);
      if (id) load(id);
    });
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.put(`/schedules/${doctorId}`, form);
    dispatch(addToast({ message: 'Schedule updated!', type: 'success' }));
    load(doctorId);
  };

  return (
    <div className="max-w-4xl space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Weekly Schedule Management</h1>
      <form onSubmit={handleSave} className="bg-white rounded-xl border border-slate-200 p-6 grid grid-cols-2 sm:grid-cols-6 gap-3 items-end">
        <select value={form.dayOfWeek} onChange={(e) => setForm({ ...form, dayOfWeek: Number(e.target.value) })} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
          {DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
        </select>
        <input type="time" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <input type="time" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <input type="time" value={form.breakStart} onChange={(e) => setForm({ ...form, breakStart: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <input type="time" value={form.breakEnd} onChange={(e) => setForm({ ...form, breakEnd: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <button type="submit" className="px-4 py-2 bg-[#0F766E] text-white text-sm font-semibold rounded-lg">Save</button>
      </form>
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-600">
            <tr><th className="px-5 py-3">Day</th><th className="px-5 py-3">Hours</th><th className="px-5 py-3">Break</th><th className="px-5 py-3">Slot</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {schedule.map((s) => (
              <tr key={s._id}>
                <td className="px-5 py-3 font-medium">{DAYS[s.dayOfWeek]}</td>
                <td className="px-5 py-3">{s.startTime} – {s.endTime}</td>
                <td className="px-5 py-3">{s.breakStart} – {s.breakEnd}</td>
                <td className="px-5 py-3">{s.slotDurationMinutes} mins</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function DoctorProfilePage() {
  const dispatch = useDispatch();
  const [form, setForm] = useState({ name: '', phone: '', qualification: '', roomNumber: '', bio: '', isAvailable: true });
  useEffect(() => {
    api.get('/doctors/me/profile').then((r) => {
      const d = r.data.data;
      setForm({ name: d.user?.name || '', phone: d.user?.phone || '', qualification: d.qualification || '', roomNumber: d.roomNumber || '', bio: d.bio || '', isAvailable: d.isAvailable });
    });
  }, []);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.put('/doctors/me/profile', form);
    dispatch(addToast({ message: 'Doctor profile updated', type: 'success' }));
  };
  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Doctor Profile</h1>
      <form onSubmit={save} className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Name" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <input value={form.qualification} onChange={(e) => setForm({ ...form, qualification: e.target.value })} placeholder="Qualification" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <input value={form.roomNumber} onChange={(e) => setForm({ ...form, roomNumber: e.target.value })} placeholder="Room Number" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <textarea rows={3} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} placeholder="Bio" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <button type="submit" className="px-5 py-2.5 bg-[#0F766E] text-white text-sm font-semibold rounded-lg">Update Profile</button>
      </form>
    </div>
  );
}
