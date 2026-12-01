import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { clearPersistedQueryCache } from '../components/system/queryPersistence';
import { apiConfigError } from '../services/apiClient';
import { subscribeAuthState } from '../services/authEvents';
import * as authService from '../services/authService';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState(null);
  const [initializing, setInitializing] = useState(true);
  const activeUserIdRef = useRef(null);

  const applySession = useCallback(
    (nextSession) => {
      const nextUserId = nextSession?.user?.id ?? null;
      const previousUserId = activeUserIdRef.current;
      // Cold start (no previous user) must keep the cache restored from storage;
      // only wipe it on logout or a real user switch.
      const userSwitched = previousUserId !== null && previousUserId !== nextUserId;
      if (!nextSession || userSwitched) {
        queryClient.clear();
        if (!nextSession) {
          clearPersistedQueryCache().catch(() => undefined);
        }
      }
      activeUserIdRef.current = nextUserId;
      setSession(nextSession);
    },
    [queryClient],
  );

  const updateUser = useCallback((nextUser) => {
    if (!nextUser) return;
    setSession((current) =>
      current
        ? {
            ...current,
            user: { ...current.user, ...nextUser },
          }
        : current,
    );
  }, []);

  useEffect(() => {
    let mounted = true;

    if (apiConfigError) {
      setInitializing(false);
      return undefined;
    }

    const unsubscribe = subscribeAuthState((event) => {
      if (!mounted) return;
      if (event.type === 'session') {
        applySession(event.session);
        setInitializing(false);
        return;
      }
      if (event.type === 'tokens') {
        setSession((current) =>
          current
            ? {
                ...current,
                accessToken: event.tokens.accessToken,
                refreshToken: event.tokens.refreshToken,
              }
            : current,
        );
        return;
      }
      if (event.type === 'invalidated') {
        applySession(null);
        setInitializing(false);
      }
    });

    authService
      .getSession()
      .then((value) => mounted && applySession(value))
      .catch(() => mounted && applySession(null))
      .finally(() => mounted && setInitializing(false));

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [applySession]);

  const value = useMemo(
    () => ({
      session,
      user: session?.user ?? null,
      initializing,
      configurationError: apiConfigError,
      signIn: authService.signIn,
      signUp: authService.signUp,
      signOut: authService.signOut,
      updateUser,
    }),
    [session, initializing, updateUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
