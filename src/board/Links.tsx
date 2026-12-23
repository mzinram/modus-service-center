import { useEffect, useRef, useState } from 'react';

export interface LinkLine { id: string; from: string; to: string; /** Lage in Prozent der Zeitachse */ x1: number; x2: number; wrong: boolean }
/** Zeichnet die Pfeile zwischen den Tätigkeiten eines Projekts. Die Zeilen tragen dafür `data-task`. */
export function Links({ lines }: { lines: LinkLine[] }) {
  const ref = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState<{ width: number; rows: Record<string, { y: number; h: number }> }>();
  const key = lines.map((l) => `${l.from}-${l.to}`).join();
  useEffect(() => {
    const svg = ref.current!, block = svg.parentElement!;
    const watch = new ResizeObserver(() => setSize({ width: svg.getBoundingClientRect().width, rows: Object.fromEntries([...block.querySelectorAll<HTMLElement>('[data-task]')].map((r) => [r.dataset.task!, { y: r.offsetTop + r.offsetHeight / 2, h: r.offsetHeight }])) }));
    watch.observe(block);
    watch.observe(svg);
    return () => watch.disconnect();
  }, [key]);
  return <svg ref={ref} className="pj-links-svg" aria-hidden="true">{size && lines.map((l) => {
    const a = size.rows[l.from], b = size.rows[l.to];
    if (!a || !b) return null;
    const x1 = l.x1 / 100 * size.width, x2 = l.x2 / 100 * size.width, turn = a.y + (b.y > a.y ? a.h : -a.h) / 2;
    // Beginnt der Nachfolger direkt danach, führt der Pfeil zwischen den Zeilen zurück
    const path = x2 - x1 > 20 ? `M${x1},${a.y}H${x1 + 9}V${b.y}H${x2 - 6}` : `M${x1},${a.y}H${x1 + 9}V${turn}H${x2 - 14}V${b.y}H${x2 - 6}`;
    return <g key={l.id} className={l.wrong ? 'wrong' : ''}><path d={path} /><path className="tip" d={`M${x2 - 8},${b.y - 5}L${x2},${b.y}L${x2 - 8},${b.y + 5}Z`} /></g>;
  })}</svg>;
}
