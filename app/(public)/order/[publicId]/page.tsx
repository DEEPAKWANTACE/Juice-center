import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrderByPublicId } from "@/lib/server/services/orders";
import { publicIdSchema } from "@/lib/shared/schemas";
import OrderStatusView from "./OrderStatusView";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your order", robots: { index: false, follow: false } };

export default async function OrderPage({ params }: PageProps<"/order/[publicId]">) {
  const parsed = publicIdSchema.safeParse((await params).publicId);
  const order = parsed.success ? await getOrderByPublicId(parsed.data) : null;
  if (!order) notFound();
  return (
    <div className="min-h-screen bg-orange-50/40">
      <main className="mx-auto max-w-md px-4 py-10 text-center">
        <OrderStatusView initial={order} />
        <Link href="/menu" className="mt-8 inline-block rounded-xl border-2 border-orange-600 px-6 py-3 font-semibold text-orange-700">
          Back to menu
        </Link>
      </main>
    </div>
  );
}
