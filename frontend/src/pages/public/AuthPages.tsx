import { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { LogIn, UserPlus, HeartPulse } from 'lucide-react';
import api from '../../services/api';
import { RootState, setCredentials, addToast } from '../../store/store';
import { getRoleHome } from '../../routes/ProtectedRoute';

const DEV_ACCOUNTS = [
  { label: 'Patient', email: 'john.doe@example.com', pass: 'Patient@123' },
  { label: 'Doctor', email: 'dr.sarah.chen@medcarehospital.org', pass: 'Doctor@123' },
  { label: 'Reception', email: 'reception.central@medcarehospital.org', pass: 'Reception@123' },
  { label: 'Branch Admin', email: 'admin.central@medcarehospital.org', pass: 'Admin@123' },
  { label: 'Super Admin', email: 'superadmin@medcarehospital.org', pass: 'SuperAdmin@123' },
];

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export function LoginPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, authChecked } = useSelector((s: RootState) => s.auth);
  const [params] = useSearchParams();
  const [error, setError] = useState('');
  const { register, handleSubmit, setValue, formState: { isSubmitting } } = useForm({ defaultValues: { email: '', password: '' } });

  useEffect(() => {
    if (authChecked && user?.role) {
      navigate(getRoleHome(user.role), { replace: true });
    }
  }, [authChecked, user, navigate]);

  const onSubmit = async (values: any) => {
    setError('');
    const parsed = loginSchema.safeParse(values);
    if (!parsed.success) {
      setError('Please enter a valid email and password.');
      return;
    }
    try {
      const res = await api.post('/auth/login', values);
      const authUser = res.data?.user;
      if (!authUser?.role) {
        setError('Unable to verify user role from server.');
        return;
      }
      queryClient.clear();
      dispatch(setCredentials({ user: authUser, accessToken: res.data.accessToken, refreshToken: res.data.refreshToken }));
      dispatch(addToast({ message: `Welcome back, ${authUser.name}`, type: 'success' }));
      navigate(getRoleHome(authUser.role), { replace: true });
    } catch (err: any) {
      setError(err.response?.data?.message || 'Login failed.');
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-12">
      <div className="mc-glass-modal mc-card-enter rounded-2xl border p-8">
        <div className="text-center mb-6">
          <div className="w-12 h-12 rounded-xl bg-teal-50 text-[#0F766E] flex items-center justify-center mx-auto mb-3">
            <HeartPulse className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Enterprise Portal Login</h1>
          <p className="text-xs text-slate-500 mt-1">5-Role Access: Patient, Doctor, Receptionist, Branch Admin, Super Admin</p>
        </div>

        {params.get('expired') === 'true' && (
          <div className="mc-dropdown-enter mb-4 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">Session expired. Please sign in again.</div>
        )}
        {error && <div className="mc-dropdown-enter mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">{error}</div>}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Email</label>
            <input {...register('email')} type="email" required className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Password</label>
            <input {...register('password')} type="password" required className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <button type="submit" disabled={isSubmitting} className="w-full py-2.5 bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-sm rounded-lg flex items-center justify-center gap-2">
            <LogIn className="w-4 h-4" /> {isSubmitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <p className="mt-4 text-center text-sm text-slate-600">
          New patient? <Link to="/register" className="text-[#0F766E] font-semibold hover:underline">Register here</Link>
        </p>

        {import.meta.env.DEV && (
          <div className="mt-6 pt-4 border-t border-slate-100">
            <p className="text-[11px] font-semibold uppercase text-slate-400 mb-2">Development Quick-Fill</p>
            <div className="flex flex-wrap gap-1.5">
              {DEV_ACCOUNTS.map((acc) => (
                <button
                  key={acc.label}
                  type="button"
                  onClick={() => {
                    setValue('email', acc.email);
                    setValue('password', acc.pass);
                  }}
                  className="px-2.5 py-1 text-xs rounded-md bg-slate-100 hover:bg-teal-50 hover:text-[#0F766E] text-slate-700 font-medium"
                >
                  {acc.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function RegisterPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const { register, handleSubmit, formState: { isSubmitting } } = useForm({
    defaultValues: { name: '', email: '', password: '', phone: '', gender: 'Prefer not to say', bloodGroup: 'Unknown' },
  });

  const onSubmit = async (values: any) => {
    setError('');
    try {
      const res = await api.post('/auth/register', values);
      dispatch(setCredentials({ user: res.data.user, accessToken: res.data.accessToken, refreshToken: res.data.refreshToken }));
      dispatch(addToast({ message: 'Patient account created!', type: 'success' }));
      navigate('/patient/dashboard');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Registration failed.');
    }
  };

  return (
    <div className="max-w-lg mx-auto px-4 py-12">
      <div className="mc-glass-modal mc-card-enter rounded-2xl border p-8">
        <h1 className="text-2xl font-bold text-slate-900">Patient Registration</h1>
        <p className="text-sm text-slate-500 mt-1">Create your patient account to book appointments and track queue tokens.</p>
        {error && <div className="mc-dropdown-enter mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">{error}</div>}
        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
          <input {...register('name')} required placeholder="Full Name" className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg" />
          <input {...register('email')} type="email" required placeholder="Email Address" className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg" />
          <div className="grid grid-cols-2 gap-3">
            <input {...register('password')} type="password" required minLength={6} placeholder="Password (min 6)" className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg" />
            <input {...register('phone')} placeholder="Phone" className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <select {...register('gender')} className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              <option value="Prefer not to say">Prefer not to say</option>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
              <option value="Other">Other</option>
            </select>
            <select {...register('bloodGroup')} className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              {['Unknown', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          </div>
          <button type="submit" disabled={isSubmitting} className="w-full py-2.5 bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-sm rounded-lg flex items-center justify-center gap-2">
            <UserPlus className="w-4 h-4" /> {isSubmitting ? 'Creating...' : 'Register as Patient'}
          </button>
        </form>
      </div>
    </div>
  );
}
