import { requireAdminPage } from "@/lib/server/auth/guard";
import AdminNav from "@/components/admin/AdminNav";
import OfflineBanner from "@/components/OfflineBanner";
import LogoutButton from "./LogoutButton";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireAdminPage();
  return (
    <div className="min-h-screen">
      <OfflineBanner message="No connection. New orders will not appear until you are back online." />
      <header className="flex items-center justify-between border-b border-zinc-200 px-4 py-3">
        <span className="font-semibold">Staff</span>
        <div className="flex items-center gap-3 text-sm">
          <span className="text-zinc-600">{user.email}</span>
          <LogoutButton />
        </div>
      </header>
      <AdminNav />
      {children}
    </div>
  );
}
