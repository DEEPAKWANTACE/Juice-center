import { redirect } from "next/navigation";
import { getAdminUser } from "@/lib/server/auth/guard";
import LoginForm from "./LoginForm";

export const metadata = { title: "Staff login" };

export default async function LoginPage() {
  if (await getAdminUser()) redirect("/admin");
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center p-6">
      <h1 className="mb-6 text-2xl font-semibold">Staff login</h1>
      <LoginForm />
    </main>
  );
}
