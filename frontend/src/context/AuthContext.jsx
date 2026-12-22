import { createContext, useCallback, useEffect, useMemo, useState } from "react";
import {
  confirmRegistration as confirmRegistrationApi,
  getMe,
  loginUser,
  logoutUser,
  startRegistration as startRegistrationApi,
} from "../api/auth";
import { ensureCsrfToken, setCsrfToken, setSessionActive } from "../api/client";

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const clearSession = useCallback(() => {
    setSessionActive(false);
    setUser(null);
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const profile = await getMe();
      setSessionActive(true);
      setUser(profile);
      return profile;
    } catch {
      clearSession();
      await ensureCsrfToken().catch(() => {});
      return null;
    } finally {
      setLoading(false);
    }
  }, [clearSession]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    const handleExpired = () => clearSession();
    window.addEventListener("btb:auth-expired", handleExpired);
    return () => window.removeEventListener("btb:auth-expired", handleExpired);
  }, [clearSession]);

  const login = useCallback(async (credentials) => {
    await ensureCsrfToken();
    const data = await loginUser(credentials);
    if (data?.csrfToken) setCsrfToken(data.csrfToken);
    setSessionActive(true);
    setUser(data.user);
    return data.user;
  }, []);

  const startRegistration = useCallback(async (payload) => {
    await ensureCsrfToken();
    return startRegistrationApi(payload);
  }, []);

  const confirmRegistration = useCallback(async (code) => {
    await ensureCsrfToken();
    const data = await confirmRegistrationApi(code);
    if (data?.csrfToken) setCsrfToken(data.csrfToken);
    setSessionActive(true);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutUser();
    } catch {
      // Clear local state even if the server session already expired.
    } finally {
      clearSession();
      await ensureCsrfToken(true).catch(() => {});
    }
  }, [clearSession]);

  const value = useMemo(
    () => ({
      user,
      loading,
      isAuthenticated: Boolean(user),
      isModerator: Boolean(user?.is_moderator || user?.is_superuser || user?.role === "admin"),
      isDriver: Boolean(user?.is_driver || user?.role === "driver"),
      isApprovedDriver: Boolean(user?.is_approved_driver),
      canSubmitPrices: Boolean(user?.can_submit_prices || user?.phone_verified || user?.is_moderator),
      canBookDrivers: Boolean(user?.can_book_drivers || user?.phone_verified || user?.is_moderator),
      login,
      startRegistration,
      confirmRegistration,
      logout,
      refreshUser,
      setUser,
    }),
    [user, loading, login, startRegistration, confirmRegistration, logout, refreshUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
