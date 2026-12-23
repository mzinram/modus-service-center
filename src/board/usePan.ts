import { useEffect, useRef, useState } from 'react';

interface Options {
  /** sichtbare Zeiteinheiten: Stunden am Tag, sonst Tage */ units: number;
  start: () => void;
  /** seit dem Start verschobene Einheiten, auch Bruchteile */ move: (units: number) => void;
  /** eingerastet auf ganze Einheiten */ stop: (units: number) => void;
}
/** Hier beginnt schon etwas anderes: Termine und Balken verschieben, Personen verbinden, Eingaben */
const TAKEN = '.res-cell, .drag, [data-move], .resize, input, select';
const GLIDE = 280;

/** Schiebt die Zeitachse einer Tafel mit Maus, Finger oder Touchpad. Was breiter ist als das Fenster, rollt zuerst bis zum Rand. */
export function usePan(options: Options) {
  const [el, attach] = useState<HTMLElement | null>(null);
  const [active, setActive] = useState(false);
  const live = useRef(options);
  useEffect(() => { live.current = options; });
  useEffect(() => {
    if (!el) return;
    let base: { left: number; max: number; unit: number } | undefined, units = 0, frame = 0, timer = 0, wheel = 0;
    let hold: { x: number; y: number; top: number; on: boolean; trail: [number, number][] } | undefined;
    const open = () => {
      const head = el.querySelector<HTMLElement>('.grid-head')!;
      base = { left: el.scrollLeft, max: el.scrollWidth - el.clientWidth, unit: (head.offsetWidth - (head.firstElementChild as HTMLElement).offsetWidth) / live.current.units };
      units = 0;
      live.current.start();
      setActive(true);
    };
    const close = () => { if (!base) return; cancelAnimationFrame(frame); clearTimeout(timer); base = undefined; live.current.stop(Math.round(units)); setActive(false); };
    const to = (dx: number) => {
      const want = base!.left - dx, scroll = Math.min(Math.max(want, 0), base!.max);
      el.scrollLeft = scroll;
      units = (want - scroll) / base!.unit;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => live.current.move(units));
    };
    /** Läuft mit Schwung aus und rastet ein */
    const settle = (speed: number) => {
      const from = units, end = Math.round(from + (from ? Math.min(Math.max(speed * 160, -live.current.units), live.current.units) : 0));
      cancelAnimationFrame(frame);
      if (matchMedia('(prefers-reduced-motion: reduce)').matches || from === end) { units = end; close(); return; }
      const begun = performance.now();
      const step = (now: number) => {
        const t = Math.min(Math.max((now - begun) / GLIDE, 0), 1);
        units = from + (end - from) * (1 - (1 - t) ** 3);
        if (t < 1) { live.current.move(units); frame = requestAnimationFrame(step); } else { units = end; close(); }
      };
      frame = requestAnimationFrame(step);
    };
    const drop = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', cancel); };
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || !e.isPrimary || (e.target as Element).closest(TAKEN)) return;
      close();
      hold = { x: e.clientX, y: e.clientY, top: el.scrollTop, on: false, trail: [] };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', cancel);
    };
    const move = (e: PointerEvent) => {
      if (!hold) return;
      const dx = e.clientX - hold.x, dy = e.clientY - hold.y;
      if (!hold.on) { if (Math.hypot(dx, dy) < 5) return; hold.on = true; open(); }
      hold.trail = [...hold.trail.filter(([t]) => e.timeStamp - t < 80), [e.timeStamp, e.clientX]];
      to(dx);
      // Auf dem Touchscreen rollt der Browser selbst nach oben und unten
      if (e.pointerType === 'mouse') el.scrollTop = hold.top - dy;
    };
    const up = (e: PointerEvent) => {
      const h = hold;
      hold = undefined;
      drop();
      if (!h?.on || !base) return;
      // Der Klick folgt direkt auf pointerup und soll nach dem Schieben nichts öffnen
      const stop = (c: MouseEvent) => { c.stopPropagation(); c.preventDefault(); };
      window.addEventListener('click', stop, true); setTimeout(() => window.removeEventListener('click', stop, true));
      const first = h.trail.find(([t]) => e.timeStamp - t < 80);
      settle(first && e.timeStamp > first[0] ? -(e.clientX - first[1]) / (e.timeStamp - first[0]) / base.unit : 0);
    };
    const cancel = () => { hold = undefined; drop(); if (base) settle(0); };
    const roll = (e: WheelEvent) => {
      const across = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
      if (!across || e.ctrlKey || hold) return;
      // Sonst blättert der Browser auf manchen Geräten zur vorigen Seite
      e.preventDefault();
      if (!timer) { close(); open(); wheel = 0; }
      wheel += across * (e.deltaMode ? 16 : 1);
      to(-wheel);
      clearTimeout(timer);
      timer = window.setTimeout(() => { timer = 0; settle(0); }, 140);
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('wheel', roll, { passive: false });
    return () => { el.removeEventListener('pointerdown', down); el.removeEventListener('wheel', roll); drop(); cancelAnimationFrame(frame); clearTimeout(timer); setActive(false); };
  }, [el]);
  return { attach, active };
}
