import { configureStore, createSlice, PayloadAction } from '@reduxjs/toolkit';
import { AuthUser, ToastItem } from '../types';
import {
  clearAuthSession,
  getAccessToken,
  getStoredUser,
  setAuthSession,
  setStoredUser,
} from '../services/authStorage';

const savedToken = getAccessToken();
const parsedSavedUser = savedToken ? getStoredUser() : null;

const authSlice = createSlice({
  name: 'auth',
  initialState: {
    user: parsedSavedUser,
    authChecked: !savedToken,
    selectedBranchId: '' as string,
  },
  reducers: {
    setCredentials(state, action: PayloadAction<{ user: AuthUser; accessToken: string; refreshToken: string }>) {
      state.user = action.payload.user;
      state.authChecked = true;
      state.selectedBranchId = '';
      setAuthSession(action.payload.user, action.payload.accessToken, action.payload.refreshToken);
    },
    setValidatedUser(state, action: PayloadAction<AuthUser>) {
      state.user = action.payload;
      state.authChecked = true;
      setStoredUser(action.payload);
    },
    clearCredentials(state) {
      state.user = null;
      state.authChecked = true;
      state.selectedBranchId = '';
      clearAuthSession();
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

export const { setCredentials, setValidatedUser, clearCredentials, setSelectedBranch } = authSlice.actions;
export const { addToast, removeToast, toggleSidebar } = uiSlice.actions;

export const store = configureStore({
  reducer: {
    auth: authSlice.reducer,
    ui: uiSlice.reducer,
  },
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
