import { getDashboard, listActiveOrders } from "@/lib/server/services/admin-orders";
import Dashboard from "./Dashboard";

export const metadata = { title: "Orders" };

export default async function AdminHome() {
  const [dashboard, active] = await Promise.all([getDashboard(), listActiveOrders()]);
  return <Dashboard initial={{ ...dashboard, activeOrders: active }} />;
}
