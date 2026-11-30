import { getEnv } from "@/lib/server/env";
import { listQrCodes } from "@/lib/server/services/qr";
import QrManager from "./QrManager";

export const metadata = { title: "QR codes" };
export const dynamic = "force-dynamic";

/** A QR that points at localhost or plain http is useless once printed: warn loudly. */
function baseUrlProblem(raw: string): string | null {
  const u = new URL(raw);
  if (["localhost", "127.0.0.1", "::1", "[::1]"].includes(u.hostname) || u.hostname.endsWith(".local")) {
    return `The site address is set to "${u.origin}", which only works on this computer. Set PUBLIC_BASE_URL to your real website address before printing.`;
  }
  if (u.protocol !== "https:") return `The site address "${u.origin}" is not secure (https). Phones may warn customers. Use an https address.`;
  return null;
}

export default async function QrPage() {
  const codes = await listQrCodes();
  return <QrManager initial={codes} warning={baseUrlProblem(getEnv().PUBLIC_BASE_URL)} />;
}
