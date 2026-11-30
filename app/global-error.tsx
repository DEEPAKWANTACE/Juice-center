"use client";

// Last-resort boundary: replaces the root layout, so it must render its own <html>.
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", textAlign: "center", padding: "4rem 1rem" }}>
        <h1>Something went wrong</h1>
        <p>Please reload the page.</p>
        <button onClick={reset} style={{ minHeight: 44, padding: "0 24px", borderRadius: 12, border: 0, background: "#ea580c", color: "#fff", fontWeight: 600 }}>
          Try again
        </button>
      </body>
    </html>
  );
}
