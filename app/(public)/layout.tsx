import CartProvider from "@/components/cart/CartProvider";
import OfflineBanner from "@/components/OfflineBanner";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <CartProvider>
      <OfflineBanner message="You're offline. Your cart is saved. Reconnect to place your order." />
      {children}
    </CartProvider>
  );
}
