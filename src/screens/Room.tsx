import { useEffect, useRef, type ReactNode } from 'react';

/** A full-screen room behind one button. Whatever is inside only starts once somebody walks in. */
export function Room({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const back = document.activeElement as HTMLElement | null;
    if (!d.open) d.showModal();
    const was = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    return () => { document.documentElement.style.overflow = was; d.close(); back?.focus(); };
  }, []);
  return (
    <dialog ref={ref} className="room is-night" aria-labelledby="room-h" onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <header className="room-top"><h2 id="room-h">{title}</h2><button type="button" className="quiet" onClick={onClose}>Back to the store</button></header>
      {children}
    </dialog>
  );
}
