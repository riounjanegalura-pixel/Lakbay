"use client";

import { useEffect, useState } from "react";

/**
 * The desktop contents list on Help. The link for the section being read is highlighted and sharp;
 * the others sit slightly soft. Hovering or tabbing to any link makes it sharp, so nothing is ever
 * hard to read or reach.
 */
export function FocusToc({ sections }: { sections: { id: string; title: string }[] }) {
  const [active, setActive] = useState(0);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const line = window.innerHeight * 0.35;
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      let next = 0;
      if (atBottom) {
        next = sections.length - 1;
      } else {
        sections.forEach((s, i) => {
          const el = document.getElementById(s.id);
          if (el && el.getBoundingClientRect().top <= line) next = i;
        });
      }
      setActive(next);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [sections]);

  return (
    <ul className="mt-1 flex flex-col">
      {sections.map((s, i) => (
        <li key={s.id} className="py-0.5">
          <a
            href={`#${s.id}`}
            aria-current={i === active ? "location" : undefined}
            className="inline-flex min-h-9 items-center rounded-sm px-2 -mx-2 font-semibold text-harbor opacity-70 [filter:blur(0.5px)] transition-[filter,opacity,background-color] duration-200 ease-out hover:opacity-100 hover:[filter:none] focus-visible:opacity-100 focus-visible:[filter:none] aria-[current=location]:bg-harbor-wash aria-[current=location]:text-harbor-ink aria-[current=location]:opacity-100 aria-[current=location]:[filter:none] motion-reduce:transition-none"
          >
            {s.title}
          </a>
        </li>
      ))}
    </ul>
  );
}
