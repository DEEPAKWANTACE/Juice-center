"use client";

import { useEffect, useRef, useState } from "react";

export default function CategoryBar({ categories }: { categories: { id: string; name: string }[] }) {
  const [active, setActive] = useState(categories[0]?.id);
  const barRef = useRef<HTMLDivElement>(null);

  // Highlight the section currently under the sticky header
  useEffect(() => {
    const sections = categories.map((c) => document.getElementById(`cat-${c.id}`)).filter(Boolean) as HTMLElement[];
    if (sections.length === 0) return;
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible) setActive(visible.target.id.replace("cat-", ""));
      },
      { rootMargin: "-120px 0px -60% 0px" },
    );
    sections.forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, [categories]);

  // Keep the active chip visible in the horizontal scroller
  useEffect(() => {
    barRef.current?.querySelector<HTMLElement>('[aria-current="true"]')?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [active]);

  return (
    <nav aria-label="Menu categories" className="sticky top-[57px] z-20 border-b border-orange-100 bg-white/95 backdrop-blur">
      <div ref={barRef} className="flex gap-2 overflow-x-auto px-4 py-2 [scrollbar-width:none]">
        {categories.map((c) => (
          <a
            key={c.id}
            href={`#cat-${c.id}`}
            aria-current={active === c.id ? "true" : undefined}
            className={`inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-4 text-sm font-medium ${
              active === c.id ? "bg-orange-600 text-white" : "bg-orange-50 text-orange-900"
            }`}
          >
            {c.name}
          </a>
        ))}
      </div>
    </nav>
  );
}
