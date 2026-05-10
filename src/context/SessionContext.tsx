import React, { createContext, useContext, useEffect, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { ListSession } from '../types';

const SESSION_KEY = 'shelfmatch_session';

interface SessionContextType {
  session: ListSession | null;
  loading: boolean;
  saveSession: (session: ListSession) => Promise<void>;
  clearSession: () => Promise<void>;
}

const SessionContext = createContext<SessionContextType>({
  session: null,
  loading: true,
  saveSession: async () => {},
  clearSession: async () => {},
});

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<ListSession | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    SecureStore.getItemAsync(SESSION_KEY)
      .then((raw) => {
        if (raw) setSession(JSON.parse(raw) as ListSession);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const saveSession = async (s: ListSession) => {
    await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(s));
    setSession(s);
  };

  const clearSession = async () => {
    await SecureStore.deleteItemAsync(SESSION_KEY);
    setSession(null);
  };

  return (
    <SessionContext.Provider value={{ session, loading, saveSession, clearSession }}>
      {children}
    </SessionContext.Provider>
  );
}

export const useSession = () => useContext(SessionContext);
