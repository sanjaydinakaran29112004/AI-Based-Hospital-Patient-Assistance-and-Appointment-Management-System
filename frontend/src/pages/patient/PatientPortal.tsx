import { useState, useEffect } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useDispatch } from 'react-redux';
import { CalendarCheck, CheckCircle2, Bell, CalendarPlus, Clock, CreditCard, Trash2 } from 'lucide-react';
import api from '../../services/api';
import { getSocket } from '../../services/socket';
import { addToast } from '../../store/store';
import { MetricCard, SkeletonLoader, EmptyState, StatusBadge, ConfirmDialog } from '../../components/UI';
import {
  DateRangeKey,
  DateRangeFilter,
  ChartCard,
  AnalyticsBarChart,
  AnalyticsLineChart,
  AnalyticsDonutChart,
} from '../../components/DashboardCharts';

export function PatientDashboard() {
  const [range, setRange] = useState<DateRangeKey>('30d');
  const { data, isLoading } = useQuery({
    queryKey: ['patient-dashboard'],
    queryFn: async () => (await api.get('/dashboard/stats')).data,
  });
  const { data: analyticsData, isLoading: loadingCharts } = useQuery({
    queryKey: ['patient-analytics', range],
    queryFn: async () => (await api.get('/dashboard/analytics', { params: { range } })).data,
  });

  if (isLoading) return <SkeletonLoader rows={6} />;
  const stats = data?.stats || {};
  const recent = data?.recentAppointments || [];
  const charts = analyticsData?.charts || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Patient Dashboard</h1>
          <p className="text-sm text-slate-500">Manage your appointments, live queue tokens, and invoices</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <DateRangeFilter value={range} onChange={setRange} />
          <Link to="/patient/book-appointment" className="px-4 py-2 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-semibold inline-flex items-center gap-2">
            <CalendarPlus className="w-4 h-4" /> Book Appointment
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <MetricCard label="Upcoming Appointments" value={stats.upcomingAppointments ?? 0} icon={CalendarCheck} />
        <MetricCard label="Completed Visits" value={stats.completedAppointments ?? 0} icon={CheckCircle2} accent="text-emerald-700 bg-emerald-50" />
        <MetricCard label="Unread Notifications" value={stats.unreadNotifications ?? 0} icon={Bell} accent="text-amber-700 bg-amber-50" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard title="Appointment History Timeline" subtitle="Your scheduled vs completed visits" loading={loadingCharts} empty={!(charts.appointmentTimeline?.length)}>
          <AnalyticsLineChart
            data={charts.appointmentTimeline || []}
            xKey="period"
            lines={[
              { key: 'appointments', label: 'Booked', color: '#0284C7' },
              { key: 'completed', label: 'Completed', color: '#0F766E' },
            ]}
          />
        </ChartCard>
        <ChartCard title="Appointment Status Overview" subtitle="Current breakdown of your appointments" loading={loadingCharts} empty={!(charts.upcomingOverview?.length)}>
          <AnalyticsDonutChart data={charts.upcomingOverview || []} />
        </ChartCard>
        <ChartCard title="Visit History by Department" subtitle="Departments you have visited" loading={loadingCharts} empty={!(charts.visitHistory?.length)}>
          <AnalyticsBarChart data={charts.visitHistory || []} xKey="name" bars={[{ key: 'visits', label: 'Visits', color: '#0F766E' }]} />
        </ChartCard>
        <ChartCard title="Personal Billing Summary" subtitle="Invoice totals by payment status ($)" loading={loadingCharts} empty={!(charts.billingSummary?.length)}>
          <AnalyticsBarChart data={charts.billingSummary || []} xKey="name" bars={[{ key: 'amount', label: 'Amount ($)', color: '#10B981' }]} />
        </ChartCard>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex justify-between items-center">
          <h2 className="font-semibold text-slate-900">Recent Appointments</h2>
          <Link to="/patient/appointments" className="text-xs font-semibold text-[#0F766E] hover:underline">View All</Link>
        </div>
        {recent.length === 0 ? (
          <div className="p-6 text-sm text-slate-500 text-center">No appointments yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-600">
                <tr>
                  <th className="px-5 py-3">Ref ID</th>
                  <th className="px-5 py-3">Doctor</th>
                  <th className="px-5 py-3">Branch</th>
                  <th className="px-5 py-3">Date & Slot</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recent.map((a: any) => (
                  <tr key={a._id}>
                    <td className="px-5 py-3 font-medium">{a.appointmentRefId}</td>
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
    </div>
  );
}

export function BookAppointmentPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const [branchId, setBranchId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [doctorId, setDoctorId] = useState(params.get('doctorId') || '');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [slot, setSlot] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { data: branches = [] } = useQuery({ queryKey: ['branches'], queryFn: async () => (await api.get('/branches')).data.data || [] });
  const { data: departments = [] } = useQuery({ queryKey: ['departments'], queryFn: async () => (await api.get('/departments')).data.data || [] });
  const { data: doctors = [], isFetching: loadingDoctors } = useQuery({
    queryKey: ['book-doctors', branchId, departmentId],
    refetchOnMount: 'always',
    queryFn: async () => (await api.get('/doctors', { params: { branch: branchId, department: departmentId } })).data.data || [],
  });
  const { data: slotData, isFetching: loadingSlots } = useQuery({
    queryKey: ['slots', doctorId, date],
    enabled: Boolean(doctorId && date),
    queryFn: async () => (await api.get(`/schedules/${doctorId}/slots`, { params: { date } })).data,
  });

  useEffect(() => {
    if (!doctorId && doctors.length > 0) setDoctorId(doctors[0]._id);
  }, [doctors, doctorId]);

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slot) return dispatch(addToast({ message: 'Select an available time slot.', type: 'error' }));
    setSubmitting(true);
    try {
      await api.post('/appointments', { doctorId, appointmentDate: date, timeSlot: slot, reasonForVisit: reason });
      dispatch(addToast({ message: 'Appointment booked successfully!', type: 'success' }));
      navigate('/patient/appointments');
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Booking failed.', type: 'error' }));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Book an Appointment</h1>
      <form onSubmit={handleBook} className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">1. Filter by Branch</label>
            <select value={branchId} onChange={(e) => { setBranchId(e.target.value); setDoctorId(''); }} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              <option value="">All Branches</option>
              {branches.map((b: any) => <option key={b._id} value={b._id}>{b.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">2. Filter by Department</label>
            <select value={departmentId} onChange={(e) => { setDepartmentId(e.target.value); setDoctorId(''); }} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              <option value="">All Departments</option>
              {departments.map((d: any) => <option key={d._id} value={d._id}>{d.name}</option>)}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">3. Select Doctor</label>
          <select required value={doctorId} onChange={(e) => { setDoctorId(e.target.value); setSlot(''); }} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
            <option value="">{loadingDoctors ? 'Loading doctors...' : '-- Choose Specialist --'}</option>
            {doctors.map((d: any) => (
              <option key={d._id} value={d._id}>Dr. {d.user?.name} ({d.department?.name} • {d.branch?.code} • ${d.consultationFee})</option>
            ))}
          </select>
          {!loadingDoctors && doctors.length === 0 && (
            <p className="mt-1 text-xs text-amber-700">No active doctors found for the selected branch/department.</p>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">4. Select Date</label>
          <input type="date" required min={new Date().toISOString().slice(0, 10)} value={date} onChange={(e) => { setDate(e.target.value); setSlot(''); }} className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-2">5. Select Time Slot</label>
          {loadingSlots ? <p className="text-sm text-slate-500">Loading slots...</p> : !(slotData?.slots?.length) ? (
            <p className="text-sm text-amber-700 bg-amber-50 p-3 rounded-lg border border-amber-200">{slotData?.message || 'No slots available.'}</p>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
              {slotData.slots.map((s: any) => (
                <button
                  key={s.time}
                  type="button"
                  disabled={!s.available}
                  onClick={() => setSlot(s.time)}
                  className={`py-2 px-3 rounded-lg text-sm font-medium border ${
                    !s.available ? 'bg-slate-100 text-slate-400 line-through cursor-not-allowed' : slot === s.time ? 'bg-[#0F766E] text-white border-[#0F766E]' : 'bg-white border-slate-300 hover:border-[#0F766E]'
                  }`}
                >
                  {s.time}
                </button>
              ))}
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">6. Reason for Visit</label>
          <textarea rows={3} required minLength={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Administrative reason for consultation..." className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        </div>

        <button type="submit" disabled={submitting || !slot} className="px-6 py-2.5 bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white text-sm font-semibold rounded-lg">
          {submitting ? 'Booking...' : 'Confirm Appointment'}
        </button>
      </form>
    </div>
  );
}

export function MyAppointmentsPage() {
  const dispatch = useDispatch();
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('All');
  const [cancelTarget, setCancelTarget] = useState<any>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [rescheduleTarget, setRescheduleTarget] = useState<any>(null);
  const [newDate, setNewDate] = useState('');
  const [newSlot, setNewSlot] = useState('');
  const [rescheduleReason, setRescheduleReason] = useState('');
  const [viewTarget, setViewTarget] = useState<any>(null);
  const [deleteAllOpen, setDeleteAllOpen] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);

  const { data: appointments = [], isLoading } = useQuery({
    queryKey: ['my-appointments', statusFilter],
    queryFn: async () => (await api.get('/appointments', { params: statusFilter !== 'All' ? { status: statusFilter } : {} })).data.data || [],
  });

  const { data: rescheduleSlots, isFetching: loadingRescheduleSlots } = useQuery({
    queryKey: ['reschedule-slots', rescheduleTarget?.doctor?._id, newDate],
    enabled: Boolean(rescheduleTarget?.doctor?._id && newDate),
    queryFn: async () => (await api.get(`/schedules/${rescheduleTarget.doctor._id}/slots`, { params: { date: newDate } })).data,
  });

  const handleCancel = async () => {
    if (!cancelReason.trim()) return dispatch(addToast({ message: 'Cancellation reason required.', type: 'error' }));
    try {
      await api.patch(`/appointments/${cancelTarget._id}/status`, { status: 'Cancelled', cancellationReason: cancelReason });
      dispatch(addToast({ message: 'Appointment cancelled', type: 'success' }));
      setCancelTarget(null);
      setCancelReason('');
      qc.invalidateQueries({ queryKey: ['my-appointments'] });
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to cancel', type: 'error' }));
    }
  };

  const handleReschedule = async () => {
    if (!newDate || !newSlot) return dispatch(addToast({ message: 'Select a new date and time slot.', type: 'error' }));
    try {
      await api.patch(`/appointments/${rescheduleTarget._id}/reschedule`, {
        appointmentDate: newDate,
        timeSlot: newSlot,
        ...(rescheduleReason.trim() && { reason: rescheduleReason.trim() }),
      });
      dispatch(addToast({ message: 'Appointment rescheduled successfully!', type: 'success' }));
      setRescheduleTarget(null);
      setNewDate('');
      setNewSlot('');
      setRescheduleReason('');
      qc.invalidateQueries({ queryKey: ['my-appointments'] });
      qc.invalidateQueries({ queryKey: ['patient-dashboard'] });
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to reschedule', type: 'error' }));
    }
  };

  const handleDeleteAll = async () => {
    setDeletingAll(true);
    try {
      const res = await api.delete('/appointments/my-history');
      dispatch(addToast({ message: res.data?.message || 'Appointment history cleared', type: 'success' }));
      setDeleteAllOpen(false);
      qc.invalidateQueries({ queryKey: ['my-appointments'] });
      qc.invalidateQueries({ queryKey: ['patient-dashboard'] });
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to clear appointment history', type: 'error' }));
    } finally {
      setDeletingAll(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-slate-900">My Appointments</h1>
        <div className="flex flex-wrap items-center gap-3">
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
            {['All', 'Pending', 'Confirmed', 'Checked In', 'Waiting', 'In Progress', 'Completed', 'Cancelled', 'No Show'].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <button
            type="button"
            disabled={isLoading || deletingAll || (appointments.length === 0 && statusFilter === 'All')}
            onClick={() => setDeleteAllOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-semibold bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed text-white transition-colors"
          >
            <Trash2 className="w-4 h-4" />
            <span>Delete All</span>
          </button>
        </div>
      </div>

      {isLoading ? <SkeletonLoader /> : appointments.length === 0 ? <EmptyState title="No appointments found" /> : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600">
              <tr>
                <th className="px-5 py-3">Ref ID</th>
                <th className="px-5 py-3">Doctor</th>
                <th className="px-5 py-3">Branch</th>
                <th className="px-5 py-3">Date & Slot</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {appointments.map((a: any) => (
                <tr key={a._id}>
                  <td className="px-5 py-3 font-medium">{a.appointmentRefId}</td>
                  <td className="px-5 py-3">Dr. {a.doctor?.user?.name}</td>
                  <td className="px-5 py-3">{a.branch?.name}</td>
                  <td className="px-5 py-3">{a.appointmentDate} • {a.timeSlot}</td>
                  <td className="px-5 py-3"><StatusBadge status={a.status} /></td>
                  <td className="px-5 py-3 text-right space-x-2 whitespace-nowrap">
                    {['Pending', 'Confirmed'].includes(a.status) ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setRescheduleTarget(a);
                            setNewDate(a.appointmentDate);
                            setNewSlot('');
                          }}
                          className="px-2.5 py-1 rounded-md text-xs font-semibold bg-teal-50 text-[#0F766E] hover:bg-teal-100"
                        >
                          Reschedule
                        </button>
                        <button
                          type="button"
                          onClick={() => setCancelTarget(a)}
                          className="px-2.5 py-1 rounded-md text-xs font-semibold bg-rose-50 text-rose-600 hover:bg-rose-100"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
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
        onConfirm={handleCancel}
        onCancel={() => { setCancelTarget(null); setCancelReason(''); }}
      >
        <textarea rows={3} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Cancellation reason..." className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(rescheduleTarget)}
        title="Reschedule Appointment"
        message={`Move ${rescheduleTarget?.appointmentRefId} with Dr. ${rescheduleTarget?.doctor?.user?.name || ''}`}
        confirmLabel="Confirm Reschedule"
        onConfirm={handleReschedule}
        onCancel={() => { setRescheduleTarget(null); setNewDate(''); setNewSlot(''); setRescheduleReason(''); }}
      >
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">New Date</label>
            <input
              type="date"
              min={new Date().toISOString().slice(0, 10)}
              value={newDate}
              onChange={(e) => { setNewDate(e.target.value); setNewSlot(''); }}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Available Time Slots</label>
            {loadingRescheduleSlots ? (
              <p className="text-xs text-slate-500">Loading slots...</p>
            ) : !(rescheduleSlots?.slots?.length) ? (
              <p className="text-xs text-amber-700 bg-amber-50 p-2 rounded border border-amber-200">{rescheduleSlots?.message || 'No open slots.'}</p>
            ) : (
              <div className="grid grid-cols-4 gap-1.5 max-h-36 overflow-y-auto">
                {rescheduleSlots.slots.map((s: any) => (
                  <button
                    key={s.time}
                    type="button"
                    disabled={!s.available}
                    onClick={() => setNewSlot(s.time)}
                    className={`py-1.5 px-2 rounded text-xs font-medium border ${
                      !s.available ? 'bg-slate-100 text-slate-400 line-through cursor-not-allowed' : newSlot === s.time ? 'bg-[#0F766E] text-white border-[#0F766E]' : 'bg-white border-slate-300 hover:border-[#0F766E]'
                    }`}
                  >
                    {s.time}
                  </button>
                ))}
              </div>
            )}
          </div>
          <input
            value={rescheduleReason}
            onChange={(e) => setRescheduleReason(e.target.value)}
            placeholder="Reason for rescheduling (optional)"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(viewTarget)}
        title={`Appointment Details — ${viewTarget?.appointmentRefId || ''}`}
        message="Appointment summary"
        confirmLabel="Close"
        onConfirm={() => setViewTarget(null)}
        onCancel={() => setViewTarget(null)}
      >
        {viewTarget && (
          <div className="space-y-2 text-xs text-slate-700 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
            <div className="flex justify-between gap-3"><span className="text-slate-500">Doctor:</span><strong>Dr. {viewTarget.doctor?.user?.name}</strong></div>
            <div className="flex justify-between gap-3"><span className="text-slate-500">Branch:</span><strong>{viewTarget.branch?.name}</strong></div>
            <div className="flex justify-between gap-3"><span className="text-slate-500">Date & Slot:</span><strong>{viewTarget.appointmentDate} • {viewTarget.timeSlot}</strong></div>
            <div className="flex justify-between items-center gap-3"><span className="text-slate-500">Status:</span><StatusBadge status={viewTarget.status} /></div>
            <div className="pt-1 border-t border-slate-200"><span className="text-slate-500 block">Reason:</span><p>{viewTarget.reasonForVisit}</p></div>
            {viewTarget.cancellationReason && (
              <div className="pt-1 border-t border-slate-200"><span className="text-rose-600 block">Cancellation Reason:</span><p>{viewTarget.cancellationReason}</p></div>
            )}
          </div>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={deleteAllOpen}
        title="Delete All Appointment History?"
        message="Are you sure you want to remove all your appointments from your appointment history? This action cannot be undone from your patient portal."
        confirmLabel={deletingAll ? 'Deleting...' : 'Delete All'}
        danger
        onConfirm={handleDeleteAll}
        onCancel={() => !deletingAll && setDeleteAllOpen(false)}
      />
    </div>
  );
}

export function PatientQueuePage() {
  const qc = useQueryClient();
  const { data: tokens = [], isLoading } = useQuery({
    queryKey: ['patient-queue'],
    queryFn: async () => (await api.get('/queue')).data.data || [],
  });
  useEffect(() => {
    const socket = getSocket();
    const refresh = () => qc.invalidateQueries({ queryKey: ['patient-queue'] });
    socket.on('queue:updated', refresh);
    return () => { socket.off('queue:updated', refresh); };
  }, [qc]);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2"><Clock className="w-6 h-6 text-[#0F766E]" /> Live Queue Status</h1>
      {isLoading ? <SkeletonLoader /> : tokens.length === 0 ? <EmptyState title="No active queue tokens today" description="Your token appears here after reception check-in." /> : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {tokens.map((t: any) => (
            <div key={t._id} className="bg-white rounded-xl border border-slate-200 p-5 flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-500">{t.branch?.name} • {t.appointment?.appointmentRefId}</p>
                <p className="text-2xl font-bold text-[#0F766E] mt-1">{t.tokenNumber}</p>
                <p className="text-xs text-slate-600 mt-1">Dr. {t.doctor?.user?.name} • Est. Wait: {t.estimatedWaitMinutes} mins</p>
              </div>
              <StatusBadge status={t.status} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function PatientInvoicesPage() {
  const dispatch = useDispatch();
  const [receipt, setReceipt] = useState<any>(null);
  const { data: invoices = [], isLoading } = useQuery({
    queryKey: ['patient-invoices'],
    queryFn: async () => (await api.get('/billing/invoices')).data.data || [],
  });

  const viewReceipt = async (id: string) => {
    try {
      const res = await api.get(`/billing/invoices/${id}`);
      setReceipt(res.data.data);
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to load receipt', type: 'error' }));
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2"><CreditCard className="w-6 h-6 text-[#0F766E]" /> My Invoices</h1>
      {isLoading ? <SkeletonLoader /> : invoices.length === 0 ? <EmptyState title="No invoices found" /> : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600">
              <tr>
                <th className="px-5 py-3">Invoice #</th>
                <th className="px-5 py-3">Appointment</th>
                <th className="px-5 py-3">Amount</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Billing Desk</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoices.map((inv: any) => (
                <tr key={inv._id}>
                  <td className="px-5 py-3 font-medium">{inv.invoiceNumber}</td>
                  <td className="px-5 py-3">{inv.appointment?.appointmentRefId}</td>
                  <td className="px-5 py-3 font-semibold">${inv.totalAmount}</td>
                  <td className="px-5 py-3"><StatusBadge status={inv.paymentStatus} /></td>
                  <td className="px-5 py-3 text-right text-xs text-slate-500">
                    {inv.paymentStatus === 'Paid' ? (
                      <button onClick={() => viewReceipt(inv._id)} className="font-semibold text-[#0284C7] hover:underline">View Receipt</button>
                    ) : 'Pay at Reception Desk'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <ConfirmDialog
        open={Boolean(receipt)}
        title={`Receipt — ${receipt?.invoiceNumber || ''}`}
        message={`Total: $${receipt?.totalAmount || 0} (${receipt?.paymentStatus || ''})`}
        confirmLabel="Close"
        onConfirm={() => setReceipt(null)}
        onCancel={() => setReceipt(null)}
      >
        <div className="space-y-1.5 text-xs text-slate-600">
          {(receipt?.payments || []).map((p: any) => (
            <div key={p._id} className="p-2 rounded bg-slate-50 border border-slate-200">
              Ref: <strong>{p.transactionRef}</strong> • {p.method} • ${p.amount}
            </div>
          ))}
        </div>
      </ConfirmDialog>
    </div>
  );
}

export function PatientProfilePage() {
  const dispatch = useDispatch();
  const [form, setForm] = useState<any>({
    name: '',
    email: '',
    phone: '',
    dateOfBirth: '',
    gender: 'Prefer not to say',
    bloodGroup: 'Unknown',
    address: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
    allergies: '',
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/patients/me').then((r) => {
      const p = r.data.data;
      setForm({
        name: p.user?.name || '',
        email: p.user?.email || '',
        phone: p.user?.phone || '',
        dateOfBirth: p.dateOfBirth ? String(p.dateOfBirth).slice(0, 10) : '',
        gender: p.gender || 'Prefer not to say',
        bloodGroup: p.bloodGroup || 'Unknown',
        address: p.address || '',
        emergencyContactName: p.emergencyContactName || '',
        emergencyContactPhone: p.emergencyContactPhone || '',
        allergies: p.allergies || '',
      });
    }).finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.put('/patients/me', form);
      dispatch(addToast({ message: 'Profile updated!', type: 'success' }));
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to update profile', type: 'error' }));
    }
  };

  if (loading) return <SkeletonLoader />;
  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">My Profile</h1>
      <form onSubmit={handleSave} className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Full Name" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          <input disabled value={form.email} className="w-full px-3 py-2 text-sm border border-slate-200 bg-slate-50 rounded-lg text-slate-500" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="Phone" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          <input type="date" value={form.dateOfBirth} onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
            {['Prefer not to say', 'Male', 'Female', 'Other'].map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <select value={form.bloodGroup} onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
            {['Unknown', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((b) => <option key={b} value={b}>Blood Group: {b}</option>)}
          </select>
          <input value={form.allergies} onChange={(e) => setForm({ ...form, allergies: e.target.value })} placeholder="Allergies" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        </div>
        <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Address" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <input value={form.emergencyContactName} onChange={(e) => setForm({ ...form, emergencyContactName: e.target.value })} placeholder="Emergency Contact Name" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          <input value={form.emergencyContactPhone} onChange={(e) => setForm({ ...form, emergencyContactPhone: e.target.value })} placeholder="Emergency Contact Phone" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        </div>
        <button type="submit" className="px-5 py-2.5 bg-[#0F766E] text-white text-sm font-semibold rounded-lg">Save Changes</button>
      </form>
    </div>
  );
}

export function PatientFeedbackTicketsPage({ mode }: { mode: 'feedback' | 'tickets' }) {
  const dispatch = useDispatch();
  const qc = useQueryClient();
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('General');
  const [activeTicket, setActiveTicket] = useState<any>(null);
  const [replyText, setReplyText] = useState('');

  const { data: items = [], isLoading } = useQuery({
    queryKey: [mode],
    queryFn: async () => (await api.get(`/${mode}`)).data.data || [],
  });

  const openTicket = async (id: string) => {
    try {
      const res = await api.get(`/tickets/${id}`);
      setActiveTicket(res.data.data);
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to load ticket', type: 'error' }));
    }
  };

  const sendReply = async () => {
    if (!replyText.trim() || !activeTicket) return;
    try {
      await api.post(`/tickets/${activeTicket._id}/reply`, { message: replyText });
      setReplyText('');
      openTicket(activeTicket._id);
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to send reply', type: 'error' }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'feedback') {
      await api.post('/feedback', { rating, comment });
      setComment('');
      dispatch(addToast({ message: 'Feedback submitted!', type: 'success' }));
    } else {
      await api.post('/tickets', { subject, category, message: comment });
      setSubject('');
      setComment('');
      dispatch(addToast({ message: 'Support ticket created!', type: 'success' }));
    }
    qc.invalidateQueries({ queryKey: [mode] });
  };

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">{mode === 'feedback' ? 'Patient Feedback' : 'Support Tickets'}</h1>
      <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
        {mode === 'feedback' ? (
          <select value={rating} onChange={(e) => setRating(Number(e.target.value))} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
            {[5, 4, 3, 2, 1].map((r) => <option key={r} value={r}>{r} Stars</option>)}
          </select>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input required value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Ticket Subject" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              {['Appointment', 'Billing', 'Account', 'General'].map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        )}
        <textarea required rows={3} value={comment} onChange={(e) => setComment(e.target.value)} placeholder={mode === 'feedback' ? 'Share your experience...' : 'Describe your request...'} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <button type="submit" className="px-5 py-2 bg-[#0F766E] text-white text-sm font-semibold rounded-lg">Submit</button>
      </form>

      {isLoading ? <SkeletonLoader /> : (
        <div className="space-y-3">
          {items.map((it: any) => (
            <div key={it._id} className="bg-white rounded-xl border border-slate-200 p-4 flex justify-between items-center gap-4">
              <div>
                <p className="font-semibold text-sm text-slate-900">{mode === 'feedback' ? `Rating: ${it.rating}/5` : `${it.ticketRef} — ${it.subject}`}</p>
                <p className="text-xs text-slate-600 mt-1">{it.comment || it.category}</p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <StatusBadge status={it.status} />
                {mode === 'tickets' && (
                  <button
                    type="button"
                    onClick={() => openTicket(it._id)}
                    className="px-2.5 py-1 rounded-md text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200"
                  >
                    View Details
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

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
            <div className="max-h-40 overflow-y-auto space-y-1.5 text-xs">
              {(activeTicket.messages || []).length === 0 ? (
                <p className="text-slate-500">No messages yet.</p>
              ) : (
                activeTicket.messages.map((m: any) => (
                  <div key={m._id} className="p-2 rounded bg-slate-50 border border-slate-200">
                    <strong>{m.sender?.name || 'User'}:</strong> {m.message}
                  </div>
                ))
              )}
            </div>
            <textarea rows={2} value={replyText} onChange={(e) => setReplyText(e.target.value)} placeholder="Write a reply..." className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}
