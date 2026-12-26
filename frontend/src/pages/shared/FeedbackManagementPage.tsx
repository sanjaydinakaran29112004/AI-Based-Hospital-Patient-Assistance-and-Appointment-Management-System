import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useDispatch, useSelector } from 'react-redux';
import { Star, MessageSquare, ThumbsUp, ThumbsDown, Clock, CheckCircle2 } from 'lucide-react';
import api from '../../services/api';
import { RootState, addToast } from '../../store/store';
import { MetricCard, SkeletonLoader, StatusBadge, ConfirmDialog } from '../../components/UI';
import { ChartCard, AnalyticsBarChart, AnalyticsLineChart, AnalyticsDonutChart } from '../../components/DashboardCharts';

const FEEDBACK_CATEGORIES = [
  'Doctor Consultation',
  'Nursing & Staff',
  'Appointment & Queue',
  'Billing',
  'Facilities',
  'General',
];

const FEEDBACK_STATUSES = ['Pending Review', 'Reviewed', 'Approved', 'Resolved', 'Hidden', 'Archived'];

function StarRow({ rating }: { rating: number }) {
  return (
    <span className="inline-flex items-center gap-0.5 text-amber-500" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={`w-3.5 h-3.5 ${n <= rating ? 'fill-amber-400 text-amber-500' : 'text-slate-300'}`} />
      ))}
    </span>
  );
}

export function PatientFeedbackPage() {
  const dispatch = useDispatch();
  const qc = useQueryClient();
  const [rating, setRating] = useState(5);
  const [category, setCategory] = useState('Doctor Consultation');
  const [doctor, setDoctor] = useState('');
  const [department, setDepartment] = useState('');
  const [appointment, setAppointment] = useState('');
  const [branch, setBranch] = useState('');
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { data: branches = [] } = useQuery({ queryKey: ['branches'], queryFn: async () => (await api.get('/branches')).data.data || [] });
  const { data: departments = [] } = useQuery({ queryKey: ['departments'], queryFn: async () => (await api.get('/departments')).data.data || [] });
  const { data: doctors = [] } = useQuery({ queryKey: ['fb-doctors'], queryFn: async () => (await api.get('/doctors')).data.data || [] });
  const { data: myApts = [] } = useQuery({ queryKey: ['fb-my-apts'], queryFn: async () => (await api.get('/appointments')).data.data || [] });

  const { data: items = [], isLoading, isError } = useQuery({
    queryKey: ['feedback'],
    queryFn: async () => (await api.get('/feedback')).data.data || [],
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.post('/feedback', {
        rating,
        category,
        comment,
        ...(doctor && { doctor }),
        ...(department && { department }),
        ...(appointment && { appointment }),
        ...(branch && { branch }),
      });
      dispatch(addToast({ message: 'Thank you! Your feedback has been submitted.', type: 'success' }));
      setComment('');
      setDoctor('');
      setDepartment('');
      setAppointment('');
      qc.invalidateQueries({ queryKey: ['feedback'] });
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to submit feedback', type: 'error' }));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Patient Feedback</h1>

      <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <h2 className="font-semibold text-slate-900 text-sm">Share Your Care Experience</h2>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">Overall Rating</label>
          <div className="flex items-center gap-2">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setRating(n)}
                className="p-1.5 rounded-lg border border-slate-200 hover:bg-amber-50"
                aria-label={`Rate ${n} stars`}
              >
                <Star className={`w-5 h-5 ${n <= rating ? 'fill-amber-400 text-amber-500' : 'text-slate-300'}`} />
              </button>
            ))}
            <span className="text-xs font-semibold text-slate-600 ml-1">{rating} / 5</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
            {FEEDBACK_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={department} onChange={(e) => setDepartment(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
            <option value="">-- Department (Optional) --</option>
            {departments.map((d: any) => <option key={d._id} value={d._id}>{d.name}</option>)}
          </select>
          <select value={doctor} onChange={(e) => setDoctor(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
            <option value="">-- Doctor (Optional) --</option>
            {doctors.map((d: any) => <option key={d._id} value={d._id}>Dr. {d.user?.name}</option>)}
          </select>
          <select value={appointment} onChange={(e) => setAppointment(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
            <option value="">-- Appointment Ref (Optional) --</option>
            {myApts.map((a: any) => <option key={a._id} value={a._id}>{a.appointmentRefId} ({a.appointmentDate})</option>)}
          </select>
          <select value={branch} onChange={(e) => setBranch(e.target.value)} className="sm:col-span-2 px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
            <option value="">-- Hospital Branch (Auto-detected from appointment or primary branch) --</option>
            {branches.map((b: any) => <option key={b._id} value={b._id}>{b.name}</option>)}
          </select>
        </div>

        <textarea
          required
          minLength={2}
          rows={3}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Tell us about your experience..."
          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
        />
        <button
          type="submit"
          disabled={submitting}
          className="px-5 py-2 bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white text-sm font-semibold rounded-lg"
        >
          {submitting ? 'Submitting...' : 'Submit Feedback'}
        </button>
      </form>

      {isLoading ? <SkeletonLoader /> : isError ? (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-xl p-4 text-sm">Failed to load your feedback history.</div>
      ) : items.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          You have not submitted any feedback yet.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((fb: any) => (
            <div key={fb._id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <StarRow rating={fb.rating} />
                  <span className="text-xs font-semibold text-slate-600">{fb.category}</span>
                  {fb.branch?.name && <span className="text-xs text-slate-400">• {fb.branch.name}</span>}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-400">{new Date(fb.createdAt).toLocaleDateString()}</span>
                  <StatusBadge status={fb.status} />
                </div>
              </div>
              <p className="text-sm text-slate-700">{fb.comment}</p>
              {fb.adminReply && (
                <div className="p-2.5 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-900">
                  <strong>Hospital Response:</strong> {fb.adminReply}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function AdminFeedbackPage() {
  const dispatch = useDispatch();
  const qc = useQueryClient();
  const user = useSelector((s: RootState) => s.auth.user);
  const selectedBranchId = useSelector((s: RootState) => s.auth.selectedBranchId);
  const isSuperAdmin = user?.role === 'super_admin';

  const [ratingFilter, setRatingFilter] = useState('All');
  const [catFilter, setCatFilter] = useState('All');
  const [statFilter, setStatFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('newest');

  const [activeFb, setActiveFb] = useState<any>(null);
  const [modStatus, setModStatus] = useState('Pending Review');
  const [adminReply, setAdminReply] = useState('');
  const [correctiveAction, setCorrectiveAction] = useState('');
  const [isPublic, setIsPublic] = useState(true);

  const { data: analytics, isLoading: loadingAnalytics } = useQuery({
    queryKey: ['feedback-analytics', selectedBranchId],
    queryFn: async () => (await api.get('/feedback/analytics', { params: selectedBranchId ? { branch: selectedBranchId } : {} })).data.data,
  });

  const { data: items = [], isLoading, isError } = useQuery({
    queryKey: ['admin-feedback', selectedBranchId, ratingFilter, catFilter, statFilter, search, sort],
    queryFn: async () =>
      (await api.get('/feedback', {
        params: {
          ...(selectedBranchId && { branch: selectedBranchId }),
          ...(ratingFilter !== 'All' && { rating: ratingFilter }),
          ...(catFilter !== 'All' && { category: catFilter }),
          ...(statFilter !== 'All' && { status: statFilter }),
          ...(search.trim() && { search: search.trim() }),
          sort,
        },
      })).data.data || [],
  });

  const openModal = (fb: any) => {
    setActiveFb(fb);
    setModStatus(fb.status);
    setAdminReply(fb.adminReply || '');
    setCorrectiveAction(fb.correctiveAction || '');
    setIsPublic(fb.isPublic !== false);
  };

  const saveModeration = async (overridePayload?: Record<string, any>) => {
    if (!activeFb) return;
    try {
      const res = await api.patch(`/feedback/${activeFb._id}/status`, overridePayload || {
        status: modStatus,
        adminReply,
        correctiveAction,
        isPublic,
      });
      dispatch(addToast({ message: 'Feedback moderation updated', type: 'success' }));
      setActiveFb(res.data.data);
      qc.invalidateQueries({ queryKey: ['admin-feedback'] });
      qc.invalidateQueries({ queryKey: ['feedback-analytics'] });
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to update feedback', type: 'error' }));
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Patient Feedback Management</h1>

      <div className="mc-stagger grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
        <MetricCard label="Total Feedback" value={analytics?.totalFeedback ?? 0} icon={MessageSquare} />
        <MetricCard label="Average Rating" value={`${analytics?.averageRating ?? 0} ★`} icon={Star} accent="text-amber-700 bg-amber-50" />
        <MetricCard label="Positive (4-5★)" value={analytics?.positiveCount ?? 0} icon={ThumbsUp} accent="text-emerald-700 bg-emerald-50" />
        <MetricCard label="Negative (1-2★)" value={analytics?.negativeCount ?? 0} icon={ThumbsDown} accent="text-rose-700 bg-rose-50" />
        <MetricCard label="Pending Reviews" value={analytics?.pendingCount ?? 0} icon={Clock} accent="text-[#0284C7] bg-sky-50" />
        <MetricCard label="Reviewed" value={analytics?.reviewedCount ?? 0} icon={CheckCircle2} accent="text-indigo-700 bg-indigo-50" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard title="Rating Distribution" loading={loadingAnalytics} empty={!(analytics?.ratingDistribution?.length)}>
          <AnalyticsBarChart data={analytics?.ratingDistribution || []} xKey="rating" bars={[{ key: 'count', label: 'Responses', color: '#F59E0B' }]} />
        </ChartCard>
        <ChartCard title="Monthly Feedback Trends" loading={loadingAnalytics} empty={!(analytics?.monthlyTrends?.length)}>
          <AnalyticsLineChart
            data={analytics?.monthlyTrends || []}
            xKey="period"
            lines={[
              { key: 'count', label: 'Submissions', color: '#0284C7' },
              { key: 'avgRating', label: 'Avg Rating', color: '#0F766E' },
            ]}
          />
        </ChartCard>
        <ChartCard title="Category-Wise Ratings" loading={loadingAnalytics} empty={!(analytics?.categoryRatings?.length)}>
          <AnalyticsBarChart data={analytics?.categoryRatings || []} xKey="name" bars={[{ key: 'avgRating', label: 'Avg Rating', color: '#0F766E' }]} />
        </ChartCard>
        <ChartCard title="Positive vs Negative Sentiment" loading={loadingAnalytics} empty={!(analytics?.sentimentBreakdown?.length)}>
          <AnalyticsDonutChart data={analytics?.sentimentBreakdown || []} />
        </ChartCard>
        {isSuperAdmin && !selectedBranchId && (
          <ChartCard title="Branch-Wise Satisfaction Comparison" loading={loadingAnalytics} empty={!(analytics?.branchComparison?.length)}>
            <AnalyticsBarChart data={analytics?.branchComparison || []} xKey="name" bars={[{ key: 'avgRating', label: 'Avg Rating', color: '#6366F1' }]} />
          </ChartCard>
        )}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap gap-3 items-center">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search patient or comment..."
          className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white min-w-[200px]"
        />
        <select value={ratingFilter} onChange={(e) => setRatingFilter(e.target.value)} className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white">
          <option value="All">All Ratings</option>
          {[5, 4, 3, 2, 1].map((r) => <option key={r} value={String(r)}>{r} Stars</option>)}
        </select>
        <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white">
          <option value="All">All Categories</option>
          {FEEDBACK_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={statFilter} onChange={(e) => setStatFilter(e.target.value)} className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white">
          <option value="All">All Statuses</option>
          {FEEDBACK_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value)} className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white">
          <option value="newest">Newest First</option>
          <option value="oldest">Oldest First</option>
          <option value="highest">Highest Rating</option>
          <option value="lowest">Lowest Rating</option>
        </select>
      </div>

      {isLoading ? <SkeletonLoader /> : isError ? (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-xl p-4 text-sm">Failed to load patient feedback.</div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600">
              <tr>
                <th className="px-5 py-3">Patient</th>
                <th className="px-5 py-3">Rating</th>
                <th className="px-5 py-3">Category & Branch</th>
                <th className="px-5 py-3">Comment</th>
                <th className="px-5 py-3">Date</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                    No patient feedback records found for the current filters.
                  </td>
                </tr>
              ) : (
                items.map((fb: any) => (
                  <tr key={fb._id}>
                    <td className="px-5 py-3 font-medium">{fb.patient?.user?.name || 'Patient'}</td>
                    <td className="px-5 py-3"><StarRow rating={fb.rating} /></td>
                    <td className="px-5 py-3 text-xs">
                      <span className="font-semibold text-slate-700 block">{fb.category}</span>
                      <span className="text-slate-400">{fb.branch?.name || 'Unassigned'}</span>
                    </td>
                    <td className="px-5 py-3 max-w-xs truncate text-slate-600">{fb.comment}</td>
                    <td className="px-5 py-3 text-xs text-slate-500">{new Date(fb.createdAt).toLocaleDateString()}</td>
                    <td className="px-5 py-3"><StatusBadge status={fb.status} /></td>
                    <td className="px-5 py-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openModal(fb)}
                        className="px-2.5 py-1 text-xs font-semibold border border-sky-200 text-[#0284C7] rounded hover:bg-sky-50"
                      >
                        View Details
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
        open={Boolean(activeFb)}
        title="Patient Feedback Moderation"
        message={`${activeFb?.patient?.user?.name || 'Patient'} • ${activeFb?.rating || 0}/5 ★`}
        confirmLabel="Save Moderation"
        onConfirm={() => saveModeration()}
        onCancel={() => setActiveFb(null)}
      >
        {activeFb && (
          <div className="space-y-3 text-xs">
            <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-1">
              <div className="flex justify-between">
                <span><strong>Category:</strong> {activeFb.category}</span>
                <span><strong>Branch:</strong> {activeFb.branch?.name || 'Unassigned'}</span>
              </div>
              {activeFb.doctor?.user?.name && <div><strong>Doctor:</strong> Dr. {activeFb.doctor.user.name}</div>}
              {activeFb.department?.name && <div><strong>Department:</strong> {activeFb.department.name}</div>}
              {activeFb.appointment?.appointmentRefId && <div><strong>Appointment:</strong> {activeFb.appointment.appointmentRefId}</div>}
              <p className="pt-1 text-slate-800">{activeFb.comment}</p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => saveModeration({ status: 'Reviewed' })} className="px-2.5 py-1 rounded border border-sky-200 bg-sky-50 text-sky-700 font-semibold">
                Mark as Reviewed
              </button>
              <button type="button" onClick={() => saveModeration({ status: 'Hidden', isPublic: false })} className="px-2.5 py-1 rounded border border-slate-300 bg-slate-100 text-slate-700 font-semibold">
                Hide from Public Display
              </button>
              <button type="button" onClick={() => saveModeration({ status: 'Resolved', correctiveAction, adminReply })} className="px-2.5 py-1 rounded border border-emerald-200 bg-emerald-50 text-emerald-700 font-semibold">
                Resolve Feedback
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Status</label>
                <select value={modStatus} onChange={(e) => setModStatus(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
                  {FEEDBACK_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <label className="flex items-center gap-2 pt-5 font-medium text-slate-700">
                <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} />
                Visible on Public Display
              </label>
            </div>

            <div>
              <label className="block font-semibold text-slate-600 mb-1">Reply to Patient</label>
              <textarea rows={2} value={adminReply} onChange={(e) => setAdminReply(e.target.value)} placeholder="Write a response to the patient..." className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" />
            </div>

            <div>
              <label className="block font-semibold text-slate-600 mb-1">Corrective / Improvement Action</label>
              <textarea rows={2} value={correctiveAction} onChange={(e) => setCorrectiveAction(e.target.value)} placeholder="Record internal corrective action..." className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" />
            </div>

            {(activeFb.moderationHistory || []).length > 0 && (
              <div className="max-h-24 overflow-y-auto space-y-1 border-t border-slate-100 pt-2">
                <span className="font-semibold text-slate-600 block">Moderation History</span>
                {activeFb.moderationHistory.slice().reverse().map((h: any, idx: number) => (
                  <div key={idx} className="text-[11px] text-slate-500">
                    <strong>{h.action}</strong> by {h.byName || 'System'} — {h.note}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}
