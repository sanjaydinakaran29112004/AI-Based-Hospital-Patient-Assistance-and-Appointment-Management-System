import { AuthUser } from '../types';

const ACCESS_TOKEN_KEY = 'medcare_access_token';
const REFRESH_TOKEN_KEY = 'medcare_refresh_token';
const USER_KEY = 'medcare_user';

// Clear any legacy shared localStorage auth keys so tabs never leak or inherit stale sessions
function purgeLegacySharedStorage() {
  try {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch {
    // Ignore storage access errors
  }
}

purgeLegacySharedStorage();

export function getAccessToken(): string | null {
  return sessionStorage.getItem(ACCESS_TOKEN_KEY);
}

export function getRefreshToken(): string | null {
  return sessionStorage.getItem(REFRESH_TOKEN_KEY);
}

export function getStoredUser(): AuthUser | null {
  const raw = sessionStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    sessionStorage.removeItem(USER_KEY);
    return null;
  }
}

export function setAuthTokens(accessToken: string, refreshToken: string) {
  sessionStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
  sessionStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
}

export function setStoredUser(user: AuthUser) {
  sessionStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function setAuthSession(user: AuthUser, accessToken: string, refreshToken: string) {
  setAuthTokens(accessToken, refreshToken);
  setStoredUser(user);
}

export function clearAuthSession() {
  sessionStorage.removeItem(ACCESS_TOKEN_KEY);
  sessionStorage.removeItem(REFRESH_TOKEN_KEY);
  sessionStorage.removeItem(USER_KEY);
  purgeLegacySharedStorage();
}
