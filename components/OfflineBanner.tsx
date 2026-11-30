"use client";

import { useSyncExternalStore } from "react";

const subscribe = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};

/** Tells people when the phone/tablet has lost its connection. Server snapshot is "online" so markup matches. */
export default function OfflineBanner({ message }: { message: string }) {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  if (online) return null;
  return (
    <div role="status" className="sticky top-0 z-[60] bg-zinc-900 px-4 py-2 text-center text-sm font-medium text-white">
      {message}
    </div>
  );
}
