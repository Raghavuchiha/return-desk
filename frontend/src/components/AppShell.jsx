"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "./AuthProvider";
import { supabase } from "../lib/supabase";

export default function AppShell({ children }) {
  const path = usePathname();
  const router = useRouter();
  const { loading, staff } = useAuth();
  const [error, setError] = useState("");
  const home = staff?.role === "reviewer" ? "/review" : "/";
  const blocked = staff && (
    (path === "/review" && staff.role !== "reviewer") ||
    (path === "/returns/new" && staff.role !== "agent")
  );

  useEffect(() => {
    if (path === "/login" || loading) return;
    if (!staff) router.replace("/login");
    else if (blocked) router.replace(home);
  }, [path, loading, staff, blocked, home, router]);

  if (path === "/login") return children;
  if (loading || !staff || blocked) return <p className="p-6" role="status">Loading ReturnDesk…</p>;

  const links = [{ href: "/", label: "All returns" }];
  if (staff.role === "reviewer") links.push({ href: "/review", label: "Review queue" });
  else links.push({ href: "/returns/new", label: "New return" });

  async function signOut() {
    setError("");
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) setError(error.message);
    else router.replace("/login");
  }

  return (
    <div className="desk-shell">
      <aside className="desk-nav">
        <Link href={home} className="desk-brand"><span className="desk-mark" aria-hidden="true">↶</span> ReturnDesk</Link>
        <nav aria-label="Workspace" className="desk-links">
          {links.map(({ href, label }) => (
            <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>{label}</Link>
          ))}
        </nav>
      </aside>
      <div className="min-w-0">
        <header className="desk-header">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{staff.email}</p>
            <p className="text-xs capitalize text-emerald-800">{staff.role}</p>
          </div>
          <button className="desk-secondary shrink-0" onClick={signOut}>Sign out</button>
        </header>
        {error && <p className="p-4 text-red-700" role="alert">{error}</p>}
        {children}
      </div>
    </div>
  );
}
