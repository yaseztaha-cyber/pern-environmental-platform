import { useEffect, useRef, useState, type ReactNode } from "react";

type Props = {
  children: ReactNode;
  /** Placeholder height (px) before the first mount, to reserve layout space. */
  fallbackHeight?: number;
  /** How far outside the viewport (px) content stays mounted. */
  margin?: number;
  className?: string;
};

/**
 * Mounts heavy children (WebGL scenes) only while near the viewport and
 * unmounts them when scrolled far away, freeing GPU contexts. Layout space
 * is preserved via the last measured height so scroll position never jumps.
 */
export function LazyMount({
  children,
  fallbackHeight = 420,
  margin = 800,
  className,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  const [height, setHeight] = useState<number | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setMounted(true);
        } else {
          const h = el.clientHeight;
          if (h > 0) setHeight(h);
          setMounted(false);
        }
      },
      { rootMargin: `${margin}px 0px` }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [margin]);

  return (
    <div ref={ref} className={className}>
      {mounted ? (
        children
      ) : (
        <div aria-hidden style={{ height: height ?? fallbackHeight }} />
      )}
    </div>
  );
}
