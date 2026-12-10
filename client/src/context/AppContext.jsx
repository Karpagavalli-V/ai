import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  getStoredAuthToken,
  setStoredAuthToken,
} from '../services/apiClient.js';
import {
  fetchCurrentUser,
  fetchHealth,
  fetchOperators,
  loginOperator,
  logoutOperator,
} from '../services/recallService.js';

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [health, setHealth] = useState({
    loading: true,
    connected: false,
    status: 'checking',
    databaseStatus: 'unknown',
    databaseName: null,
    agentModel: null,
    apiKeyConfigured: false,
    uptimeSeconds: null,
    phase: null,
    lastChecked: null,
  });

  const [auth, setAuth] = useState({
    loading: true,
    user: null,
    operators: [],
  });
  const [signInOpen, setSignInOpen] = useState(false);

  const refreshHealth = useCallback(async () => {
    try {
      const data = await fetchHealth();
      setHealth({
        loading: false,
        connected: data?.status === 'healthy' && data?.database?.status === 'connected',
        status: data?.status || 'unknown',
        databaseStatus: data?.database?.status || 'unknown',
        databaseName: data?.database?.name || null,
        agentModel: data?.agent?.model || null,
        apiKeyConfigured: Boolean(data?.agent?.apiKeyConfigured),
        uptimeSeconds: data?.uptimeSeconds ?? null,
        phase: data?.phase || null,
        lastChecked: new Date().toISOString(),
      });
    } catch {
      setHealth({
        loading: false,
        connected: false,
        status: 'offline',
        databaseStatus: 'disconnected',
        databaseName: null,
        agentModel: null,
        apiKeyConfigured: false,
        uptimeSeconds: null,
        phase: null,
        lastChecked: new Date().toISOString(),
      });
    }
  }, []);

  const refreshAuth = useCallback(async () => {
    let operators = [];
    try {
      operators = await fetchOperators();
    } catch {
      operators = [];
    }

    const token = getStoredAuthToken();
    if (!token) {
      setAuth({ loading: false, user: null, operators });
      return;
    }

    try {
      const user = await fetchCurrentUser();
      setAuth({ loading: false, user, operators });
    } catch {
      setStoredAuthToken('');
      setAuth({ loading: false, user: null, operators });
    }
  }, []);

  const signIn = useCallback(async ({ identifier, email, password }) => {
    const result = await loginOperator({ identifier, email, password });
    setStoredAuthToken(result.token);
    setAuth((prev) => ({
      ...prev,
      loading: false,
      user: result.user,
    }));
    setSignInOpen(false);
    return result.user;
  }, []);

  const signOut = useCallback(async () => {
    try {
      await logoutOperator();
    } catch {
      // Ignore network errors on sign-out and clear local session anyway.
    }
    setStoredAuthToken('');
    setAuth((prev) => ({
      ...prev,
      user: null,
    }));
  }, []);

  useEffect(() => {
    refreshHealth();
    refreshAuth();
  }, [refreshHealth, refreshAuth]);

  return (
    <AppContext.Provider
      value={{
        sidebarOpen,
        setSidebarOpen,
        health,
        refreshHealth,
        auth,
        refreshAuth,
        signIn,
        signOut,
        signInOpen,
        setSignInOpen,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useAppContext() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useAppContext must be used within an AppProvider');
  }
  return context;
}
