import { useState, type Dispatch, type SetStateAction } from 'react';
import {
  AddRegular, ArrowDownRegular, ArrowUpRegular, ClockRegular, DeleteRegular, DismissRegular, FlashRegular, DirectionsRegular, SaveRegular, SearchRegular, WarningRegular,
} from '@fluentui/react-icons';
import { errorText, useAction, useApp, useLoad } from '../app-context';
import { BOARD, STOP_STATUS, TOUR_PLANNED, TOUR_STATUS } from '../config';
import { fmtDate, fmtDuration, fmtTime } from '../format';
import type { Absence, Booking, Requirement, Resource, Tour } from '../types';
import { Dialog, Empty, Failed, Field, Loading } from '../ui';
import { airKm, bestOrder, roadMinutes } from './geo';
import { atHour, freeFrom, isoDay, itemId, kindOf, located, MIN, movable, spanOf, timetable, type Slot, itemTitle } from './plan';
import { PlanMap, type Line, type Pin } from './PlanMap';
import { KindIcon } from './KindIcon';
import { navigationUrl, useRoute } from './route';

type Stop = { title: string; key: string; req?: Requirement; booking?: Booking; name: string; account?: string; city?: string; lat: number; lon: number; minutes: number };
/** Serviceaktivitäten haben am Tour-Stopp kein eigenes Feld, bis zur Buchung erkennt sie der Name */
const stopName = (x: { name: string; account?: string }) => (x.account ? `${x.name} ${x.account}` : x.name);
const km = (v: number) => `${v.toLocaleString('de-DE', { maximumFractionDigits: v < 10 ? 1 : 0 })} km`;
const clock = (t: number) => fmtTime(new Date(t));
const hhmm = (t: number) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

/** Entwurf einer Tour. Er gilt für eine Ressource an einem Tag; beim Wechsel bleiben nur die offenen Aufträge darin. */
export interface Draft { ctx: string; order?: string[]; time?: string; tour?: Tour; back?: boolean; optimized?: boolean }

interface Props {
  date: Date; resources: Resource[]; bookings?: Booking[]; reqs?: Requirement[]; absences: Absence[]; error?: string; retry: () => void;
  resourceId?: string; onResource: (id: string | undefined) => void; tourId?: string; onTour: (id: string | undefined) => void;
  draft: Draft; setDraft: Dispatch<SetStateAction<Draft>>;
  openItem: (item: { req: Requirement } | { booking: Booking }) => void; focus?: string;
}

export function TourPlanner({ date, resources, bookings, reqs, absences, error, retry, resourceId, onResource, tourId, onTour, draft, setDraft, openItem, focus }: Props) {
  const { data, notify, refresh } = useApp();
  const { busy, run } = useAction();
  const day = isoDay(date);
  const resource = resources.find((r) => r.id === resourceId);
  const ctx = `${resourceId ?? ''}|${day}`;
  const [q, setQ] = useState('');
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const mapKey = useLoad(() => data.mapKey(), 'map-key');
  const tours = useLoad(() => data.tours(day, day), `tours-${day}`, true);
  const loaded = useLoad(() => (tourId ? data.tour(tourId) : Promise.resolve(undefined)), `tour-${tourId ?? '-'}`, true);

  // ---------- Stopps ----------
  const own = (bookings ?? []).filter((b) => b.resourceId === resourceId).sort((a, b) => a.start.localeCompare(b.start));
  const defaults = own.filter(located).map((b) => `b:${b.id}`);
  const mine = draft.ctx === ctx;
  // Eine gespeicherte Tour gehört nur zu dieser Ressource und diesem Tag
  const saved = mine && draft.tour ? draft.tour : loaded.data && loaded.data.date === day && loaded.data.resource?.id === resourceId ? loaded.data : undefined;
  const fromTour = (t: Tour) => t.stops.map((s) => {
    const b = own.find((x) => x.id === s.bookingId) ?? own.find((x) => s.workOrder && x.workOrder?.id === s.workOrder.id);
    const r = b ? undefined : reqs?.find((x) => (s.workOrder ? x.workOrder?.id === s.workOrder.id : !!x.service && stopName(x) === s.name));
    return b ? `b:${b.id}` : r ? `r:${r.id}` : `?:${s.name}`;
  });
  const wanted = mine && draft.order ? draft.order : saved ? fromTour(saved) : [...defaults, ...(!mine ? draft.order?.filter((k) => k.startsWith('r:')) ?? [] : [])];
  const toStop = (key: string): Stop | undefined => {
    const id = key.slice(2);
    if (key.startsWith('r:')) {
      const r = reqs?.find((x) => x.id === id);
      return r && located(r) ? { key, req: r, name: r.name, title: itemTitle(r), account: r.account, city: r.city, lat: r.lat, lon: r.lon, minutes: r.duration } : undefined;
    }
    const b = own.find((x) => x.id === id);
    if (!b || !located(b)) return undefined;
    const s = spanOf(b);
    return { key, booking: b, name: b.name, title: itemTitle(b), account: b.account, city: b.city, lat: b.lat, lon: b.lon, minutes: Math.max(5, (s.end - s.start) / MIN - (b.travel ?? 0)) };
  };
  const isFixed = (s: Stop) => !!s.booking && !movable(s.booking);
  const known = [...new Set(wanted)].map(toStop).filter((s): s is Stop => !!s);
  // Begonnene Einsätze liegen fest und stehen deshalb vorn
  const stops = [...known.filter(isFixed), ...known.filter((s) => !isFixed(s))];
  const keys = stops.map((s) => s.key);
  const gone = saved && !(mine && draft.order) ? wanted.filter((k) => k.startsWith('?:')).map((k) => k.slice(2)) : [];

  // ---------- Strecke und Zeiten ----------
  const home = resource?.home;
  const back = !!home && (mine ? draft.back ?? true : true);
  const points = [...(home ? [home] : []), ...stops, ...(home && back && stops.length ? [home] : [])];
  const { route, busy: routing, failed } = useRoute(stops.length ? points : [], mapKey.data);
  const legs = stops.map((_, i) => route?.legs[i - 1 + (home ? 1 : 0)]);
  const planning = mine && (!!draft.order || !!draft.time) || keys.some((k) => k.startsWith('r:'));
  const firstBooked = stops.find((s) => s.booking && !isFixed(s))?.booking;
  const start = mine && draft.time ? new Date(`${day}T${draft.time}`).getTime() : firstBooked ? Date.parse(firstBooked.start) : atHour(date, BOARD.workStart).getTime();
  const blocks = [...own.filter((b) => !keys.includes(`b:${b.id}`)), ...absences.filter((a) => a.resourceId === resourceId)].map(spanOf);
  const slots: Slot[] = planning
    ? timetable(start, stops.map((s, i) => ({ minutes: s.minutes, drive: Math.ceil(legs[i]?.minutes ?? 0), fixed: isFixed(s) ? spanOf(s.booking!) : undefined })), blocks)
    : stops.map((s) => { const x = spanOf(s.booking!); return { depart: x.start, arrive: x.start + (s.booking!.travel ?? 0) * MIN, end: x.end }; });
  const changes = stops.map((s, i) => ({ s, slot: slots[i] })).filter(({ s, slot }) => !isFixed(s) && (s.req || Math.abs(Date.parse(s.booking!.start) - slot.depart) >= MIN || Math.abs(Date.parse(s.booking!.end) - slot.end) >= MIN));
  const lastLeg = back && route && home ? route.legs[route.legs.length - 1].minutes : 0;
  const finish = slots.length ? slots[slots.length - 1].end + lastLeg * MIN : undefined;
  const outside = (s: Stop, slot: Slot) => !!s.req && ((!!s.req.to && slot.arrive > Date.parse(s.req.to)) || (!!s.req.from && slot.end < Date.parse(s.req.from)));

  const edit = (p: Partial<Draft>) => setDraft((d) => ({ ...(d.ctx === ctx ? d : { back: d.back }), order: keys, tour: saved, optimized: false, ...p, ctx }));
  const toggle = (key: string) => edit({ order: keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key] });
  const move = (i: number, by: number) => { const o = [...keys]; [o[i], o[i + by]] = [o[i + by], o[i]]; edit({ order: o }); };
  const optimize = () => {
    const fixed = stops.filter(isFixed), free = stops.filter((s) => !isFixed(s));
    const order = bestOrder(free, fixed.at(-1) ?? home, back ? home : undefined).map((i) => free[i].key);
    edit({ order: [...fixed.map((s) => s.key), ...order], optimized: true });
  };
  const reset = () => { setDraft({ ctx, back: draft.back }); onTour(undefined); };

  // ---------- Offene Aufträge ----------
  const anchor = stops.at(-1) ?? home;
  const list = (reqs ?? []).filter((r) => !keys.includes(`r:${r.id}`) && `${r.name} ${itemTitle(r)} ${r.account} ${r.city}`.toLowerCase().includes(q.trim().toLowerCase()))
    .map((r) => ({ r, far: anchor && located(r) ? airKm(anchor, r) : undefined }))
    .sort((a, b) => Number(itemId(b.r) === focus) - Number(itemId(a.r) === focus) || (resource ? (a.far ?? 1e6) - (b.far ?? 1e6) : 0));
  /** Nimmt der Reihe nach den nächstgelegenen Auftrag, solange er vor Feierabend fertig wird. */
  const fill = () => {
    const close = atHour(date, BOARD.workEnd).getTime();
    let t = slots.length ? slots[slots.length - 1].end : start;
    let at: { lat: number; lon: number } | undefined = anchor;
    const rest = (reqs ?? []).filter((r) => !keys.includes(`r:${r.id}`)).filter(located).filter((r) => (!r.from || Date.parse(r.from) < close) && (!r.to || Date.parse(r.to) >= atHour(date, 0).getTime()));
    const add: string[] = [];
    while (rest.length) {
      rest.sort((a, b) => (at ? airKm(at, a) - airKm(at, b) : 0));
      const i = rest.findIndex((r) => {
        const need = (at ? roadMinutes(at, r) : 0) + r.duration;
        return freeFrom(t, need, blocks) + need * MIN + (back && home ? roadMinutes(r, home) * MIN : 0) <= close;
      });
      if (i < 0) break;
      const [r] = rest.splice(i, 1);
      const need = (at ? roadMinutes(at, r) : 0) + r.duration;
      t = freeFrom(t, need, blocks) + need * MIN;
      at = r;
      add.push(`r:${r.id}`);
    }
    if (add.length) edit({ order: [...keys, ...add] });
    else notify(`Bis ${BOARD.workEnd} Uhr passt kein weiterer Auftrag in den Tag.`);
  };

  // ---------- Speichern ----------
  const save = async (name: string, status: number, book: boolean) => {
    const tour: Tour = {
      id: saved?.id, name, date: day, status, resource: resource && { id: resource.id, name: resource.name }, start: home, optimized: !!(mine && draft.optimized), km: route?.km, minutes: route?.minutes, url: navigationUrl(points),
      stops: stops.map((s, i) => {
        const x = (s.req ?? s.booking)!;
        const old = saved?.stops.find((o) => (s.booking && o.bookingId === s.booking.id) || (o.workOrder ? o.workOrder.id === x.workOrder?.id : !!x.service && !o.bookingId && o.name === stopName(x)));
        return {
          id: old?.id, name: stopName(s), accountId: x.accountId, workOrder: x.workOrder, bookingId: s.booking?.id, address: x.address, lat: s.lat, lon: s.lon,
          legMinutes: legs[i]?.minutes, legKm: legs[i]?.km, arrival: new Date(slots[i].arrive).toISOString(), stay: s.minutes,
        };
      }),
    };
    let order = keys, done = 0, stored: Tour | undefined;
    const ok = await run(async () => {
      stored = await data.saveTour(tour);
      if (!book) return;
      try {
        for (const { s, slot } of changes) {
          const from = new Date(slot.depart), to = new Date(slot.end), travel = Math.round((slot.arrive - slot.depart) / MIN);
          if (s.booking) await data.moveBooking(s.booking, resource!.id, from, to, travel);
          else {
            const id = await data.book(s.req!, resource!.id, from, to, travel);
            order = order.map((k) => (k === s.key ? `b:${id}` : k));
            await data.linkStop(stored.stops[stops.indexOf(s)].id!, id);
          }
          done++;
        }
      } catch (e) { throw new Error(`Die Tour ist gespeichert, aber erst ${done} von ${changes.length} Terminen sind gebucht. ${errorText(e)}`, { cause: e }); }
    });
    if (stored) {
      const complete = ok && (book || !changes.length);
      setDraft({ ctx, back, tour: stored, order: complete ? undefined : order, time: complete ? undefined : hhmm(start) });
      onTour(stored.id);
      setSaving(false);
      if (ok) notify(book && changes.length ? `Tour gespeichert und ${changes.length} ${changes.length === 1 ? 'Termin' : 'Termine'} gebucht` : 'Tour gespeichert');
      else refresh();
    }
  };

  // ---------- Karte ----------
  const title = (x: Requirement | Booking) => `${itemTitle(x)} ${x.account ?? ''}`;
  const pins: Pin[] = [];
  const lines: Line[] = [];
  if (home && resource) pins.push({ id: 'home', ...home, home: true, color: resource.color, title: `Start: ${home.label}` });
  for (const { r } of list) if (located(r)) pins.push({ id: r.id, lat: r.lat, lon: r.lon, color: '#fff', open: true, service: !!r.service, title: title(r), sub: [r.city, fmtDuration(r.duration), r.priority].filter(Boolean).join(' · '), focus: itemId(r) === focus, onClick: () => (resource ? toggle(`r:${r.id}`) : openItem({ req: r })) });
  if (resource) {
    stops.forEach((s, i) => pins.push({ id: s.key, lat: s.lat, lon: s.lon, label: String(i + 1), color: resource.color, title: `${s.name} ${s.account ?? ''}`, sub: `Ankunft ${clock(slots[i].arrive)} Uhr`, onClick: () => openItem(s.req ? { req: s.req } : { booking: s.booking! }) }));
    if (route) lines.push({ id: 'route', path: route.path, color: resource.color, dashed: route.estimated });
  } else for (const r of resources) {
    const day = (bookings ?? []).filter((b) => b.resourceId === r.id).filter(located).sort((a, b) => a.start.localeCompare(b.start));
    day.forEach((b, i) => pins.push({ id: b.id, lat: b.lat, lon: b.lon, label: String(i + 1), color: r.color, title: title(b), sub: `${r.name}, ${fmtTime(b.start)} Uhr`, onClick: () => onResource(r.id) }));
    if (day.length > 1) lines.push({ id: r.id, path: [day.map((b) => [b.lat, b.lon])], color: r.color, dashed: true });
  }
  const without = (bookings ?? []).filter((b) => (!resource || b.resourceId === resource.id) && !located(b)).length + (reqs ?? []).filter((r) => !located(r)).length;
  const ready = !!bookings && !!reqs && !loaded.loading;

  return (
    <div className="planner">
      <aside className="plan-pane" aria-label="Tour planen">
        <Field label="Wer fährt?">{(id) => (
          <select id={id} value={resourceId ?? ''} onChange={(e) => { onResource(e.target.value || undefined); onTour(undefined); }}>
            <option value="">Alle anzeigen</option>{resources.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>)}</Field>
        {(error || loaded.error) && <Failed text={(error ?? loaded.error)!} retry={error ? retry : loaded.reload} />}

        {!resource && <>
          <p className="muted small-text">Wähle, wer fährt, um eine Tour zu planen. Ohne Auswahl öffnet ein Klick auf einen Auftrag den Termin mit Vorschlägen.</p>
          {!!tours.data?.length && <section className="saved"><h3>Touren am {fmtDate(date)}</h3>{tours.data.map((t) => (
            <button key={t.id} className="req" disabled={!t.resource} onClick={() => { onResource(t.resource!.id); onTour(t.id); setDraft({ ctx: '' }); }}><strong>{t.name}</strong><span className="muted">{[t.resource?.name, `${t.stopCount ?? 0} Stopps`, t.km && km(t.km)].filter(Boolean).join(' · ')}</span></button>))}</section>}
        </>}

        {resource && <section className="tour" aria-label="Tour">
          <div className="line"><h3>{saved?.name ?? 'Tour'}</h3>{saved && <span className="tag tag-blue">{TOUR_STATUS[saved.status] ?? 'Gespeichert'}</span>}</div>
          {!ready && <Loading rows={3} />}
          {ready && <>
            <p className="totals">{stops.length ? <><strong>{stops.length} {stops.length === 1 ? 'Stopp' : 'Stopps'}</strong>, {km(route?.km ?? 0)}, {fmtDuration(route?.minutes ?? 0)} Fahrzeit{finish && `, fertig um ${clock(finish)} Uhr`}</> : 'Klicke auf der Karte oder in der Liste auf die Aufträge für diese Tour.'}</p>
            {!!stops.length && (routing || route?.estimated) && <p className="muted small-text">{routing ? 'Die Strecke wird berechnet …' : failed ? 'Der Kartendienst antwortet nicht. Fahrzeiten sind nach Entfernung geschätzt.' : 'Fahrzeiten sind nach Entfernung geschätzt.'}</p>}
            {!!gone.length && <p className="hint small-text">Nicht mehr offen oder bei jemand anderem: {gone.join(', ')}</p>}
            <div className="tour-options">
              <label>Abfahrt<input type="time" value={hhmm(start)} step={300} onChange={(e) => e.target.value && edit({ time: e.target.value })} /></label>
              {home && <label className="check"><input type="checkbox" checked={back} onChange={(e) => edit({ back: e.target.checked })} />Rückfahrt einrechnen</label>}
            </div>
            <ol className="stops">
              <li className="stop-start"><i style={{ borderColor: resource.color }} /><span>{home ? home.label : 'Ohne Startort, die Tour beginnt beim ersten Stopp'}</span></li>
              {stops.map((s, i) => {
                const slot = slots[i], moved = s.booking && changes.some((c) => c.s === s);
                return (
                  <li key={s.key}>
                    <i style={{ background: resource.color }}>{i + 1}</i>
                    <button className="stop-main" onClick={() => openItem(s.req ? { req: s.req } : { booking: s.booking! })}>
                      <strong>{s.account ?? s.name}</strong>
                      <span>{clock(slot.arrive)} bis {clock(slot.end)} Uhr{moved && ` (bisher ${fmtTime(s.booking!.start)})`}</span>
                      <small>{[s.title, s.city, legs[i] && `${Math.round(legs[i].minutes)} Min. Anfahrt`, isFixed(s) ? s.booking!.statusName : s.req && 'noch nicht gebucht', stopStatus(saved, s)].filter(Boolean).join(' · ')}</small>
                      {outside(s, slot) && <small className="late"><WarningRegular />außerhalb der zugesagten Zeit</small>}
                    </button>
                    {!isFixed(s) && <span className="stop-actions">
                      <button className="icon-btn small" aria-label={`${s.name} früher`} disabled={i === 0 || isFixed(stops[i - 1])} onClick={() => move(i, -1)}><ArrowUpRegular /></button>
                      <button className="icon-btn small" aria-label={`${s.name} später`} disabled={i === stops.length - 1} onClick={() => move(i, 1)}><ArrowDownRegular /></button>
                      <button className="icon-btn small" aria-label={`${s.name} aus der Tour nehmen`} onClick={() => toggle(s.key)}><DismissRegular /></button>
                    </span>}
                  </li>);
              })}
            </ol>
            {finish && finish > atHour(date, BOARD.endHour).getTime() && <p className="hint small-text">Die Tour endet erst um {clock(finish)} Uhr.</p>}
            <div className="actions">
              <button className="btn small" disabled={stops.length < 2} onClick={optimize}><FlashRegular />Reihenfolge optimieren</button>
              <button className="btn small" disabled={!list.length} onClick={fill} title="Nimmt die nächstgelegenen Aufträge auf, bis der Tag voll ist"><AddRegular />Tag auffüllen</button>
              {!planning && stops.length > 0 && <button className="btn small" onClick={() => edit({})} title="Reiht die Einsätze mit Fahrzeit neu aneinander"><ClockRegular />Fahrzeiten einrechnen</button>}
              {stops.length > 0 && <a className="btn small" href={navigationUrl(points)} target="_blank" rel="noopener noreferrer"><DirectionsRegular />Google Maps</a>}
              {(planning || saved) && <button className="btn small" onClick={reset}>{planning ? 'Verwerfen' : 'Schließen'}</button>}
              {saved && <button className="btn small" disabled={busy} onClick={() => setRemoving(true)}><DeleteRegular />Löschen</button>}
            </div>
            <button className="btn accent" disabled={!stops.length || busy || routing} onClick={() => setSaving(true)}><SaveRegular />Tour speichern</button>
          </>}
        </section>}

        <section className="open-list" aria-label="Offene Aufträge">
          <h3>Einzuplanen<span className="count">{reqs ? list.length : '–'}</span></h3>
          <div className="search"><SearchRegular /><input type="search" aria-label="Aufträge auf der Karte durchsuchen" placeholder="Auftrag, Firma oder Ort" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          {!reqs && !error && <Loading rows={4} />}
          {reqs && !list.length && <Empty title="Nichts einzuplanen" />}
          {list.map(({ r, far }) => (
            <button key={r.id} className={`req kind-${kindOf(r)}${itemId(r) === focus ? ' focus' : ''}`} disabled={!!resource && !located(r)} onClick={() => (resource ? toggle(`r:${r.id}`) : openItem({ req: r }))}>
              <span className="line"><strong><KindIcon item={r} />{itemTitle(r)}</strong><span>{fmtDuration(r.duration)}</span></span>
              <span>{r.account ?? 'Ohne Firma'}</span>
              <span className="muted">{[itemTitle(r) !== r.name && r.name, r.city, r.priority, r.to && `bis ${fmtDate(r.to)}`, !located(r) ? 'ohne Koordinaten' : resource && far != null && `${km(far)} entfernt`].filter(Boolean).join(' · ')}</span>
            </button>))}
        </section>
      </aside>
      <div className="map-area">
        <PlanMap pins={pins} lines={lines} mapKey={mapKey.data} fitKey={`${ctx}|${ready}|${saved?.id ?? ''}`} />
        <div className="legend">{reqs?.some((r) => r.workOrder) && <span><i className="open" />Auftrag einzuplanen</span>}{reqs?.some((r) => r.service) && <span><i className="open service" />Serviceaktivität einzuplanen</span>}<span><i className="num">1</i>{resource ? 'Stopp der Tour' : 'gebucht, Farbe je Ressource'}</span>{without > 0 && <span>{without} ohne Koordinaten</span>}</div>
      </div>
      {saving && resource && <SaveDialog initial={saved?.name ?? `Tour ${resource.name} ${fmtDate(date)}`} status={saved?.status ?? TOUR_PLANNED} busy={busy} booked={changes.filter((c) => c.s.req).length} moved={changes.filter((c) => c.s.booking).length} late={changes.filter((c) => outside(c.s, c.slot)).length} onClose={() => setSaving(false)} onSave={save} />}
      {removing && saved && <Dialog title="Tour löschen" onClose={() => setRemoving(false)} footer={<><button className="btn" onClick={() => setRemoving(false)}>Abbrechen</button>
        <button className="btn primary" disabled={busy} onClick={async () => { if (await run(() => data.deleteTour(saved.id!), 'Tour gelöscht')) { setRemoving(false); reset(); } }}>Tour löschen</button></>}>
        <p>„{saved.name}“ wird mit allen Stopps gelöscht. Gebuchte Termine bleiben in der Plantafel stehen.</p></Dialog>}
    </div>
  );
}

const stopStatus = (t: Tour | undefined, s: Stop) => {
  const x = t?.stops.find((o) => o.workOrder && o.workOrder.id === (s.req ?? s.booking)?.workOrder?.id);
  return x?.status && x.status !== TOUR_PLANNED ? STOP_STATUS[x.status] : undefined;
};

function SaveDialog({ initial, status: old, busy, booked, moved, late, onClose, onSave }: { initial: string; status: number; busy: boolean; booked: number; moved: number; late: number; onClose: () => void; onSave: (name: string, status: number, book: boolean) => void }) {
  const [name, setName] = useState(initial);
  const [status, setStatus] = useState(old);
  const [book, setBook] = useState(true);
  const n = booked + moved;
  return (
    <Dialog title="Tour speichern" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Abbrechen</button><button className="btn primary" disabled={busy || !name.trim()} onClick={() => onSave(name.trim(), status, book)}>{n && book ? 'Speichern und buchen' : 'Speichern'}</button></>}>
      <Field label="Name der Tour *">{(id) => <input id={id} autoFocus value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />}</Field>
      <Field label="Status">{(id) => <select id={id} value={status} onChange={(e) => setStatus(+e.target.value)}>{Object.entries(TOUR_STATUS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>}</Field>
      {n > 0 && <label className="check"><input type="checkbox" checked={book} onChange={(e) => setBook(e.target.checked)} />Termine gleich in der Plantafel buchen</label>}
      {n > 0 && book && <p>{[booked && `${booked} ${booked === 1 ? 'Auftrag wird' : 'Aufträge werden'} neu gebucht`, moved && `${moved} ${moved === 1 ? 'Termin wird' : 'Termine werden'} verschoben`].filter(Boolean).join(', ')}.</p>}
      {late > 0 && <p className="hint">{late} {late === 1 ? 'Stopp liegt' : 'Stopps liegen'} außerhalb der zugesagten Zeit.</p>}
    </Dialog>
  );
}
