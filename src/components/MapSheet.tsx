import { useCallback, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';

export type SheetSnap = 'peek' | 'half' | 'full';

/** What the panel hides of the map, in pixels: under it on a phone, beside it elsewhere. */
export interface SheetCover {
  bottom: number;
  left: number;
}

interface MapSheetProps {
  label: string;
  /** Always visible: on a phone, the part left above the dock when the panel is lowered. */
  header: ReactNode;
  children: ReactNode;
  snap: SheetSnap;
  onSnapChange: (snap: SheetSnap) => void;
  onCoverChange?: (cover: SheetCover) => void;
}

const DESKTOP = window.matchMedia('(min-width: 768px)');
const DRAG_THRESHOLD = 6;
/** Share of the panel shown halfway. */
const HALF_SHARE = 0.55;
const SNAPS: SheetSnap[] = ['peek', 'half', 'full'];

interface Drag {
  startY: number;
  startOffset: number;
  lastY: number;
  lastTime: number;
  velocity: number;
  moving: boolean;
}

/**
 * On a phone, a panel over the map that is pulled up or down, and stops lowered, halfway
 * or at the top. On a computer, a panel fixed beside the map.
 */
export function MapSheet({ label, header, children, snap, onSnapChange, onCoverChange }: MapSheetProps) {
  const sheetRef = useRef<HTMLElement | null>(null);
  const headRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const offsets = useRef<Record<SheetSnap, number>>({ peek: 0, half: 0, full: 0 });
  const snapRef = useRef(snap);
  const drag = useRef<Drag | null>(null);
  snapRef.current = snap;

  const report = useCallback(() => {
    const sheet = sheetRef.current;
    if (!sheet || !onCoverChange) return;
    const rect = sheet.getBoundingClientRect();
    if (DESKTOP.matches) {
      const parent = sheet.parentElement?.getBoundingClientRect();
      onCoverChange({ bottom: 0, left: parent ? rect.right - parent.left : rect.right });
    } else {
      onCoverChange({ bottom: sheet.clientHeight - offsets.current[snapRef.current], left: 0 });
    }
  }, [onCoverChange]);

  const place = useCallback((offset: number, animate: boolean) => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    sheet.dataset.settling = animate ? 'true' : 'false';
    sheet.style.transform = DESKTOP.matches ? '' : `translate3d(0, ${offset}px, 0)`;
  }, []);

  const measure = useCallback(() => {
    const sheet = sheetRef.current;
    const head = headRef.current;
    if (!sheet || !head) return;
    const height = sheet.clientHeight;
    const dock = document.querySelector('.mobile-dock');
    // The page, not the panel: the panel's own position already includes its offset.
    const sheetBottom = (sheet.parentElement ?? sheet).getBoundingClientRect().bottom;
    const dockTop = dock?.getBoundingClientRect().top;
    // The dock floats over the bottom of the panel: the lowered panel stays above it.
    const reserve = dockTop && dockTop < sheetBottom ? sheetBottom - dockTop + 8 : 0;
    const peek = Math.max(0, height - head.offsetHeight - reserve);
    const half = Math.min(peek, Math.round(height * (1 - HALF_SHARE)));
    offsets.current = { peek, half, full: 0 };
    if (!drag.current?.moving) place(offsets.current[snapRef.current], false);
    report();
  }, [place, report]);

  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    const head = headRef.current;
    if (!sheet || !head) return;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(sheet);
    observer.observe(head);
    DESKTOP.addEventListener('change', measure);
    return () => {
      observer.disconnect();
      DESKTOP.removeEventListener('change', measure);
    };
  }, [measure]);

  useLayoutEffect(() => {
    place(offsets.current[snap], true);
    report();
    // The body goes back to its top when the panel is lowered.
    if (snap !== 'full' && bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [snap, place, report]);

  const begin = (y: number) => {
    drag.current = {
      startY: y,
      startOffset: offsets.current[snapRef.current],
      lastY: y,
      lastTime: performance.now(),
      velocity: 0,
      moving: false,
    };
  };

  /** Returns true once the gesture moves the panel. */
  const move = (y: number): boolean => {
    const current = drag.current;
    if (!current) return false;
    if (!current.moving && Math.abs(y - current.startY) < DRAG_THRESHOLD) return false;
    current.moving = true;
    const now = performance.now();
    const elapsed = Math.max(1, now - current.lastTime);
    current.velocity = 0.8 * ((y - current.lastY) / elapsed) + 0.2 * current.velocity;
    current.lastY = y;
    current.lastTime = now;
    const max = offsets.current.peek;
    let offset = current.startOffset + y - current.startY;
    // Past either end the panel resists.
    if (offset < 0) offset = -Math.sqrt(-offset) * 2;
    if (offset > max) offset = max + Math.sqrt(offset - max) * 2;
    place(offset, false);
    return true;
  };

  const end = () => {
    const current = drag.current;
    drag.current = null;
    if (!current?.moving) return;
    const offset = current.startOffset + current.lastY - current.startY;
    // A flick carries on: the panel stops where it would have arrived.
    const projected = offset + current.velocity * 220;
    const next = SNAPS.reduce((best, candidate) =>
      Math.abs(offsets.current[candidate] - projected) < Math.abs(offsets.current[best] - projected)
        ? candidate
        : best
    );
    if (next === snapRef.current) place(offsets.current[next], true);
    else onSnapChange(next);
  };

  // The body scrolls when the panel is at the top; otherwise, and when pulled down from
  // its first line, the gesture moves the panel.
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    let mode: 'undecided' | 'sheet' | 'scroll' = 'undecided';
    let startY = 0;
    const onStart = (event: TouchEvent) => {
      if (DESKTOP.matches || event.touches.length > 1) return;
      mode = 'undecided';
      startY = event.touches[0].clientY;
      begin(startY);
    };
    const onMove = (event: TouchEvent) => {
      if (DESKTOP.matches || !drag.current) return;
      const y = event.touches[0].clientY;
      if (mode === 'undecided') {
        if (Math.abs(y - startY) < DRAG_THRESHOLD) return;
        const pullingDown = y > startY && body.scrollTop <= 0;
        mode = snapRef.current !== 'full' || pullingDown ? 'sheet' : 'scroll';
        if (mode === 'scroll') drag.current = null;
      }
      if (mode === 'sheet') {
        event.preventDefault();
        move(y);
      }
    };
    const onEnd = () => {
      if (mode === 'sheet') end();
      drag.current = null;
    };
    body.addEventListener('touchstart', onStart, { passive: true });
    body.addEventListener('touchmove', onMove, { passive: false });
    body.addEventListener('touchend', onEnd);
    body.addEventListener('touchcancel', onEnd);
    return () => {
      body.removeEventListener('touchstart', onStart);
      body.removeEventListener('touchmove', onMove);
      body.removeEventListener('touchend', onEnd);
      body.removeEventListener('touchcancel', onEnd);
    };
    // begin, move and end only read refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cycle = () => {
    const index = SNAPS.indexOf(snap);
    onSnapChange(index === SNAPS.length - 1 ? 'peek' : SNAPS[index + 1]);
  };

  return (
    <section
      ref={sheetRef}
      aria-label={label}
      data-snap={snap}
      className="map-sheet"
    >
      <div
        ref={headRef}
        className="map-sheet-head"
        onPointerDown={(event) => {
          if (DESKTOP.matches || event.button !== 0) return;
          begin(event.clientY);
        }}
        onPointerMove={(event) => {
          if (!drag.current) return;
          const wasMoving = drag.current.moving;
          if (move(event.clientY) && !wasMoving) {
            event.currentTarget.setPointerCapture(event.pointerId);
          }
        }}
        onPointerUp={end}
        onPointerCancel={end}
      >
        <button
          type="button"
          className="map-sheet-handle"
          onClick={cycle}
          aria-label={snap === 'full' ? 'Réduire le panneau' : 'Agrandir le panneau'}
          aria-expanded={snap !== 'peek'}
        />
        {header}
      </div>
      <div ref={bodyRef} className="map-sheet-body">
        {children}
      </div>
    </section>
  );
}
