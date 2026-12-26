import { useState, useRef, useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Pencil, Check, X } from 'lucide-react';
import api from '../services/api';
import { RootState, setValidatedUser, addToast } from '../store/store';

function getInitials(name?: string): string {
  if (!name) return 'U';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function ProfileMenu() {
  const user = useSelector((s: RootState) => s.auth.user);
  const dispatch = useDispatch();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [nameInput, setNameInput] = useState(user?.name || '');
  const [saving, setSaving] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setNameInput(user?.name || '');
  }, [user?.name]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setEditing(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setEditing(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  if (!user) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (trimmed.length < 2) {
      dispatch(addToast({ message: 'Full name must be at least 2 characters.', type: 'error' }));
      return;
    }
    setSaving(true);
    try {
      const res = await api.put('/auth/profile', { name: trimmed });
      if (res.data?.user) {
        dispatch(setValidatedUser(res.data.user));
      }
      dispatch(addToast({ message: 'Profile updated successfully', type: 'success' }));
      setEditing(false);
    } catch (err: any) {
      dispatch(addToast({ message: err.response?.data?.message || 'Failed to update profile.', type: 'error' }));
    } finally {
      setSaving(false);
    }
  };

  const initials = getInitials(user.name);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Open user profile"
        title={`${user.name} (${user.email})`}
        className="w-9 h-9 rounded-full bg-[#0F766E] hover:bg-[#115E59] hover:scale-105 text-white text-xs font-bold flex items-center justify-center overflow-hidden ring-2 ring-transparent hover:ring-teal-200 transition-all duration-200 focus:outline-none focus:ring-teal-300 shrink-0 cursor-pointer"
      >
        {user.avatarUrl ? (
          <img src={user.avatarUrl} alt={user.name} className="w-full h-full object-cover" />
        ) : (
          <span>{initials}</span>
        )}
      </button>

      {open && (
        <div className="mc-glass-dropdown mc-dropdown-enter origin-top-right absolute right-0 mt-2 w-72 sm:w-80 rounded-xl border z-50 overflow-hidden">
          <div className="p-5 text-center border-b border-slate-100">
            <div className="w-14 h-14 rounded-full bg-[#0F766E] text-white text-lg font-bold flex items-center justify-center mx-auto overflow-hidden shadow-xs">
              {user.avatarUrl ? (
                <img src={user.avatarUrl} alt={user.name} className="w-full h-full object-cover" />
              ) : (
                <span>{initials}</span>
              )}
            </div>
            <p className="mt-2.5 text-[11px] uppercase tracking-wider font-semibold text-[#0284C7]">
              {user.role.replace('_', ' ')}
            </p>

            {editing ? (
              <form onSubmit={handleSave} className="mt-3 space-y-2.5 text-left">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">Email Address (Read-Only)</label>
                  <input
                    type="email"
                    disabled
                    readOnly
                    value={user.email}
                    className="w-full px-3 py-1.5 text-xs border border-slate-200 bg-slate-50 text-slate-500 rounded-lg cursor-not-allowed"
                  />
                </div>
                <div className="flex gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={saving}
                    className="flex-1 py-1.5 px-3 bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save Changes'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(false);
                      setNameInput(user.name);
                    }}
                    className="py-1.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg inline-flex items-center justify-center"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </form>
            ) : (
              <>
                <h3 className="mt-1 text-base font-semibold text-slate-900 truncate">{user.name}</h3>
                <p className="mt-0.5 text-xs text-slate-500 truncate">{user.email}</p>
              </>
            )}
          </div>

          {!editing && (
            <div className="p-2 bg-white/45 border-t border-white/60">
              <button
                type="button"
                onClick={() => {
                  setNameInput(user.name);
                  setEditing(true);
                }}
                className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-[#0F766E] hover:bg-teal-50 flex items-center justify-center gap-1.5 transition"
              >
                <Pencil className="w-3.5 h-3.5" /> Edit Profile
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
