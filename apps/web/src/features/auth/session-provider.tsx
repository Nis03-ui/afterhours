"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { SessionController } from "./session-controller";
import type { Credentials, SessionState } from "./types";

interface SessionContextValue {
  state: SessionState;
  refreshSession: () => Promise<SessionState>;
  login: (credentials: Credentials) => Promise<void>;
  register: (credentials: Credentials) => ReturnType<SessionController["register"]>;
  logout: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [controller] = useState(() => new SessionController());
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getServerSnapshot,
  );

  useEffect(() => {
    void controller.bootstrap();
    const revalidateWhenVisible = () => {
      if (document.visibilityState === "visible") {
        void controller.revalidateSession();
      }
    };
    document.addEventListener("visibilitychange", revalidateWhenVisible);

    return () => {
      document.removeEventListener("visibilitychange", revalidateWhenVisible);
    };
  }, [controller]);

  const value = useMemo<SessionContextValue>(
    () => ({
      state,
      refreshSession: controller.refreshSession,
      login: controller.login,
      register: controller.register,
      logout: controller.logout,
    }),
    [controller, state],
  );

  return (
    <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
  );
}

export function useSession(): SessionContextValue {
  const session = useContext(SessionContext);
  if (!session) {
    throw new Error("useSession must be used within a SessionProvider.");
  }
  return session;
}
