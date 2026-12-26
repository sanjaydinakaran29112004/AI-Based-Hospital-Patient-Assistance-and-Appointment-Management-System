import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useDispatch, useSelector } from 'react-redux';
import { Ticket, Clock, CheckCircle2, AlertCircle, Paperclip, Plus } from 'lucide-react';
import api from '../../services/api';
import { RootState, addToast } from '../../store/store';
import { MetricCard, SkeletonLoader, StatusBadge, ConfirmDialog } from '../../components/UI';
import { ChartCard, AnalyticsBarChart, AnalyticsLineChart } from '../../components/DashboardCharts';

const CATEGORIES = ['Appointment', 'Billing', 'Account', 'Technical', 'General'];
const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];
const STATUSES = ['Open', 'In Progress', 'Pending', 'Resolved', 'Closed'];
const ALLOWED_MIMES = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'text/plain'];

function PriorityBadge({ priority }: { priority: string }) {
  const styles: Record<string, string> = {
    Low: 'bg-slate-100 text-slate-700',
    Medium: 'bg-sky-50 text-sky-700',
    High: 'bg-amber-50 text-amber-700',
    Urgent: 'bg-rose-50 text-rose-700 font-bold',
  };
  return (
    <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${styles[priority] || styles.Medium}`}>
      {priority}
    </span>
  );
}

export function SupportTicketsPage() {
  const dispatch = useDispatch();
  const qc = useQueryClient();
  const user = useSelector((s: RootState) => s.auth.user);
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('General');
  const [priority, setPriority] = useState('Medium');
  const [branchId, setBranchId] = useState('');
  const [attachment, setAttachment] = useState<any>(null);
  const [submitting, setSubmitting] = useState(false);

  const [activeTicket, setActiveTicket] = useState<any>(null);
  const [replyText, setReplyText] = useState('');

  const { data: branches = [] } = useQuery({
    queryKey: ['branches'],
    enabled: user?.role === 'patient',
    queryFn: async () => (await api.get('/branches')).data.data || [],
  });

  const { data: tickets = [], isLoading } = useQuery({
    queryKey: ['my-tickets'],
    queryFn: async () => (await api.get('/tickets')).data.data || [],
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return setAttachment(null);
    if (!ALLOWED_MIMES.includes(file.type)) {
      dispatch(addToast({ message: 'Allowed files: PNG, JPG, WEBP, PDF, TXT', type: 'error' }));
      e.target.value = '';
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      dispatch(addToast({ message: 'Attachment must be 2 MB or smaller.', type: 'error' }));
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setAttachment({
        filename: file.name,
        mimeType: file.type,
        size: file.size,
        dataUrl: String(reader.result || ''),
      });
    };
    reader.readAsDataURL(file);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.post('/tickets', {
        subject,
        description,
        category,
        priority,
        ...(user?.role === 'patient' && branchId && { branch: branchId }),
        ...(attachment && { attachment }),
      });
      dispatch(addToast({ message: 'Support ticket created successfully!', type: 'success' }));
      setSubject('');
      setDescription('');
      setCategory('General');
      setPriority('Medium');
      setAttachment(null);
      qc.invalidateQueries({ queryKey: ['my-tickets'] });
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to create ticket', type: 'error' }));
    } finally {
      setSubmitting(false);
    }
  };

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

  return (
    <div className="max-w-4xl space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Support Tickets</h1>

      <form onSubmit={handleCreate} className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <h2 className="font-semibold text-slate-900 text-sm">Raise a New Support Request</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            required
            minLength={3}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Ticket Subject *"
            className="sm:col-span-3 px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={priority} onChange={(e) => setPriority(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
            {PRIORITIES.map((p) => <option key={p} value={p}>Priority: {p}</option>)}
          </select>
          {user?.role === 'patient' ? (
            <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              <option value="">-- Branch (Optional) --</option>
              {branches.map((b: any) => <option key={b._id} value={b._id}>{b.name}</option>)}
            </select>
          ) : (
            <div className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 text-slate-600 flex items-center">
              Assigned Branch Scope
            </div>
          )}
        </div>
        <textarea
          required
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Describe your issue or request in detail..."
          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <Paperclip className="w-4 h-4 text-slate-400" />
            <span>{attachment ? `${attachment.filename} (${Math.round(attachment.size / 1024)} KB)` : 'Optional attachment (PNG/JPG/PDF/TXT, max 2MB)'}</span>
            <input type="file" accept=".png,.jpg,.jpeg,.webp,.pdf,.txt" onChange={handleFileChange} className="hidden" />
          </label>
          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2 bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white text-sm font-semibold rounded-lg"
          >
            {submitting ? 'Submitting...' : 'Submit Ticket'}
          </button>
        </div>
      </form>

      {isLoading ? <SkeletonLoader /> : tickets.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          No support tickets submitted yet.
        </div>
      ) : (
        <div className="space-y-3">
          {tickets.map((t: any) => (
            <div key={t._id} className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-xs text-[#0F766E]">{t.ticketRef}</span>
                  <span className="font-semibold text-sm text-slate-900">{t.subject}</span>
                  <PriorityBadge priority={t.priority} />
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  {t.category} {t.branch?.name ? `• ${t.branch.name}` : ''} {t.assignedTo?.name ? `• Assigned: ${t.assignedTo.name}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <StatusBadge status={t.status} />
                <button
                  type="button"
                  onClick={() => openTicket(t._id)}
                  className="px-3 py-1 rounded-md text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200"
                >
                  View Details
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(activeTicket)}
        title={`${activeTicket?.ticketRef || ''} — ${activeTicket?.subject || ''}`}
        message={`Status: ${activeTicket?.status || ''} • Priority: ${activeTicket?.priority || ''}`}
        confirmLabel="Send Reply"
        onConfirm={sendReply}
        onCancel={() => { setActiveTicket(null); setReplyText(''); }}
      >
        {activeTicket && (
          <div className="space-y-3">
            {activeTicket.description && (
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
                <span className="font-semibold block text-slate-500 mb-0.5">Description:</span>
                {activeTicket.description}
              </div>
            )}
            {activeTicket.attachment?.dataUrl && (
              <a
                href={activeTicket.attachment.dataUrl}
                download={activeTicket.attachment.filename}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0284C7] hover:underline"
              >
                <Paperclip className="w-3.5 h-3.5" /> Download {activeTicket.attachment.filename}
              </a>
            )}
            {activeTicket.resolutionNotes && (
              <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                <span className="font-semibold block mb-0.5">Resolution Notes:</span>
                {activeTicket.resolutionNotes}
              </div>
            )}
            <div className="max-h-40 overflow-y-auto space-y-1.5 text-xs">
              {(activeTicket.messages || []).length === 0 ? (
                <p className="text-slate-500">No messages yet.</p>
              ) : (
                activeTicket.messages.map((m: any) => (
                  <div key={m._id} className="p-2 rounded bg-slate-50 border border-slate-200">
                    <strong>{m.sender?.name || 'User'} ({m.sender?.role?.replace('_', ' ')}):</strong> {m.message}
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

export function AdminSupportTicketsPage() {
  const dispatch = useDispatch();
  const qc = useQueryClient();
  const user = useSelector((s: RootState) => s.auth.user);
  const selectedBranchId = useSelector((s: RootState) => s.auth.selectedBranchId);
  const [catFilter, setCatFilter] = useState('All');
  const [priFilter, setPriFilter] = useState('All');
  const [statFilter, setStatFilter] = useState('All');

  const [createOpen, setCreateOpen] = useState(false);
  const [newTicket, setNewTicket] = useState({ subject: '', description: '', category: 'Technical', priority: 'Medium' });

  const [activeTicket, setActiveTicket] = useState<any>(null);
  const [manageStatus, setManageStatus] = useState('Open');
  const [assignedTo, setAssignedTo] = useState('');
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [replyText, setReplyText] = useState('');

  const { data: analytics, isLoading: loadingAnalytics } = useQuery({
    queryKey: ['ticket-analytics', selectedBranchId],
    queryFn: async () => (await api.get('/tickets/analytics', { params: selectedBranchId ? { branch: selectedBranchId } : {} })).data.data,
  });

  const { data: staff = [] } = useQuery({
    queryKey: ['ticket-staff', selectedBranchId],
    queryFn: async () => (await api.get('/tickets/staff', { params: selectedBranchId ? { branch: selectedBranchId } : {} })).data.data || [],
  });

  const { data: tickets = [], isLoading } = useQuery({
    queryKey: ['admin-tickets', selectedBranchId, catFilter, priFilter, statFilter],
    queryFn: async () =>
      (await api.get('/tickets', {
        params: {
          ...(selectedBranchId && { branch: selectedBranchId }),
          ...(catFilter !== 'All' && { category: catFilter }),
          ...(priFilter !== 'All' && { priority: priFilter }),
          ...(statFilter !== 'All' && { status: statFilter }),
        },
      })).data.data || [],
  });

  const openManage = async (id: string) => {
    try {
      const res = await api.get(`/tickets/${id}`);
      const t = res.data.data;
      setActiveTicket(t);
      setManageStatus(t.status);
      setAssignedTo(t.assignedTo?._id || '');
      setResolutionNotes(t.resolutionNotes || '');
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to load ticket', type: 'error' }));
    }
  };

  const saveManagement = async () => {
    if (!activeTicket) return;
    try {
      await api.patch(`/tickets/${activeTicket._id}/status`, {
        status: manageStatus,
        assignedTo: assignedTo || null,
        resolutionNotes,
      });
      if (replyText.trim()) {
        await api.post(`/tickets/${activeTicket._id}/reply`, { message: replyText.trim() });
        setReplyText('');
      }
      dispatch(addToast({ message: 'Ticket updated successfully', type: 'success' }));
      qc.invalidateQueries({ queryKey: ['admin-tickets'] });
      qc.invalidateQueries({ queryKey: ['ticket-analytics'] });
      openManage(activeTicket._id);
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to update ticket', type: 'error' }));
    }
  };

  const handleCreateAdminTicket = async () => {
    if (!newTicket.subject.trim()) return dispatch(addToast({ message: 'Subject is required.', type: 'error' }));
    try {
      await api.post('/tickets', {
        ...newTicket,
        ...(user?.role === 'super_admin' && selectedBranchId && { branch: selectedBranchId }),
      });
      dispatch(addToast({ message: 'Support ticket created', type: 'success' }));
      setCreateOpen(false);
      setNewTicket({ subject: '', description: '', category: 'Technical', priority: 'Medium' });
      qc.invalidateQueries({ queryKey: ['admin-tickets'] });
      qc.invalidateQueries({ queryKey: ['ticket-analytics'] });
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to create ticket', type: 'error' }));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-slate-900">Support Ticket Management</h1>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-semibold rounded-lg self-start"
        >
          <Plus className="w-4 h-4" /> Create Ticket
        </button>
      </div>

      <div className="mc-stagger grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <MetricCard label="Total Tickets" value={analytics?.totalTickets ?? 0} icon={Ticket} />
        <MetricCard label="Open" value={analytics?.openTickets ?? 0} icon={AlertCircle} accent="text-rose-700 bg-rose-50" />
        <MetricCard label="In Progress" value={analytics?.inProgressTickets ?? 0} icon={Clock} accent="text-[#0284C7] bg-sky-50" />
        <MetricCard label="Resolved" value={analytics?.resolvedTickets ?? 0} icon={CheckCircle2} accent="text-emerald-700 bg-emerald-50" />
        <MetricCard label="Avg Resolution" value={`${analytics?.avgResolutionHours ?? 0}h`} icon={Clock} accent="text-indigo-700 bg-indigo-50" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard title="Tickets by Category" loading={loadingAnalytics} empty={!(analytics?.byCategory?.length)}>
          <AnalyticsBarChart data={analytics?.byCategory || []} xKey="name" bars={[{ key: 'count', label: 'Tickets', color: '#0F766E' }]} />
        </ChartCard>
        <ChartCard title="Monthly Ticket Trends" loading={loadingAnalytics} empty={!(analytics?.monthlyTrends?.length)}>
          <AnalyticsLineChart
            data={analytics?.monthlyTrends || []}
            xKey="period"
            lines={[
              { key: 'created', label: 'Created', color: '#0284C7' },
              { key: 'resolved', label: 'Resolved', color: '#10B981' },
            ]}
          />
        </ChartCard>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap gap-3 items-center">
        <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white">
          <option value="All">All Categories</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={priFilter} onChange={(e) => setPriFilter(e.target.value)} className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white">
          <option value="All">All Priorities</option>
          {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <select value={statFilter} onChange={(e) => setStatFilter(e.target.value)} className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white">
          <option value="All">All Statuses</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      {isLoading ? <SkeletonLoader /> : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600">
              <tr>
                <th className="px-5 py-3">Ticket ID</th>
                <th className="px-5 py-3">Subject</th>
                <th className="px-5 py-3">Requester</th>
                <th className="px-5 py-3">Branch</th>
                <th className="px-5 py-3">Priority</th>
                <th className="px-5 py-3">Assigned</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tickets.length === 0 ? (
                <tr><td colSpan={8} className="px-5 py-8 text-center text-slate-500">No tickets match the selected filters.</td></tr>
              ) : (
                tickets.map((t: any) => (
                  <tr key={t._id}>
                    <td className="px-5 py-3 font-bold text-[#0F766E]">{t.ticketRef}</td>
                    <td className="px-5 py-3 font-medium">{t.subject}<span className="block text-[11px] text-slate-400">{t.category}</span></td>
                    <td className="px-5 py-3">{t.user?.name}<span className="block text-[11px] text-slate-400 capitalize">{t.user?.role?.replace('_', ' ')}</span></td>
                    <td className="px-5 py-3">{t.branch?.name || 'Global'}</td>
                    <td className="px-5 py-3"><PriorityBadge priority={t.priority} /></td>
                    <td className="px-5 py-3 text-xs">{t.assignedTo?.name || 'Unassigned'}</td>
                    <td className="px-5 py-3"><StatusBadge status={t.status} /></td>
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openManage(t._id)}
                        className="px-3 py-1 text-xs font-semibold border border-sky-200 text-[#0284C7] rounded hover:bg-sky-50"
                      >
                        Manage
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(activeTicket)}
        title={`Manage Ticket — ${activeTicket?.ticketRef || ''}`}
        message={activeTicket?.subject || ''}
        confirmLabel="Save & Send"
        onConfirm={saveManagement}
        onCancel={() => { setActiveTicket(null); setReplyText(''); }}
      >
        {activeTicket && (
          <div className="space-y-3 text-xs">
            <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-1">
              <div><strong>Requester:</strong> {activeTicket.user?.name} ({activeTicket.user?.email})</div>
              <div><strong>Branch:</strong> {activeTicket.branch?.name || 'Global'} • <strong>Category:</strong> {activeTicket.category} • <strong>Priority:</strong> {activeTicket.priority}</div>
              {activeTicket.description && <p className="pt-1 text-slate-700">{activeTicket.description}</p>}
              {activeTicket.attachment?.dataUrl && (
                <a href={activeTicket.attachment.dataUrl} download={activeTicket.attachment.filename} className="inline-flex items-center gap-1 text-[#0284C7] font-semibold hover:underline pt-1">
                  <Paperclip className="w-3.5 h-3.5" /> {activeTicket.attachment.filename}
                </a>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Status</label>
                <select value={manageStatus} onChange={(e) => setManageStatus(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
                  {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Assign Staff</label>
                <select value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
                  <option value="">-- Unassigned --</option>
                  {staff.map((s: any) => <option key={s._id} value={s._id}>{s.name} ({s.role.replace('_', ' ')})</option>)}
                </select>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-600 mb-1">Resolution Notes</label>
              <input value={resolutionNotes} onChange={(e) => setResolutionNotes(e.target.value)} placeholder="Resolution summary..." className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" />
            </div>

            <div className="max-h-32 overflow-y-auto space-y-1.5">
              <span className="font-semibold text-slate-600 block">Conversation</span>
              {(activeTicket.messages || []).map((m: any) => (
                <div key={m._id} className="p-2 rounded bg-slate-50 border border-slate-200">
                  <strong>{m.sender?.name || 'User'}:</strong> {m.message}
                </div>
              ))}
            </div>

            {(activeTicket.history || []).length > 0 && (
              <div className="max-h-24 overflow-y-auto space-y-1 border-t border-slate-100 pt-2">
                <span className="font-semibold text-slate-600 block">Ticket History</span>
                {activeTicket.history.slice().reverse().map((h: any, idx: number) => (
                  <div key={idx} className="text-[11px] text-slate-500">
                    <strong>{h.action}</strong> by {h.byName || 'System'} — {h.note}
                  </div>
                ))}
              </div>
            )}

            <textarea rows={2} value={replyText} onChange={(e) => setReplyText(e.target.value)} placeholder="Optional reply to user..." className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={createOpen}
        title="Create Support Ticket"
        message="Submit an internal administrative or technical support ticket"
        confirmLabel="Submit Ticket"
        onConfirm={handleCreateAdminTicket}
        onCancel={() => setCreateOpen(false)}
      >
        <div className="space-y-2.5">
          <input value={newTicket.subject} onChange={(e) => setNewTicket({ ...newTicket, subject: e.target.value })} placeholder="Subject *" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          <div className="grid grid-cols-2 gap-2">
            <select value={newTicket.category} onChange={(e) => setNewTicket({ ...newTicket, category: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select value={newTicket.priority} onChange={(e) => setNewTicket({ ...newTicket, priority: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
          <textarea rows={3} value={newTicket.description} onChange={(e) => setNewTicket({ ...newTicket, description: e.target.value })} placeholder="Description" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        </div>
      </ConfirmDialog>
    </div>
  );
}
