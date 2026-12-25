import { configureStore, createSlice, PayloadAction } from '@reduxjs/toolkit';
import { AuthUser, ToastItem } from '../types';

const savedUser = localStorage.getItem('medcare_user');

const authSlice = createSlice({
  name: 'auth',
  initialState: {
    user: savedUser ? (JSON.parse(savedUser) as AuthUser) : null,
    selectedBranchId: '' as string,
  },
  reducers: {
    setCredentials(state, action: PayloadAction<{ user: AuthUser; accessToken: string; refreshToken: string }>) {
      state.user = action.payload.user;
      localStorage.setItem('medcare_access_token', action.payload.accessToken);
      localStorage.setItem('medcare_refresh_token', action.payload.refreshToken);
      localStorage.setItem('medcare_user', JSON.stringify(action.payload.user));
    },
    clearCredentials(state) {
      state.user = null;
      localStorage.removeItem('medcare_access_token');
      localStorage.removeItem('medcare_refresh_token');
      localStorage.removeItem('medcare_user');
    },
    setSelectedBranch(state, action: PayloadAction<string>) {
      state.selectedBranchId = action.payload;
    },
  },
});

const uiSlice = createSlice({
  name: 'ui',
  initialState: {
    toasts: [] as ToastItem[],
    sidebarCollapsed: false,
  },
  reducers: {
    addToast(state, action: PayloadAction<{ message: string; type?: 'success' | 'error' | 'info' }>) {
      state.toasts.push({
        id: Date.now() + Math.random(),
        message: action.payload.message,
        type: action.payload.type || 'info',
      });
    },
    removeToast(state, action: PayloadAction<number>) {
      state.toasts = state.toasts.filter((t) => t.id !== action.payload);
    },
    toggleSidebar(state) {
      state.sidebarCollapsed = !state.sidebarCollapsed;
    },
  },
});

export const { setCredentials, clearCredentials, setSelectedBranch } = authSlice.actions;
export const { addToast, removeToast, toggleSidebar } = uiSlice.actions;

export const store = configureStore({
  reducer: {
    auth: authSlice.reducer,
    ui: uiSlice.reducer,
  },
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
