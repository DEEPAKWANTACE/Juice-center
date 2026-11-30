export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly fields?: Record<string, string>,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

/** Session expired: full reload on purpose so no stale client state survives. */
export function goToLogin(): void {
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign("/admin/login");
}

/** JSON fetch helper for client components. Returns `data`, throws ApiError. */
export async function apiFetch<T>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: opts.method ?? "GET",
      headers: opts.body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError("Network problem. Check your connection and try again.", 0, "NETWORK");
  }
  if (res.status === 401 && path.startsWith("/api/admin") && typeof window !== "undefined") {
    goToLogin();
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(body?.error?.message ?? "Something went wrong", res.status, body?.error?.code, body?.error?.fields, body?.error?.details);
  }
  return body.data as T;
}

/** Upload a product image; returns the stored image id + url. */
export async function uploadImage(file: File): Promise<{ imageId: string; url: string }> {
  const form = new FormData();
  form.append("file", file);
  let res: Response;
  try {
    res = await fetch("/api/admin/upload", { method: "POST", body: form });
  } catch {
    throw new ApiError("Network problem. Check your connection and try again.", 0, "NETWORK");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(body?.error?.message ?? "Upload failed", res.status, body?.error?.code);
  return body.data;
}
