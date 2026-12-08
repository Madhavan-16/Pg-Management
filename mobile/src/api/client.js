import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';

function resolveApiUrl() {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL;
  // In development, reuse the LAN IP of the machine running the Expo dev server.
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return host ? `http://${host}:8000/api/v1` : 'http://localhost:8000/api/v1';
}

export const API_URL = resolveApiUrl();

const ACCESS_KEY = 'pgms.accessToken';
const REFRESH_KEY = 'pgms.refreshToken';

export const tokenStore = {
  async get() {
    const [[, access], [, refresh]] = await AsyncStorage.multiGet([ACCESS_KEY, REFRESH_KEY]);
    return { access, refresh };
  },
  async set({ access_token, refresh_token }) {
    await AsyncStorage.multiSet([
      [ACCESS_KEY, access_token],
      [REFRESH_KEY, refresh_token],
    ]);
  },
  async clear() {
    await AsyncStorage.multiRemove([ACCESS_KEY, REFRESH_KEY]);
  },
};

const api = axios.create({ baseURL: API_URL, timeout: 20000 });

let onSessionExpired = () => {};
export const setSessionExpiredHandler = (handler) => {
  onSessionExpired = handler;
};

api.interceptors.request.use(async (config) => {
  const { access } = await tokenStore.get();
  if (access) config.headers.Authorization = `Bearer ${access}`;
  return config;
});

let refreshPromise = null;

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    const isAuthCall = original?.url?.includes('/auth/login') || original?.url?.includes('/auth/refresh');
    if (error.response?.status !== 401 || isAuthCall || original._retried) {
      return Promise.reject(error);
    }
    original._retried = true;
    try {
      refreshPromise ??= (async () => {
        const { refresh } = await tokenStore.get();
        if (!refresh) throw new Error('No refresh token');
        const { data } = await axios.post(`${API_URL}/auth/refresh`, { refresh_token: refresh });
        await tokenStore.set(data);
      })().finally(() => {
        refreshPromise = null;
      });
      await refreshPromise;
      return api(original);
    } catch (refreshError) {
      await tokenStore.clear();
      onSessionExpired();
      return Promise.reject(refreshError);
    }
  },
);

export function errorMessage(error, fallback = 'Something went wrong') {
  const detail = error?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail) && detail.length) {
    return detail.map((d) => `${d.loc?.filter((p) => p !== 'body').join('.')}: ${d.msg}`).join('\n');
  }
  if (error?.code === 'ERR_NETWORK') return `Cannot reach the server at ${API_URL}`;
  return error?.message || fallback;
}

export default api;
