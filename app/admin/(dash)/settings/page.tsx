import { getShopSettings } from "@/lib/server/services/settings";
import SettingsForm from "./SettingsForm";

export const metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  return (
    <main className="mx-auto max-w-xl p-4">
      <h1 className="mb-4 text-2xl font-semibold">Settings</h1>
      <SettingsForm initial={await getShopSettings()} />
    </main>
  );
}
