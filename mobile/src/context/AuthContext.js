import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import api, { setSessionExpiredHandler, tokenStore } from '../api/client';
import { registerForPushNotifications, unregisterPushToken } from '../notifications';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);

  const clearSession = useCallback(async () => {
    await tokenStore.clear();
    setUser(null);
  }, []);

  useEffect(() => {
    setSessionExpiredHandler(() => setUser(null));
    (async () => {
      const { access } = await tokenStore.get();
      if (access) {
        try {
          const { data } = await api.get('/auth/me');
          setUser(data);
        } catch {
          await tokenStore.clear();
        }
      }
      setBooting(false);
    })();
  }, []);

  useEffect(() => {
    if (user) registerForPushNotifications();
  }, [user]);

  const login = useCallback(async (username, password) => {
    const { data } = await api.post('/auth/login', { username: username.trim(), password });
    await tokenStore.set(data);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    await unregisterPushToken();
    await clearSession();
  }, [clearSession]);

  const value = useMemo(
    () => ({ user, booting, login, logout, isStaff: user?.role === 'admin' || user?.role === 'manager' }),
    [user, booting, login, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
