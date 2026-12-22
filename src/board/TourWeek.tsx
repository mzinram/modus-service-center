import { AddRegular } from '@fluentui/react-icons';
import { useApp, useLoad } from '../app-context';
import { TOUR_PLANNED, TOUR_STATUS } from '../config';
import { fmtDuration } from '../format';
import type { TourHead } from '../types';
import { Failed, Loading } from '../ui';
import { isoDay, sameDay } from './plan';

/** Alle Servicetouren einer Woche, je Tag eine Spalte */
export function TourWeek({ days, onOpen, onPlan }: { days: Date[]; onOpen: (t: TourHead) => void; onPlan: (day: Date) => void }) {
  const { data } = useApp();
  const from = isoDay(days[0]), to = isoDay(days[days.length - 1]);
  const r = useLoad(() => data.tours(from, to), `${from}|${to}`, true);
  if (r.error) return <div className="tour-week"><Failed text={r.error} retry={r.reload} /></div>;
  return (
    <div className="tour-week">{days.map((d) => {
      const tours = r.data?.filter((t) => t.date === isoDay(d));
      return (
        <section key={d.getTime()} className={sameDay(d, new Date()) ? 'today' : ''}>
          <h3>{d.toLocaleDateString('de-DE', { weekday: 'long' })}<small>{d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}</small></h3>
          {r.loading && <Loading rows={2} />}
          {tours?.map((t) => (
            <button key={t.id} className="tour-card" onClick={() => onOpen(t)}>
              <strong>{t.name}</strong><span>{t.resource?.name ?? 'Ohne Ressource'}</span>
              <small>{[`${t.stopCount ?? 0} Stopps`, t.km != null && `${Math.round(t.km)} km`, t.minutes != null && `${fmtDuration(t.minutes)} Fahrt`].filter(Boolean).join(' · ')}</small>
              {t.status !== TOUR_PLANNED && <span className="tag tag-blue">{TOUR_STATUS[t.status]}</span>}
            </button>))}
          {tours?.length === 0 && <p className="muted small-text">Noch keine Tour</p>}
          <button className="btn small" onClick={() => onPlan(d)}><AddRegular />Tour planen</button>
        </section>);
    })}</div>
  );
}
