"use client";

import { useEffect } from "react";

export const QR_STORAGE_KEY = "qr:v1";
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Remembers `?q=<code>` from a location QR so the order can record where it came from. */
export default function QrCapture() {
  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search).get("q");
      if (q && q.length <= 40 && SLUG.test(q)) sessionStorage.setItem(QR_STORAGE_KEY, q);
    } catch { /* storage blocked: ordering still works, just without the location */ }
  }, []);
  return null;
}
