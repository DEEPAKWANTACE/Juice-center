"use client";

/* eslint-disable @next/next/no-img-element */
// Plain <img>: files are already resized WebP served with immutable caching,
// so the Next image optimizer would only add work.
import { useState } from "react";

function Placeholder({ name }: { name: string }) {
  return (
    <div aria-hidden className="flex h-24 w-24 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-2xl font-semibold text-orange-500">
      {name.charAt(0).toUpperCase()}
    </div>
  );
}

/** Falls back to the lettered placeholder when there is no photo OR the file fails to load. */
export default function ProductImage({ src, name, priority }: { src: string | null; name: string; priority?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <Placeholder name={name} />;
  return (
    <img
      // Server-rendered images can fail before React attaches onError, so also check on mount
      ref={(el) => { if (el && el.complete && el.naturalWidth === 0) setFailed(true); }}
      src={src}
      alt={name}
      width={96}
      height={96}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : "auto"}
      decoding="async"
      onError={() => setFailed(true)}
      className="h-24 w-24 shrink-0 rounded-xl bg-orange-50 object-cover"
    />
  );
}
