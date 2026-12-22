import { Fragment } from 'react';
import { useApp, useLoad } from '../app-context';
import { fmtDateTime } from '../format';
import { HtmlFrame } from './HtmlFrame';
import { Failed, Loading } from '../ui';

/** Kopfzeilen und Inhalt einer E-Mail, Inhalt bereinigt und in einem isolierten Rahmen */
export function EmailBody({ id }: { id: string }) {
  const { data } = useApp();
  const r = useLoad(() => data.email(id), id);
  if (r.error) return <Failed text={r.error} retry={r.reload} />;
  if (!r.data) return <Loading rows={4} />;
  const m = r.data;
  return (
    <>
      <dl className="mail-meta">{([['Betreff', m.subject], ['Von', m.from ?? '–'], ['An', m.to ?? '–'], ['Cc', m.cc], ['Bcc', m.bcc], [m.incoming ? 'Empfangen' : 'Gesendet', fmtDateTime(m.date)], ['Status', m.status],
        ['Anhänge', m.files.length ? m.files.join(', ') : m.attachments || undefined]] as const).map(([k, v]) => v && <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl>
      <HtmlFrame html={m.html} title="Inhalt der E-Mail" />
    </>
  );
}
