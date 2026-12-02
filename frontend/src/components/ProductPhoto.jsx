"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { apiFetch } from "../lib/api";

const formats = ["image/jpeg", "image/png", "image/webp"];

export default function ProductPhoto({ endpoint, editable }) {
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (preview) return () => URL.revokeObjectURL(preview);
  }, [preview]);

  useEffect(() => {
    const controller = new AbortController();
    async function loadPhoto() {
      try {
        const response = await apiFetch(endpoint + "/photo", { signal: controller.signal });
        if (response.status === 404) return;
        if (!response.ok) throw new Error("Could not load the product photo.");
        const image = await response.blob();
        if (!controller.signal.aborted) setPreview(URL.createObjectURL(image));
      } catch (error) {
        if (!controller.signal.aborted) setError(error.message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    loadPhoto();
    return () => controller.abort();
  }, [endpoint]);

  async function upload(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get("photo");
    setError("");
    setNotice("");
    if (!formats.includes(file?.type) || !file.size || file.size > 2 * 1024 * 1024) {
      setError("Choose a JPG, PNG, or WebP image up to 2 MB.");
      return;
    }
    setSaving(true);
    try {
      const response = await apiFetch(endpoint + "/photo", {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error?.message || "Could not upload the product photo.");
      }
      setPreview(URL.createObjectURL(file));
      setNotice("Product photo saved.");
      form.reset();
    } catch (error) {
      setError(error.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="desk-card space-y-3 p-5">
      <h2 className="font-semibold">Product photo</h2>
      {loading && <p role="status" className="text-sm">Loading photo…</p>}
      {preview && (
        <a href={preview} target="_blank" rel="noreferrer" aria-label="Open full-size product photo">
          <Image src={preview} alt="Returned product" width={480} height={320} unoptimized
            className="h-auto max-h-80 w-auto max-w-full rounded-lg border border-emerald-100 object-contain" />
        </a>
      )}
      {!loading && !preview && !error && <p className="text-sm text-slate-600">No product photo uploaded.</p>}
      {editable && (
        <form onSubmit={upload} className="space-y-3">
          <label className="block text-sm">
            {preview ? "Replace photo" : "Choose a photo"}
            <input className="desk-input" type="file" name="photo" accept={formats.join(",")} required />
          </label>
          <p className="text-xs text-slate-600">JPG, PNG, or WebP · up to 2 MB</p>
          <button type="submit" className="desk-primary" disabled={loading || saving}>
            {saving ? "Uploading…" : "Save photo"}
          </button>
        </form>
      )}
      {notice && <p role="status" className="text-sm text-emerald-800">{notice}</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </section>
  );
}
