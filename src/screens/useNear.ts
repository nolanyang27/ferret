import { useEffect, useState, type RefObject } from 'react';

/** True once this part of the page is about to come into view, and from then on. */
export function useNear(box: RefObject<HTMLElement | null>, now = false): boolean {
  const [near, set] = useState(now);
  useEffect(() => {
    const el = box.current;
    if (near || !el) return;
    const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) set(true); }, { rootMargin: '500px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [box, near]);
  return near;
}
