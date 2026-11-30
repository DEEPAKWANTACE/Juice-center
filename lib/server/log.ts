/** Single-line structured logs that never contain secrets or connection strings. */

const URL_CREDENTIALS = /\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi;

export function redact(text: string): string {
  let out = text.replace(URL_CREDENTIALS, "$1***@");
  for (const key of ["AUTH_SECRET", "ADMIN_PASSWORD"]) {
    const secret = process.env[key];
    if (secret && secret.length >= 8) out = out.split(secret).join("***");
  }
  return out;
}

export function logError(err: unknown, context: Record<string, string | number | undefined> = {}): void {
  const e = err instanceof Error ? err : new Error(String(err));
  const code = (e as { code?: unknown }).code;
  console.error(
    JSON.stringify({
      level: "error",
      time: new Date().toISOString(),
      name: e.name,
      message: redact(e.message.replace(/\s+/g, " ").slice(0, 500)),
      ...(typeof code === "string" && { code }),
      stack: redact((e.stack ?? "").split("\n").slice(1, 6).map((l) => l.trim()).join(" | ")),
      ...context,
    }),
  );
}
