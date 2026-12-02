"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../components/AuthProvider";
import { supabase } from "../../lib/supabase";

export default function LoginPage() {
  const router = useRouter();
  const { staff, error: authError } = useAuth();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (staff) router.replace(staff.role === "reviewer" ? "/review" : "/");
  }, [staff, router]);

  async function signIn(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setError("");
    setPending(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: fields.get("email").trim(),
        password: fields.get("password"),
      });
      if (error) setError(error.message);
    } catch {
      setError("Could not connect to Supabase. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="desk-login">
      <div className="desk-login-brand"><span className="desk-brand">ReturnDesk</span></div>
      <form className="desk-login-form" onSubmit={signIn}>
        <h1 className="mb-6 text-3xl font-semibold">Sign in</h1>
        <label className="block">Email<input className="desk-input" name="email" type="email" autoComplete="username" required /></label>
        <label className="mt-4 block">Password<input className="desk-input" name="password" type="password" autoComplete="current-password" required /></label>
        {(error || authError) && <p role="alert" className="mt-4 text-sm text-red-700">{error || authError}</p>}
        <button className="desk-primary mt-5 w-full" disabled={!supabase || pending}>
          {pending ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}
