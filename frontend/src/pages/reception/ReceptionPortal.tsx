import { useState, useEffect, useMemo, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useDispatch, useSelector } from 'react-redux';
import { CalendarCheck, Users, Clock, CreditCard, ChevronDown, Search, X, Check } from 'lucide-react';
import api from '../../services/api';
import { getSocket } from '../../services/socket';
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

export function ReceptionDashboard() {
  const [range, setRange] = useState<DateRangeKey>('30d');
  const { data, isLoading } = useQuery({
    queryKey: ['reception-dashboard'],
    queryFn: async () => (await api.get('/dashboard/stats')).data,
  });
  const { data: analyticsData, isLoading: loadingCharts } = useQuery({
    queryKey: ['reception-analytics', range],
    queryFn: async () => (await api.get('/dashboard/analytics', { params: { range } })).data,
  });
  if (isLoading) return <SkeletonLoader rows={5} />;
  const stats = data?.stats || {};
  const charts = analyticsData?.charts || {};
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-slate-900">Reception Workspace</h1>
        <DateRangeFilter value={range} onChange={setRange} />
      </div>
      <div className="mc-stagger grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard label="Today's Appointments" value={stats.todayAppointments ?? 0} icon={CalendarCheck} />
        <MetricCard label="Pending Check-In" value={stats.confirmedAppointments ?? 0} icon={Users} accent="text-[#0284C7] bg-sky-50" />
        <MetricCard label="Waiting in Queue" value={stats.waitingPatients ?? 0} icon={Clock} accent="text-purple-700 bg-purple-50" />
        <MetricCard label="Branch Revenue (Sim)" value={`$${stats.operationalRevenue ?? 0}`} icon={CreditCard} accent="text-emerald-700 bg-emerald-50" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard title="Daily Patient Registrations" subtitle="New branch registrations over time" loading={loadingCharts} empty={!(charts.dailyRegistrations?.length)}>
          <AnalyticsLineChart data={charts.dailyRegistrations || []} xKey="period" lines={[{ key: 'registrations', label: 'Registrations' }]} />
        </ChartCard>
        <ChartCard title="Appointment Booking Trends" subtitle="Online vs Walk-In bookings" loading={loadingCharts} empty={!(charts.bookingTrends?.length)}>
          <AnalyticsAreaChart
            data={charts.bookingTrends || []}
            xKey="period"
            areas={[
              { key: 'online', label: 'Online', color: '#0284C7' },
              { key: 'walkIn', label: 'Walk-In', color: '#0F766E' },
            ]}
          />
        </ChartCard>
        <ChartCard title="Waiting vs Completed Appointments" subtitle="Branch appointment progress" loading={loadingCharts} empty={!(charts.waitingVsCompleted?.length)}>
          <AnalyticsDonutChart data={charts.waitingVsCompleted || []} />
        </ChartCard>
        <ChartCard title="Queue Token Statistics" subtitle="Branch queue breakdown by status" loading={loadingCharts} empty={!(charts.queueStats?.length)}>
          <AnalyticsBarChart data={charts.queueStats || []} xKey="name" bars={[{ key: 'value', label: 'Tokens', color: '#6366F1' }]} />
        </ChartCard>
      </div>
    </div>
  );
}

export function WalkInRegistrationPage() {
  const dispatch = useDispatch();
  const [form, setForm] = useState({ name: '', email: '', phone: '', gender: 'Prefer not to say', bloodGroup: 'Unknown', address: '', allergies: '' });
  const [duplicate, setDuplicate] = useState<any>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDuplicate(null);
    try {
      const res = await api.post('/patients/walk-in', form);
      dispatch(addToast({ message: `Walk-in patient registered: ${res.data.data.patientCode}`, type: 'success' }));
      setForm({ name: '', email: '', phone: '', gender: 'Prefer not to say', bloodGroup: 'Unknown', address: '', allergies: '' });
    } catch (err: any) {
      if (err.response?.data?.duplicateDetected) {
        setDuplicate(err.response.data.existingPatient);
      } else {
        dispatch(addToast({ message: err.response?.data?.message || 'Registration failed', type: 'error' }));
      }
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Walk-In Patient Registration</h1>
      {duplicate && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900">
          <strong>Duplicate Detected:</strong> {duplicate.user?.name} ({duplicate.patientCode}) is already registered with this email.
        </div>
      )}
      <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Patient Full Name" className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="Email" className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg" />
          <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="Phone" className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })} className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white">
            {['Prefer not to say', 'Male', 'Female', 'Other'].map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
          <select value={form.bloodGroup} onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })} className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white">
            {['Unknown', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((b) => <option key={b} value={b}>Blood Group: {b}</option>)}
          </select>
        </div>
        <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Address" className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg" />
        <input value={form.allergies} onChange={(e) => setForm({ ...form, allergies: e.target.value })} placeholder="Allergies (if any)" className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg" />
        <button type="submit" className="px-5 py-2.5 bg-[#0F766E] text-white text-sm font-semibold rounded-lg">Register Walk-In Patient</button>
      </form>
    </div>
  );
}

export function ReceptionBookPage() {
  const dispatch = useDispatch();
  const user = useSelector((s: RootState) => s.auth.user);
  const selectedBranchId = useSelector((s: RootState) => s.auth.selectedBranchId);
  const doctorBranchFilter = user?.role === 'super_admin' ? selectedBranchId : (user?.assignedBranch || user?.branch?._id || '');
  const [patientSearch, setPatientSearch] = useState('');
  const [patientDropdownOpen, setPatientDropdownOpen] = useState(false);
  const [patientId, setPatientId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [date, setDate] = useState(() => new Date().toLocaleDateString('en-CA'));
  const [timeSlot, setTimeSlot] = useState('');
  const [reason, setReason] = useState('Walk-in reception consultation');
  const dropdownRef = useRef<HTMLDivElement>(null);

  const { data: patients = [], isLoading: loadingPatients, isError: patientsError } = useQuery({
    queryKey: ['rec-patients'],
    queryFn: async () => (await api.get('/patients', { params: { limit: 200 } })).data.data || [],
  });
  const { data: doctors = [] } = useQuery({
    queryKey: ['rec-doctors', doctorBranchFilter],
    queryFn: async () => (await api.get('/doctors', { params: doctorBranchFilter ? { branch: doctorBranchFilter } : {} })).data.data || [],
  });
  const { data: slotData, isFetching: loadingSlots } = useQuery({
    queryKey: ['rec-slots', doctorId, date],
    enabled: Boolean(doctorId && date),
    queryFn: async () => (await api.get(`/schedules/${doctorId}/slots`, { params: { date } })).data,
  });

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setPatientDropdownOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPatientDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const nameCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of patients) {
      const key = (p.user?.name || '').trim().toLowerCase();
      if (key) counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  }, [patients]);

  const formatPatientLabel = (p: any) => {
    const name = p.user?.name || 'Unnamed Patient';
    const key = name.trim().toLowerCase();
    if (nameCounts[key] > 1) {
      const detail = p.user?.email || p.user?.phone || p.patientCode;
      return detail ? `${name} (${detail})` : name;
    }
    return name;
  };

  const filteredPatients = useMemo(() => {
    const q = patientSearch.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter((p: any) => {
      const name = (p.user?.name || '').toLowerCase();
      const email = (p.user?.email || '').toLowerCase();
      const phone = (p.user?.phone || '').toLowerCase();
      return name.includes(q) || email.includes(q) || phone.includes(q);
    });
  }, [patients, patientSearch]);

  const selectedPatient = useMemo(
    () => patients.find((p: any) => p._id === patientId) || null,
    [patients, patientId]
  );

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientId) return dispatch(addToast({ message: 'Please select a registered patient.', type: 'error' }));
    if (!timeSlot) return dispatch(addToast({ message: 'Select an available time slot.', type: 'error' }));
    try {
      await api.post('/appointments', { patientId, doctorId, appointmentDate: date, timeSlot, reasonForVisit: reason, bookingType: 'Walk-In' });
      dispatch(addToast({ message: 'Walk-in appointment booked!', type: 'success' }));
      setTimeSlot('');
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Booking failed', type: 'error' }));
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Book Appointment (On Behalf of Patient)</h1>
      <form onSubmit={handleBook} className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div ref={dropdownRef} className="relative">
          <label className="block text-xs font-semibold text-slate-600 mb-1">Select Patient</label>
          <button
            type="button"
            onClick={() => setPatientDropdownOpen((o) => !o)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-left flex items-center justify-between gap-2 focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30 focus:border-[#0F766E]"
          >
            <span className={selectedPatient ? 'text-slate-900 font-medium truncate' : 'text-slate-500 truncate'}>
              {loadingPatients
                ? 'Loading registered patients...'
                : selectedPatient
                ? formatPatientLabel(selectedPatient)
                : '-- Select Patient --'}
            </span>
            <ChevronDown className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${patientDropdownOpen ? 'rotate-180' : ''}`} />
          </button>

          {patientDropdownOpen && (
            <div className="mc-glass-dropdown mc-dropdown-enter origin-top absolute z-30 mt-1 w-full rounded-lg border overflow-hidden">
              <div className="p-2 border-b border-slate-100 flex items-center gap-2 bg-slate-50">
                <Search className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  autoFocus
                  type="text"
                  value={patientSearch}
                  onChange={(e) => setPatientSearch(e.target.value)}
                  placeholder="Search by name, email, or phone..."
                  className="w-full text-sm bg-transparent focus:outline-none text-slate-800"
                />
                {patientSearch && (
                  <button
                    type="button"
                    onClick={() => setPatientSearch('')}
                    aria-label="Clear search"
                    className="text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="max-h-60 overflow-y-auto divide-y divide-slate-50">
                {loadingPatients ? (
                  <p className="px-3.5 py-3 text-xs text-slate-500">Loading registered patients...</p>
                ) : patientsError ? (
                  <p className="px-3.5 py-3 text-xs text-red-600">Failed to load registered patients.</p>
                ) : filteredPatients.length === 0 ? (
                  <p className="px-3.5 py-3 text-xs text-slate-500">No registered patients found.</p>
                ) : (
                  filteredPatients.map((p: any) => {
                    const isSelected = p._id === patientId;
                    return (
                      <button
                        key={p._id}
                        type="button"
                        onClick={() => {
                          setPatientId(p._id);
                          setPatientDropdownOpen(false);
                        }}
                        className={`w-full px-3.5 py-2 text-left text-sm flex items-center justify-between gap-2 hover:bg-teal-50 transition-colors ${
                          isSelected ? 'bg-teal-50 text-[#0F766E] font-semibold' : 'text-slate-700'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate">{formatPatientLabel(p)}</div>
                          {(p.user?.email || p.user?.phone) && (
                            <div className="text-[11px] text-slate-400 truncate">
                              {[p.user?.email, p.user?.phone].filter(Boolean).join(' • ')}
                            </div>
                          )}
                        </div>
                        {isSelected && <Check className="w-4 h-4 text-[#0F766E] shrink-0" />}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
        <select required value={doctorId} onChange={(e) => { setDoctorId(e.target.value); setTimeSlot(''); }} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
          <option value="">-- Select Doctor --</option>
          {doctors.map((d: any) => <option key={d._id} value={d._id}>Dr. {d.user?.name} ({d.department?.name})</option>)}
        </select>
        <input type="date" min={new Date().toLocaleDateString('en-CA')} value={date} onChange={(e) => { setDate(e.target.value); setTimeSlot(''); }} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        {doctorId && (
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Available Time Slots</label>
            {loadingSlots ? <p className="text-xs text-slate-500">Loading slots...</p> : !(slotData?.slots?.length) ? (
              <p className="text-xs text-amber-700 bg-amber-50 p-2 rounded border border-amber-200">{slotData?.message || 'No open slots.'}</p>
            ) : (
              <div className="grid grid-cols-4 gap-2">
                {slotData.slots.map((s: any) => (
                  <button
                    key={s.time}
                    type="button"
                    disabled={!s.available}
                    onClick={() => setTimeSlot(s.time)}
                    className={`py-1.5 px-2 rounded text-xs font-medium border ${
                      !s.available ? 'bg-slate-100 text-slate-400 line-through cursor-not-allowed' : timeSlot === s.time ? 'bg-[#0F766E] text-white border-[#0F766E]' : 'bg-white border-slate-300'
                    }`}
                  >
                    {s.time}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <input value={reason} onChange={(e) => setReason(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <button type="submit" disabled={!timeSlot} className="px-5 py-2.5 bg-[#0F766E] disabled:opacity-50 text-white text-sm font-semibold rounded-lg">Book Walk-In Appointment</button>
      </form>
    </div>
  );
}

export function CheckInQueuePage() {
  const dispatch = useDispatch();
  const qc = useQueryClient();
  const user = useSelector((s: RootState) => s.auth.user);
  const selectedBranchId = useSelector((s: RootState) => s.auth.selectedBranchId);
  const branchParam = user?.role === 'super_admin' ? selectedBranchId : '';
  const [viewToken, setViewToken] = useState<any>(null);
  const { data: appointments = [], isLoading } = useQuery({
    queryKey: ['rec-appointments', branchParam],
    queryFn: async () => (await api.get('/appointments', { params: branchParam ? { branch: branchParam } : {} })).data.data || [],
  });
  const { data: tokens = [] } = useQuery({
    queryKey: ['rec-queue', branchParam],
    queryFn: async () => (await api.get('/queue', { params: branchParam ? { branch: branchParam } : {} })).data.data || [],
  });

  useEffect(() => {
    const socket = getSocket();
    const refresh = () => {
      qc.invalidateQueries({ queryKey: ['rec-appointments'] });
      qc.invalidateQueries({ queryKey: ['rec-queue'] });
    };
    socket.on('queue:updated', refresh);
    socket.on('appointment:updated', refresh);
    socket.on('appointment:created', refresh);
    return () => {
      socket.off('queue:updated', refresh);
      socket.off('appointment:updated', refresh);
      socket.off('appointment:created', refresh);
    };
  }, [qc]);

  const handleCheckIn = async (id: string) => {
    try {
      await api.patch(`/appointments/${id}/status`, { status: 'Checked In' });
      dispatch(addToast({ message: 'Patient checked in & token generated!', type: 'success' }));
      qc.invalidateQueries({ queryKey: ['rec-appointments'] });
      qc.invalidateQueries({ queryKey: ['rec-queue'] });
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Check-in failed', type: 'error' }));
    }
  };

  const handleTokenStatus = async (tokenId: string, status: string) => {
    try {
      await api.patch(`/queue/${tokenId}/status`, { status });
      dispatch(addToast({ message: `Token updated to ${status}`, type: 'success' }));
      qc.invalidateQueries({ queryKey: ['rec-queue'] });
      qc.invalidateQueries({ queryKey: ['rec-appointments'] });
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Queue update failed', type: 'error' }));
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Check-In & Queue Management</h1>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 font-semibold text-sm">Ready for Check-In</div>
          {isLoading ? <SkeletonLoader /> : (
            <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
              {appointments.filter((a: any) => ['Pending', 'Confirmed'].includes(a.status)).slice(0, 20).map((a: any) => (
                <div key={a._id} className="px-5 py-3 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-medium">{a.patient?.user?.name} ({a.appointmentRefId})</p>
                    <p className="text-xs text-slate-500">Dr. {a.doctor?.user?.name} • {a.appointmentDate} {a.timeSlot}</p>
                  </div>
                  <button onClick={() => handleCheckIn(a._id)} className="px-3 py-1.5 text-xs font-semibold bg-[#0F766E] text-white rounded-lg">
                    Check In
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 font-semibold text-sm">Today's Queue Tokens</div>
          <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
            {tokens.map((t: any) => (
              <div key={t._id} className="px-5 py-3 flex items-center justify-between gap-2 text-sm">
                <div>
                  <span className="font-bold text-[#0F766E] mr-2">{t.tokenNumber}</span>
                  <span>{t.patient?.user?.name}</span>
                  <p className="text-xs text-slate-500">Dr. {t.doctor?.user?.name}</p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={t.status} />
                  {t.status === 'Waiting' && (
                    <button onClick={() => handleTokenStatus(t._id, 'In Progress')} className="text-xs font-semibold text-[#0284C7] hover:underline">Call</button>
                  )}
                  {t.status === 'In Progress' && (
                    <button onClick={() => handleTokenStatus(t._id, 'Completed')} className="text-xs font-semibold text-emerald-700 hover:underline">Complete</button>
                  )}
                  {['Waiting', 'In Progress'].includes(t.status) && (
                    <button onClick={() => handleTokenStatus(t._id, 'Cancelled')} className="text-xs font-semibold text-rose-600 hover:underline">Cancel</button>
                  )}
                  {['Completed', 'Cancelled'].includes(t.status) && (
                    <button onClick={() => setViewToken(t)} className="px-2 py-0.5 rounded text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200">View Details</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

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
            <div className="flex justify-between gap-3"><span className="text-slate-500">Patient:</span><strong>{viewToken.patient?.user?.name}</strong></div>
            <div className="flex justify-between gap-3"><span className="text-slate-500">Doctor:</span><strong>Dr. {viewToken.doctor?.user?.name}</strong></div>
            <div className="flex justify-between gap-3"><span className="text-slate-500">Appointment:</span><strong>{viewToken.appointment?.appointmentRefId}</strong></div>
            <div className="flex justify-between items-center gap-3"><span className="text-slate-500">Status:</span><StatusBadge status={viewToken.status} /></div>
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}

export function ReceptionBillingPage() {
  const dispatch = useDispatch();
  const qc = useQueryClient();
  const user = useSelector((s: RootState) => s.auth.user);
  const selectedBranchId = useSelector((s: RootState) => s.auth.selectedBranchId);
  const branchParam = user?.role === 'super_admin' ? selectedBranchId : '';
  const [payTarget, setPayTarget] = useState<any>(null);
  const [payMethod, setPayMethod] = useState('Cash');
  const [receipt, setReceipt] = useState<any>(null);

  const { data: invoices = [], isLoading } = useQuery({
    queryKey: ['rec-invoices', branchParam],
    queryFn: async () => (await api.get('/billing/invoices', { params: branchParam ? { branch: branchParam } : {} })).data.data || [],
  });

  const recordPayment = async () => {
    try {
      await api.post(`/billing/invoices/${payTarget._id}/pay`, { method: payMethod });
      dispatch(addToast({ message: 'Invoice marked Paid (Simulated)', type: 'success' }));
      setPayTarget(null);
      qc.invalidateQueries({ queryKey: ['rec-invoices'] });
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Payment failed', type: 'error' }));
    }
  };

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
      <h1 className="text-2xl font-bold text-slate-900">Reception Billing & Invoices</h1>
      {isLoading ? <SkeletonLoader /> : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600">
              <tr><th className="px-5 py-3">Invoice</th><th className="px-5 py-3">Patient</th><th className="px-5 py-3">Amount</th><th className="px-5 py-3">Status</th><th className="px-5 py-3 text-right">Action</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoices.map((inv: any) => (
                <tr key={inv._id}>
                  <td className="px-5 py-3 font-medium">{inv.invoiceNumber}</td>
                  <td className="px-5 py-3">{inv.patient?.user?.name}</td>
                  <td className="px-5 py-3 font-semibold">${inv.totalAmount}</td>
                  <td className="px-5 py-3"><StatusBadge status={inv.paymentStatus} /></td>
                  <td className="px-5 py-3 text-right space-x-3">
                    {inv.paymentStatus !== 'Paid' && inv.status !== 'Cancelled' ? (
                      <button onClick={() => setPayTarget(inv)} className="text-xs font-semibold text-[#0F766E] hover:underline">Record Payment</button>
                    ) : (
                      <button onClick={() => viewReceipt(inv._id)} className="text-xs font-semibold text-[#0284C7] hover:underline">Receipt</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(payTarget)}
        title="Record Invoice Payment"
        message={`Record payment of $${payTarget?.totalAmount || 0} for ${payTarget?.invoiceNumber}?`}
        confirmLabel="Confirm Payment"
        onConfirm={recordPayment}
        onCancel={() => setPayTarget(null)}
      >
        <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
          {['Cash', 'Card (Simulated)', 'UPI (Simulated)', 'Insurance'].map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(receipt)}
        title={`Receipt — ${receipt?.invoiceNumber || ''}`}
        message={`Patient: ${receipt?.patient?.user?.name || ''} • Total: $${receipt?.totalAmount || 0} (${receipt?.paymentStatus || ''})`}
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
