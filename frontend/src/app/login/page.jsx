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
  const [showPassword, setShowPassword] = useState(false);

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
      <aside className="desk-login-brand">
        <h2>Manage returns from request to resolution.</h2>
        <ol aria-label="Return workflow">
          {["Open", "In Review", "Approved", "Completed"].map((step) => <li key={step}>{step}</li>)}
        </ol>
      </aside>
      <section className="desk-login-card">
        <p className="desk-brand"><span className="desk-mark" aria-hidden="true">↶</span> ReturnDesk</p>
        <form className="desk-login-form" onSubmit={signIn}>
          <h1>Sign in</h1>
          <label className="block">Email<input className="desk-input" name="email" type="email" autoComplete="username" required /></label>
          <label className="mt-4 block" htmlFor="desk-password">Password</label>
          <div className="desk-password">
            <input id="desk-password" className="desk-input" name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" required />
            <button type="button" aria-controls="desk-password" aria-pressed={showPassword}
              onClick={() => setShowPassword((value) => !value)}>{showPassword ? "Hide" : "Show"}</button>
          </div>
          {(error || authError) && <p role="alert" className="mt-4 text-sm text-red-700">{error || authError}</p>}
          <button className="desk-primary mt-5 w-full" disabled={!supabase || pending}>
            {pending ? "Signing in…" : "Sign in"}
          </button>
        </form>
      </section>
    </main>
  );
}
