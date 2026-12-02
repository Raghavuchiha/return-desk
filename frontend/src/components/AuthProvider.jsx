"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

const AuthContext = createContext(null);

export function useAuth() {
  return useContext(AuthContext);
}

export default function AuthProvider({ children }) {
  const [auth, setAuth] = useState({ loading: true, staff: null, error: "" });

  useEffect(() => {
    if (!supabase) return;
    let controller;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "TOKEN_REFRESHED") return;
      controller?.abort();
      if (!session) {
        setAuth({ loading: false, staff: null, error: "" });
        return;
      }

      controller = new AbortController();
      const { signal } = controller;
      setAuth({ loading: true, staff: null, error: "" });
      fetch("/api/auth/me", {
        cache: "no-store",
        signal,
        headers: { Authorization: `Bearer ${session.access_token}` },
      }).then(async (response) => {
        const result = await response.json().catch(() => null);
        if (!response.ok || !result?.data) {
          throw new Error(result?.error?.message || "Could not verify your ReturnDesk role.");
        }
        if (!signal.aborted) setAuth({ loading: false, staff: result.data, error: "" });
      }).catch((error) => {
        if (!signal.aborted) setAuth({ loading: false, staff: null, error: error.message });
      });
    });

    return () => {
      subscription.unsubscribe();
      controller?.abort();
    };
  }, []);

  const value = supabase ? auth : {
    loading: false,
    staff: null,
    error: "Supabase configuration is missing.",
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
