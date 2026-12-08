import { createContext, useCallback, useEffect, useMemo, useState } from "react";
import { getMe, loginUser, logoutUser, registerUser } from "../api/auth";
import { TOKEN_STORAGE_KEY } from "../api/client";

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_STORAGE_KEY));
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem(TOKEN_STORAGE_KEY)));

  const clearSession = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setUser(null);
  }, []);

  const refreshUser = useCallback(async () => {
    if (!localStorage.getItem(TOKEN_STORAGE_KEY)) {
      setUser(null);
      setLoading(false);
      return null;
    }
    try {
      const profile = await getMe();
      setUser(profile);
      return profile;
    } catch {
      clearSession();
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
    const data = await loginUser(credentials);
    localStorage.setItem(TOKEN_STORAGE_KEY, data.token);
    setToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(async (payload) => {
    const data = await registerUser(payload);
    localStorage.setItem(TOKEN_STORAGE_KEY, data.token);
    setToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      if (localStorage.getItem(TOKEN_STORAGE_KEY)) {
        await logoutUser();
      }
    } catch {
      // Clear local state even if the token was already invalidated server-side.
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const updateToken = useCallback((nextToken) => {
    if (!nextToken) return;
    localStorage.setItem(TOKEN_STORAGE_KEY, nextToken);
    setToken(nextToken);
  }, []);

  const value = useMemo(
    () => ({
      user,
      token,
      loading,
      isAuthenticated: Boolean(user && token),
      isModerator: Boolean(user?.is_moderator || user?.is_superuser || user?.role === "admin"),
      canSubmitPrices: Boolean(user?.can_submit_prices || user?.phone_verified || user?.is_moderator),
      login,
      register,
      logout,
      refreshUser,
      setUser,
      updateToken,
    }),
    [user, token, loading, login, register, logout, refreshUser, updateToken]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
