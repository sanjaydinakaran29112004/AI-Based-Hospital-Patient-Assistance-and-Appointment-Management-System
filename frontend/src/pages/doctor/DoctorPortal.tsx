import { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useDispatch, useSelector } from 'react-redux';
import { CalendarCheck, Clock, CheckCircle2, Users } from 'lucide-react';
import api from '../../services/api';
import { getSocket } from '../../services/socket';
import { RootState, addToast } from '../../store/store';
import { MetricCard, SkeletonLoader, EmptyState, StatusBadge, ConfirmDialog } from '../../components/UI';
import {
  DateRangeKey,
  DateRangeFilter,
  ChartCard,
  AnalyticsBarChart,
  AnalyticsAreaChart,
  AnalyticsDonutChart,
} from '../../components/DashboardCharts';

export function DoctorDashboard() {
  const [range, setRange] = useState<DateRangeKey>('30d');
  const { data, isLoading } = useQuery({
    queryKey: ['doctor-dashboard'],
    queryFn: async () => (await api.get('/dashboard/stats')).data,
  });
  const { data: analyticsData, isLoading: loadingCharts } = useQuery({
    queryKey: ['doctor-analytics', range],
    queryFn: async () => (await api.get('/dashboard/analytics', { params: { range } })).data,
  });
  if (isLoading) return <SkeletonLoader rows={6} />;
  const stats = data?.stats || {};
  const recent = data?.recentAppointments || [];
  const charts = analyticsData?.charts || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-slate-900">Doctor Workspace</h1>
        <DateRangeFilter value={range} onChange={setRange} />
      </div>
      <div className="mc-stagger grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard label="Today's Appointments" value={stats.todayAppointments ?? 0} icon={CalendarCheck} />
        <MetricCard label="Confirmed" value={stats.confirmedAppointments ?? 0} icon={Clock} accent="text-[#0284C7] bg-sky-50" />
        <MetricCard label="Waiting Queue" value={stats.waitingPatients ?? 0} icon={Users} accent="text-purple-700 bg-purple-50" />
        <MetricCard label="Completed" value={stats.completedAppointments ?? 0} icon={CheckCircle2} accent="text-emerald-700 bg-emerald-50" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard title="Daily Consultation Statistics" subtitle="Total vs completed appointments" loading={loadingCharts} empty={!(charts.dailyConsultations?.length)}>
          <AnalyticsBarChart
            data={charts.dailyConsultations || []}
            xKey="period"
            bars={[
              { key: 'total', label: 'Scheduled', color: '#0284C7' },
              { key: 'completed', label: 'Completed', color: '#0F766E' },
            ]}
          />
        </ChartCard>
        <ChartCard title="Patient Visit Trends" subtitle="Consultation volume over selected range" loading={loadingCharts} empty={!(charts.weeklyVisitTrends?.length)}>
          <AnalyticsAreaChart data={charts.weeklyVisitTrends || []} xKey="period" areas={[{ key: 'completed', label: 'Completed Visits', color: '#10B981' }]} />
        </ChartCard>
        <ChartCard title="Appointment Status Distribution" subtitle="Your appointment breakdown" loading={loadingCharts} empty={!(charts.statusDistribution?.length)}>
          <AnalyticsDonutChart data={charts.statusDistribution || []} />
        </ChartCard>
        <ChartCard title="Consultation Queue History" subtitle="Queue tokens by status" loading={loadingCharts} empty={!(charts.consultationHistory?.length)}>
          <AnalyticsBarChart data={charts.consultationHistory || []} xKey="name" bars={[{ key: 'value', label: 'Queue Tokens', color: '#6366F1' }]} />
        </ChartCard>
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
  const currentUser = useSelector((s: RootState) => s.auth.user);
  const [cancelTarget, setCancelTarget] = useState<any>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [viewTarget, setViewTarget] = useState<any>(null);
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const { data: appointments = [], isLoading } = useQuery({
    queryKey: ['doctor-appointments', mode],
    queryFn: async () => (await api.get('/appointments', { params: mode === 'today' ? { date: todayStr } : {} })).data.data || [],
  });

  const updateStatus = async (id: string, status: string, reason = '') => {
    try {
      await api.patch(`/appointments/${id}/status`, { status, ...(reason && { cancellationReason: reason }) });
      dispatch(addToast({ message: `Appointment updated to ${status}`, type: 'success' }));
      qc.invalidateQueries({ queryKey: ['doctor-appointments'] });
      qc.invalidateQueries({ queryKey: ['doctor-dashboard'] });
      qc.invalidateQueries({ queryKey: ['doctor-queue'] });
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
                    {a.status === 'Pending' && (
                      <button
                        type="button"
                        title="Confirm appointment"
                        onClick={() => updateStatus(a._id, 'Confirmed')}
                        className="px-2.5 py-1 rounded-md text-xs font-semibold bg-teal-50 text-[#0F766E] hover:bg-teal-100"
                      >
                        Confirm
                      </button>
                    )}
                    {a.status === 'Confirmed' && (
                      <button
                        type="button"
                        title="Start consultation"
                        onClick={() => updateStatus(a._id, 'In Progress')}
                        className="px-2.5 py-1 rounded-md text-xs font-semibold bg-sky-50 text-[#0284C7] hover:bg-sky-100"
                      >
                        Start
                      </button>
                    )}
                    {a.status === 'Checked In' && (
                      <button
                        type="button"
                        title="Start consultation for checked-in patient"
                        onClick={() => updateStatus(a._id, 'In Progress')}
                        className="px-2.5 py-1 rounded-md text-xs font-semibold bg-sky-50 text-[#0284C7] hover:bg-sky-100"
                      >
                        Start Consultation
                      </button>
                    )}
                    {a.status === 'Waiting' && (
                      <button
                        type="button"
                        title="Call waiting patient into consultation"
                        onClick={() => updateStatus(a._id, 'In Progress')}
                        className="px-2.5 py-1 rounded-md text-xs font-semibold bg-sky-50 text-[#0284C7] hover:bg-sky-100"
                      >
                        Start
                      </button>
                    )}
                    {a.status === 'In Progress' && (
                      <button
                        type="button"
                        title="Complete consultation and issue invoice"
                        onClick={() => updateStatus(a._id, 'Completed')}
                        className="px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                      >
                        Complete
                      </button>
                    )}
                    {['Pending', 'Confirmed', 'Waiting'].includes(a.status) && (
                      <button
                        type="button"
                        title="Cancel appointment"
                        onClick={() => setCancelTarget(a)}
                        className="px-2.5 py-1 rounded-md text-xs font-semibold bg-rose-50 text-rose-600 hover:bg-rose-100"
                      >
                        Cancel
                      </button>
                    )}
                    {['Completed', 'Cancelled', 'No Show'].includes(a.status) && (
                      <button
                        type="button"
                        title="View read-only appointment details"
                        onClick={() => setViewTarget(a)}
                        className="px-2.5 py-1 rounded-md text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200"
                      >
                        View Details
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

      <ConfirmDialog
        open={Boolean(viewTarget)}
        title={`Appointment Details — ${viewTarget?.appointmentRefId || ''}`}
        message="Read-only appointment summary"
        confirmLabel="Close"
        onConfirm={() => setViewTarget(null)}
        onCancel={() => setViewTarget(null)}
      >
        {viewTarget && (
          <div className="space-y-2 text-xs text-slate-700 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
            <div className="flex justify-between gap-3">
              <span className="text-slate-500">Appointment ID:</span>
              <strong className="text-slate-900">{viewTarget.appointmentRefId}</strong>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-500">Patient Name:</span>
              <strong className="text-slate-900">{viewTarget.patient?.user?.name || 'Patient'}</strong>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-500">Doctor Name:</span>
              <strong className="text-slate-900">Dr. {viewTarget.doctor?.user?.name || currentUser?.name || ''}</strong>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-500">Date & Time:</span>
              <strong className="text-slate-900">{viewTarget.appointmentDate} • {viewTarget.timeSlot}</strong>
            </div>
            <div className="flex justify-between items-center gap-3">
              <span className="text-slate-500">Status:</span>
              <StatusBadge status={viewTarget.status} />
            </div>
            <div className="pt-1 border-t border-slate-200">
              <span className="text-slate-500 block mb-0.5">Reason for Visit:</span>
              <p className="text-slate-800">{viewTarget.reasonForVisit}</p>
            </div>
            {viewTarget.cancellationReason && (
              <div className="pt-1 border-t border-slate-200">
                <span className="text-rose-600 block mb-0.5">Cancellation Reason:</span>
                <p className="text-slate-800">{viewTarget.cancellationReason}</p>
              </div>
            )}
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}

export function DoctorQueuePage() {
  const dispatch = useDispatch();
  const qc = useQueryClient();
  const [viewToken, setViewToken] = useState<any>(null);
  const { data: tokens = [], isLoading } = useQuery({
    queryKey: ['doctor-queue'],
    queryFn: async () => (await api.get('/queue')).data.data || [],
  });

  useEffect(() => {
    const socket = getSocket();
    const refresh = () => qc.invalidateQueries({ queryKey: ['doctor-queue'] });
    socket.on('queue:updated', refresh);
    return () => { socket.off('queue:updated', refresh); };
  }, [qc]);

  const advance = async (id: string, status: string) => {
    try {
      await api.patch(`/queue/${id}/status`, { status });
      dispatch(addToast({ message: `Queue updated to ${status}`, type: 'success' }));
      qc.invalidateQueries({ queryKey: ['doctor-queue'] });
      qc.invalidateQueries({ queryKey: ['doctor-appointments'] });
      qc.invalidateQueries({ queryKey: ['doctor-dashboard'] });
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Queue update failed', type: 'error' }));
    }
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
                  <td className="px-5 py-3 text-right space-x-2 whitespace-nowrap">
                    {t.status === 'Waiting' && (
                      <>
                        <button
                          type="button"
                          title="Call patient into consultation"
                          onClick={() => advance(t._id, 'In Progress')}
                          className="px-2.5 py-1 rounded-md text-xs font-semibold bg-sky-50 text-[#0284C7] hover:bg-sky-100"
                        >
                          Call Next
                        </button>
                        <button
                          type="button"
                          title="Cancel queue token"
                          onClick={() => advance(t._id, 'Cancelled')}
                          className="px-2.5 py-1 rounded-md text-xs font-semibold bg-rose-50 text-rose-600 hover:bg-rose-100"
                        >
                          Cancel
                        </button>
                      </>
                    )}
                    {t.status === 'In Progress' && (
                      <button
                        type="button"
                        title="Complete consultation and issue invoice"
                        onClick={() => advance(t._id, 'Completed')}
                        className="px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                      >
                        Complete
                      </button>
                    )}
                    {['Completed', 'Cancelled'].includes(t.status) && (
                      <button
                        type="button"
                        title="View queue token details"
                        onClick={() => setViewToken(t)}
                        className="px-2.5 py-1 rounded-md text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200"
                      >
                        View Details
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
        open={Boolean(viewToken)}
        title={`Queue Token — ${viewToken?.tokenNumber || ''}`}
        message="Read-only queue record"
        confirmLabel="Close"
        onConfirm={() => setViewToken(null)}
        onCancel={() => setViewToken(null)}
      >
        {viewToken && (
          <div className="space-y-2 text-xs text-slate-700 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
            <div className="flex justify-between gap-3">
              <span className="text-slate-500">Token Number:</span>
              <strong className="text-[#0F766E]">{viewToken.tokenNumber}</strong>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-500">Patient Name:</span>
              <strong className="text-slate-900">{viewToken.patient?.user?.name || 'Patient'}</strong>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-500">Appointment Ref:</span>
              <strong className="text-slate-900">{viewToken.appointment?.appointmentRefId || 'N/A'}</strong>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-500">Queue Date & Slot:</span>
              <strong className="text-slate-900">{viewToken.queueDate} • {viewToken.appointment?.timeSlot || ''}</strong>
            </div>
            <div className="flex justify-between items-center gap-3">
              <span className="text-slate-500">Status:</span>
              <StatusBadge status={viewToken.status} />
            </div>
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}

export function DoctorAvailabilityPage() {
  const dispatch = useDispatch();
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const [doctorId, setDoctorId] = useState('');
  const [schedule, setSchedule] = useState<any[]>([]);
  const [exceptions, setExceptions] = useState<any[]>([]);
  const [form, setForm] = useState({
    dayOfWeek: 1,
    startTime: '09:00',
    endTime: '17:00',
    breakStart: '13:00',
    breakEnd: '14:00',
    slotDurationMinutes: 30,
    isActive: true,
  });
  const [excForm, setExcForm] = useState({ date: '', reason: 'Leave / Unavailable' });

  const load = async (id: string) => {
    const [schedRes, excRes] = await Promise.all([
      api.get(`/schedules/${id}`),
      api.get(`/schedules/${id}/exceptions`),
    ]);
    setSchedule(schedRes.data.data || []);
    setExceptions(excRes.data.data || []);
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
    try {
      await api.put(`/schedules/${doctorId}`, form);
      dispatch(addToast({ message: 'Schedule updated!', type: 'success' }));
      load(doctorId);
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to update schedule', type: 'error' }));
    }
  };

  const handleAddException = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!excForm.date) return;
    try {
      await api.post(`/schedules/${doctorId}/exceptions`, { ...excForm, isFullDayOff: true });
      dispatch(addToast({ message: 'Unavailable date added', type: 'success' }));
      setExcForm({ date: '', reason: 'Leave / Unavailable' });
      load(doctorId);
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to add unavailable date', type: 'error' }));
    }
  };

  const handleRemoveException = async (exceptionId: string) => {
    try {
      await api.delete(`/schedules/${doctorId}/exceptions/${exceptionId}`);
      dispatch(addToast({ message: 'Unavailable date removed', type: 'success' }));
      load(doctorId);
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to remove date', type: 'error' }));
    }
  };

  return (
    <div className="max-w-5xl space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Weekly Schedule & Leave Management</h1>
      <form onSubmit={handleSave} className="bg-white rounded-xl border border-slate-200 p-6 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 items-end">
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Day</label>
          <select value={form.dayOfWeek} onChange={(e) => setForm({ ...form, dayOfWeek: Number(e.target.value) })} className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white">
            {DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Start</label>
          <input type="time" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg" />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">End</label>
          <input type="time" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg" />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Break Start</label>
          <input type="time" value={form.breakStart} onChange={(e) => setForm({ ...form, breakStart: e.target.value })} className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg" />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Break End</label>
          <input type="time" value={form.breakEnd} onChange={(e) => setForm({ ...form, breakEnd: e.target.value })} className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg" />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Duration</label>
          <select value={form.slotDurationMinutes} onChange={(e) => setForm({ ...form, slotDurationMinutes: Number(e.target.value) })} className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white">
            {[15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{m}m</option>)}
          </select>
        </div>
        <label className="flex items-center gap-2 text-xs font-medium text-slate-700 pb-2">
          <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
          Active
        </label>
        <button type="submit" className="px-4 py-2 bg-[#0F766E] text-white text-sm font-semibold rounded-lg">Save</button>
      </form>
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-600">
            <tr><th className="px-5 py-3">Day</th><th className="px-5 py-3">Hours</th><th className="px-5 py-3">Break</th><th className="px-5 py-3">Slot</th><th className="px-5 py-3">Status</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {schedule.map((s) => (
              <tr key={s._id}>
                <td className="px-5 py-3 font-medium">{DAYS[s.dayOfWeek]}</td>
                <td className="px-5 py-3">{s.startTime} – {s.endTime}</td>
                <td className="px-5 py-3">{s.breakStart} – {s.breakEnd}</td>
                <td className="px-5 py-3">{s.slotDurationMinutes} mins</td>
                <td className="px-5 py-3"><StatusBadge status={s.isActive ? 'Active' : 'Inactive'} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <h2 className="font-semibold text-slate-900">Unavailable Dates / Leave Exceptions</h2>
        <form onSubmit={handleAddException} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input type="date" required min={new Date().toISOString().slice(0, 10)} value={excForm.date} onChange={(e) => setExcForm({ ...excForm, date: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          <input required value={excForm.reason} onChange={(e) => setExcForm({ ...excForm, reason: e.target.value })} placeholder="Reason (e.g. Conference, Leave)" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          <button type="submit" className="px-4 py-2 bg-[#0F766E] text-white text-sm font-semibold rounded-lg">Mark Unavailable</button>
        </form>
        {exceptions.length === 0 ? (
          <p className="text-xs text-slate-500">No unavailable dates configured.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {exceptions.map((ex) => (
              <div key={ex._id} className="py-2.5 flex items-center justify-between text-sm">
                <span><strong>{ex.date}</strong> — {ex.reason}</span>
                <button onClick={() => handleRemoveException(ex._id)} className="text-xs font-semibold text-rose-600 hover:underline">Remove</button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function DoctorProfilePage() {
  const dispatch = useDispatch();
  const [profileMissing, setProfileMissing] = useState(false);
  const [branches, setBranches] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [completeForm, setCompleteForm] = useState({
    branch: '',
    department: '',
    specialization: '',
    qualification: '',
    experienceYears: '5',
    consultationFee: '90',
    roomNumber: 'Room 201',
    bio: '',
  });
  const [form, setForm] = useState({ name: '', phone: '', qualification: '', roomNumber: '', bio: '', isAvailable: true });

  const loadProfile = () => {
    api.get('/doctors/me/profile')
      .then((r) => {
        const d = r.data.data;
        setProfileMissing(false);
        setForm({ name: d.user?.name || '', phone: d.user?.phone || '', qualification: d.qualification || '', roomNumber: d.roomNumber || '', bio: d.bio || '', isAvailable: d.isAvailable });
      })
      .catch((err) => {
        if (err.response?.status === 404) {
          setProfileMissing(true);
          api.get('/branches').then((r) => setBranches(r.data.data || []));
          api.get('/departments').then((r) => setDepartments(r.data.data || []));
        }
      });
  };

  useEffect(() => {
    loadProfile();
  }, []);

  const completeProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/doctors/me/complete-profile', {
        ...completeForm,
        experienceYears: Number(completeForm.experienceYears || 5),
        consultationFee: Number(completeForm.consultationFee || 90),
      });
      dispatch(addToast({ message: 'Doctor profile completed!', type: 'success' }));
      loadProfile();
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to complete profile', type: 'error' }));
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.put('/doctors/me/profile', form);
      dispatch(addToast({ message: 'Doctor profile updated', type: 'success' }));
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to update profile', type: 'error' }));
    }
  };

  if (profileMissing) {
    return (
      <div className="max-w-2xl space-y-6">
        <h1 className="text-2xl font-bold text-slate-900">Complete Your Doctor Profile</h1>
        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
          Your doctor login is active, but your clinical profile is incomplete. Please complete the fields below to appear in Doctor Management and Appointment Booking.
        </p>
        <form onSubmit={completeProfile} className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <select required value={completeForm.branch} onChange={(e) => setCompleteForm({ ...completeForm, branch: e.target.value, department: '' })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              <option value="">-- Select Branch * --</option>
              {branches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
            </select>
            <select required value={completeForm.department} onChange={(e) => setCompleteForm({ ...completeForm, department: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              <option value="">-- Select Department * --</option>
              {departments
                .filter((d) => !completeForm.branch || !d.branches?.length || d.branches.some((b: any) => (b?._id || b) === completeForm.branch))
                .map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <input required minLength={2} value={completeForm.specialization} onChange={(e) => setCompleteForm({ ...completeForm, specialization: e.target.value })} placeholder="Specialization * (e.g. Cardiology)" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <input required minLength={2} value={completeForm.qualification} onChange={(e) => setCompleteForm({ ...completeForm, qualification: e.target.value })} placeholder="Qualification * (e.g. MBBS, MD)" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <input type="number" min={0} value={completeForm.experienceYears} onChange={(e) => setCompleteForm({ ...completeForm, experienceYears: e.target.value })} placeholder="Experience (years)" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <input type="number" min={0} value={completeForm.consultationFee} onChange={(e) => setCompleteForm({ ...completeForm, consultationFee: e.target.value })} placeholder="Consultation Fee ($)" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <input value={completeForm.roomNumber} onChange={(e) => setCompleteForm({ ...completeForm, roomNumber: e.target.value })} placeholder="Room Number" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <textarea rows={3} value={completeForm.bio} onChange={(e) => setCompleteForm({ ...completeForm, bio: e.target.value })} placeholder="Bio (optional)" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          <button type="submit" className="px-5 py-2.5 bg-[#0F766E] text-white text-sm font-semibold rounded-lg">Complete Doctor Profile</button>
        </form>
      </div>
    );
  }

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Doctor Profile</h1>
      <form onSubmit={save} className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Name" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="Phone" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <input value={form.qualification} onChange={(e) => setForm({ ...form, qualification: e.target.value })} placeholder="Qualification" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          <input value={form.roomNumber} onChange={(e) => setForm({ ...form, roomNumber: e.target.value })} placeholder="Room Number" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        </div>
        <textarea rows={3} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} placeholder="Bio" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
          <input type="checkbox" checked={form.isAvailable} onChange={(e) => setForm({ ...form, isAvailable: e.target.checked })} />
          Available for online & walk-in bookings
        </label>
        <button type="submit" className="px-5 py-2.5 bg-[#0F766E] text-white text-sm font-semibold rounded-lg">Update Profile</button>
      </form>
    </div>
  );
}
