"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { apiFetch } from "../lib/api";
import { useAuth } from "./AuthProvider";
import StatusBadge from "./StatusBadge";

const reasons = [
  "Damaged",
  "Wrong Item",
  "Size Issue",
  "Not As Described",
  "Changed Mind",
];

const statuses = ["Open", "In Review", "Approved", "Rejected", "Completed"];
const pageSize = 10;
const dateFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" });


export default function ReturnList({ review = false }) {
  const { staff } = useAuth();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [reason, setReason] = useState("");
  const [sort, setSort] = useState(review ? "oldest" : "newest");
  const [page, setPage] = useState(1);

  const [result, setResult] = useState({
    data: [],
    pagination: { total: 0, totalPages: 0 },
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  const { data: returns, pagination } = result;
  const { total, totalPages } = pagination;

  function updateControl(setValue, value) {
    setLoading(true);
    setError("");
    setValue(value);
    setPage(1);
  }

  function changePage(nextPage) {
    setLoading(true);
    setError("");
    setPage(nextPage);
  }

  useEffect(() => {
    const controller = new AbortController();

    async function loadReturns() {
      const params = new URLSearchParams({
        q: search.trim(),
        status: review ? "In Review" : status,
        reason,
        sort,
        page: String(page),
        pageSize: String(pageSize),
      });

      try {
        const response = await apiFetch(`/api/returns?${params}`, {
          signal: controller.signal,
          cache: "no-store",
        });

        const payload = await response.json().catch(() => null);

        if (!response.ok) {
          throw new Error(payload?.error?.message || "Could not load returns.");
        }

        if (!Array.isArray(payload?.data) || !payload.pagination) {
          throw new Error("The returns API sent an unexpected response.");
        }

        if (!controller.signal.aborted) {
          setResult(payload);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setError(error.message);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    const timer = setTimeout(loadReturns, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [search, status, reason, sort, page, review, attempt]);

  return (
    <main className="desk-page">
      <header className="desk-page-heading">
        <h1>{review ? "Review queue" : "All returns"}</h1>
        {staff.role === "agent" && <Link href="/returns/new" className="desk-primary">+ New return</Link>}
      </header>

      <section className="desk-card">
        {!review && (
          <div className="desk-tabs" role="group" aria-label="Filter by status">
            {["", ...statuses].map((option) => (
              <button key={option} type="button" aria-pressed={status === option}
                onClick={() => {
                  if (status !== option) updateControl(setStatus, option);
                }}>
                {option || "All statuses"}
              </button>
            ))}
          </div>
        )}
        <div className="desk-filters">
          <label>
            Search returns
            <input type="search" className="desk-input" value={search} placeholder="Customer, order or reference"
              onChange={(event) => updateControl(setSearch, event.target.value)} />
          </label>
          <label>
            Reason
            <select className="desk-input" value={reason}
              onChange={(event) => updateControl(setReason, event.target.value)}>
              <option value="">All reasons</option>
              {reasons.map((option) => <option key={option}>{option}</option>)}
            </select>
          </label>
          <label>
            Sort by
            <select className="desk-input" value={sort}
              onChange={(event) => updateControl(setSort, event.target.value)}>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </label>
        </div>

        <p className="desk-result-count" role="status">
          {loading ? "Loading returns…" : !error && `${total} ${total === 1 ? "return" : "returns"} found`}
        </p>
        {error && (
          <div className="desk-empty">
            <p role="alert" className="text-red-700">{error}</p>
            <button className="desk-secondary mt-3" onClick={() => {
              setLoading(true);
              setError("");
              setAttempt((value) => value + 1);
            }}>Try again</button>
          </div>
        )}
        {!loading && !error && returns.length === 0 && (
          <p className="desk-empty">No returns on this page.</p>
        )}
        {!loading && !error && returns.length > 0 && (
          <table className="desk-table">
            <caption className="sr-only">{review ? "Returns in review" : "Matching returns"}</caption>
            <thead><tr>
              <th scope="col">Return / order</th>
              <th scope="col">Customer</th>
              <th scope="col">Reason</th>
              <th scope="col">Status</th>
              <th scope="col">Created</th>
            </tr></thead>
            <tbody>
              {returns.map((item) => (
                <tr key={item.id}>
                  <td>
                    <Link href={`/returns/${item.id}`} className="desk-reference">{item.reference}</Link>
                    <p className="desk-muted">{item.order_id}</p>
                  </td>
                  <td>{item.customer_name}</td>
                  <td className="desk-muted">{item.reason}</td>
                  <td><StatusBadge status={item.status} /></td>
                  <td className="desk-muted">
                    <time dateTime={item.created_at}>{dateFormat.format(new Date(item.created_at))}</time>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!loading && !error && (totalPages > 1 || page > 1) && (
          <nav aria-label="Returns pages" className="desk-pagination">
            <span>Page {page} of {Math.max(1, totalPages)}</span>
            <div className="flex gap-2">
              <button type="button" className="desk-secondary" disabled={page === 1}
                onClick={() => changePage(page - 1)}>Previous</button>
              <button type="button" className="desk-secondary" disabled={page >= totalPages}
                onClick={() => changePage(page + 1)}>Next</button>
            </div>
          </nav>
        )}
      </section>
    </main>
  );
}
