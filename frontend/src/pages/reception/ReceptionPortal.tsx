import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useDispatch } from 'react-redux';
import { CalendarCheck, Users, Clock, CreditCard } from 'lucide-react';
import api from '../../services/api';
import { addToast } from '../../store/store';
import { MetricCard, SkeletonLoader, StatusBadge } from '../../components/UI';

export function ReceptionDashboard() {
  const { data, isLoading } = useQuery({
    queryKey: ['reception-dashboard'],
    queryFn: async () => (await api.get('/dashboard/stats')).data,
  });
  if (isLoading) return <SkeletonLoader rows={5} />;
  const stats = data?.stats || {};
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Reception Workspace</h1>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard label="Today's Appointments" value={stats.todayAppointments ?? 0} icon={CalendarCheck} />
        <MetricCard label="Pending Check-In" value={stats.confirmedAppointments ?? 0} icon={Users} accent="text-[#0284C7] bg-sky-50" />
        <MetricCard label="Waiting in Queue" value={stats.waitingPatients ?? 0} icon={Clock} accent="text-purple-700 bg-purple-50" />
        <MetricCard label="Branch Revenue (Sim)" value={`$${stats.operationalRevenue ?? 0}`} icon={CreditCard} accent="text-emerald-700 bg-emerald-50" />
      </div>
    </div>
  );
}

export function WalkInRegistrationPage() {
  const dispatch = useDispatch();
  const [form, setForm] = useState({ name: '', email: '', phone: '', gender: 'Prefer not to say', bloodGroup: 'Unknown', address: '' });
  const [duplicate, setDuplicate] = useState<any>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDuplicate(null);
    try {
      const res = await api.post('/patients/walk-in', form);
      dispatch(addToast({ message: `Walk-in patient registered: ${res.data.data.patientCode}`, type: 'success' }));
      setForm({ name: '', email: '', phone: '', gender: 'Prefer not to say', bloodGroup: 'Unknown', address: '' });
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
        <button type="submit" className="px-5 py-2.5 bg-[#0F766E] text-white text-sm font-semibold rounded-lg">Register Walk-In Patient</button>
      </form>
    </div>
  );
}

export function ReceptionBookPage() {
  const dispatch = useDispatch();
  const [patientSearch, setPatientSearch] = useState('');
  const [patientId, setPatientId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [timeSlot, setTimeSlot] = useState('10:00');
  const [reason, setReason] = useState('Walk-in reception consultation');

  const { data: patients = [] } = useQuery({
    queryKey: ['rec-patients', patientSearch],
    queryFn: async () => (await api.get('/patients', { params: { search: patientSearch, limit: 20 } })).data.data || [],
  });
  const { data: doctors = [] } = useQuery({
    queryKey: ['rec-doctors'],
    queryFn: async () => (await api.get('/doctors')).data.data || [],
  });

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/appointments', { patientId, doctorId, appointmentDate: date, timeSlot, reasonForVisit: reason, bookingType: 'Walk-In' });
      dispatch(addToast({ message: 'Walk-in appointment booked!', type: 'success' }));
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Booking failed', type: 'error' }));
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Book Appointment (On Behalf of Patient)</h1>
      <form onSubmit={handleBook} className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <input value={patientSearch} onChange={(e) => setPatientSearch(e.target.value)} placeholder="Search patient by name/email..." className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <select required value={patientId} onChange={(e) => setPatientId(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
          <option value="">-- Select Patient --</option>
          {patients.map((p: any) => <option key={p._id} value={p._id}>{p.user?.name} ({p.patientCode})</option>)}
        </select>
        <select required value={doctorId} onChange={(e) => setDoctorId(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
          <option value="">-- Select Doctor --</option>
          {doctors.map((d: any) => <option key={d._id} value={d._id}>Dr. {d.user?.name} ({d.department?.name})</option>)}
        </select>
        <div className="grid grid-cols-2 gap-3">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          <input type="time" value={timeSlot} onChange={(e) => setTimeSlot(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        </div>
        <input value={reason} onChange={(e) => setReason(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        <button type="submit" className="px-5 py-2.5 bg-[#0F766E] text-white text-sm font-semibold rounded-lg">Book Walk-In Appointment</button>
      </form>
    </div>
  );
}

export function CheckInQueuePage() {
  const dispatch = useDispatch();
  const qc = useQueryClient();
  const { data: appointments = [], isLoading } = useQuery({
    queryKey: ['rec-appointments'],
    queryFn: async () => (await api.get('/appointments')).data.data || [],
  });
  const { data: tokens = [] } = useQuery({
    queryKey: ['rec-queue'],
    queryFn: async () => (await api.get('/queue')).data.data || [],
  });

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

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Check-In & Queue Management</h1>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 font-semibold text-sm">Ready for Check-In</div>
          {isLoading ? <SkeletonLoader /> : (
            <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
              {appointments.filter((a: any) => ['Pending', 'Confirmed'].includes(a.status)).slice(0, 15).map((a: any) => (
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
              <div key={t._id} className="px-5 py-3 flex items-center justify-between text-sm">
                <div>
                  <span className="font-bold text-[#0F766E] mr-2">{t.tokenNumber}</span>
                  <span>{t.patient?.user?.name}</span>
                  <p className="text-xs text-slate-500">Dr. {t.doctor?.user?.name}</p>
                </div>
                <StatusBadge status={t.status} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ReceptionBillingPage() {
  const dispatch = useDispatch();
  const qc = useQueryClient();
  const { data: invoices = [], isLoading } = useQuery({
    queryKey: ['rec-invoices'],
    queryFn: async () => (await api.get('/billing/invoices')).data.data || [],
  });

  const recordPayment = async (id: string) => {
    await api.post(`/billing/invoices/${id}/pay`, { method: 'Cash' });
    dispatch(addToast({ message: 'Invoice marked Paid (Simulated)', type: 'success' }));
    qc.invalidateQueries({ queryKey: ['rec-invoices'] });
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
                  <td className="px-5 py-3 text-right">
                    {inv.paymentStatus !== 'Paid' && (
                      <button onClick={() => recordPayment(inv._id)} className="text-xs font-semibold text-[#0F766E] hover:underline">Mark Paid</button>
                    )}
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
