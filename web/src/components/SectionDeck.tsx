import { useEffect, useRef, useState, type ReactNode } from "react";
import type { RouteMatch } from "../router";

interface SectionDeckProps {
  id: string;
  sectionKey: RouteMatch["name"];
  onVisible: (key: RouteMatch["name"]) => void;
  children: ReactNode;
}

export function SectionDeck({ id, sectionKey, onVisible, children }: SectionDeckProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(true);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setActive(entry.isIntersecting);
          if (entry.isIntersecting && entry.intersectionRatio >= 0.2) {
            onVisible(sectionKey);
          }
        }
      },
      { threshold: [0.05, 0.2, 0.45], rootMargin: "-14% 0px -14% 0px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [sectionKey, onVisible]);

  return (
    <div id={id} ref={ref} className="scroll-mt-24 section-rise-in">
      <div className={`section-deck-item ${active ? "is-active" : ""}`}>
        {children}
      </div>
    </div>
  );
}
