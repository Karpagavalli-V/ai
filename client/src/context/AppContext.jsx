import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { fetchHealth } from '../services/recallService.js';

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [health, setHealth] = useState({
    loading: true,
    connected: false,
    status: 'checking',
    databaseStatus: 'unknown',
    lastChecked: null,
  });

  const refreshHealth = useCallback(async () => {
    try {
      const data = await fetchHealth();
      setHealth({
        loading: false,
        connected: data?.status === 'healthy' && data?.database?.status === 'connected',
        status: data?.status || 'unknown',
        databaseStatus: data?.database?.status || 'unknown',
        databaseName: data?.database?.name || null,
        lastChecked: new Date().toISOString(),
      });
    } catch {
      setHealth({
        loading: false,
        connected: false,
        status: 'offline',
        databaseStatus: 'disconnected',
        databaseName: null,
        lastChecked: new Date().toISOString(),
      });
    }
  }, []);

  useEffect(() => {
    refreshHealth();
  }, [refreshHealth]);

  return (
    <AppContext.Provider
      value={{
        sidebarOpen,
        setSidebarOpen,
        health,
        refreshHealth,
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
