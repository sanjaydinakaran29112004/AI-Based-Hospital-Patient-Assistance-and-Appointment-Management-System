import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useDispatch } from 'react-redux';
import { Bell, CheckCheck, Trash2 } from 'lucide-react';
import api from '../../services/api';
import { addToast } from '../../store/store';
import { SkeletonLoader, EmptyState } from '../../components/UI';

export default function NotificationsPage() {
  const dispatch = useDispatch();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => (await api.get('/notifications')).data,
  });

  const notifications = data?.data || [];

  const markRead = async (id: string) => {
    await api.patch(`/notifications/${id}/read`);
    qc.invalidateQueries({ queryKey: ['notifications'] });
  };

  const markAllRead = async () => {
    await api.patch('/notifications/read-all');
    dispatch(addToast({ message: 'All notifications marked as read', type: 'success' }));
    qc.invalidateQueries({ queryKey: ['notifications'] });
  };

  const deleteOne = async (id: string) => {
    await api.delete(`/notifications/${id}`);
    qc.invalidateQueries({ queryKey: ['notifications'] });
  };

  const clearAll = async () => {
    await api.delete('/notifications');
    dispatch(addToast({ message: 'All notifications cleared', type: 'success' }));
    qc.invalidateQueries({ queryKey: ['notifications'] });
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Notification Center</h1>
          <p className="text-sm text-slate-500">Unread: {data?.unreadCount ?? 0}</p>
        </div>
        {notifications.length > 0 && (
          <div className="flex gap-2">
            <button onClick={markAllRead} className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white hover:bg-slate-50 inline-flex items-center gap-1.5">
              <CheckCheck className="w-4 h-4 text-[#0F766E]" /> Mark All Read
            </button>
            <button onClick={clearAll} className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-rose-200 text-rose-700 bg-white hover:bg-rose-50 inline-flex items-center gap-1.5">
              <Trash2 className="w-4 h-4" /> Clear All
            </button>
          </div>
        )}
      </div>

      {isLoading ? <SkeletonLoader /> : notifications.length === 0 ? <EmptyState title="No notifications" /> : (
        <div className="mc-stagger space-y-3">
          {notifications.map((n: any) => (
            <div key={n._id} className={`mc-card-enter mc-card-hover rounded-2xl border p-4 flex items-start justify-between gap-4 ${n.isRead ? 'mc-glass-panel' : 'bg-teal-50/65 backdrop-blur-md border-teal-200/80 shadow-sm'}`}>
              <div className="flex items-start gap-3">
                <Bell className="w-5 h-5 text-[#0F766E] shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">{n.title}</h3>
                  <p className="text-sm text-slate-600 mt-0.5">{n.message}</p>
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                {!n.isRead && (
                  <button onClick={() => markRead(n._id)} className="text-xs font-semibold text-[#0F766E] hover:underline">
                    Mark Read
                  </button>
                )}
                <button onClick={() => deleteOne(n._id)} className="text-xs font-semibold text-rose-600 hover:underline">
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
