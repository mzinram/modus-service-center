import { Fragment, useMemo } from 'react';
import DOMPurify from 'dompurify';
import { useApp, useLoad } from '../app-context';
import { fmtDateTime } from '../format';
import { Failed, Loading } from '../ui';

/** Kopfzeilen und Inhalt einer E-Mail, Inhalt bereinigt und in einem isolierten Rahmen */
export function EmailBody({ id }: { id: string }) {
  const { data } = useApp();
  const r = useLoad(() => data.email(id), id);
  const doc = useMemo(() => {
    if (!r.data) return '';
    // Fremdes HTML: bereinigen, keine Skripte, keine externen Bilder (Tracking), nur in isoliertem Rahmen anzeigen
    const clean = DOMPurify.sanitize(r.data.html, { FORBID_TAGS: ['style', 'form', 'input', 'button', 'iframe', 'link', 'meta', 'base'], FORBID_ATTR: ['srcset', 'background'] });
    const policy = "default-src 'none'; img-src data:; style-src 'unsafe-inline'";
    return `<!doctype html><meta http-equiv="Content-Security-Policy" content="${policy}"><style>body{font:15px/1.55 "Segoe UI",system-ui,sans-serif;color:#1a171b;margin:0;overflow-wrap:anywhere}img:not([src^="data:"]){display:none}</style>${clean}`;
  }, [r.data]);
  if (r.error) return <Failed text={r.error} retry={r.reload} />;
  if (!r.data) return <Loading rows={4} />;
  const m = r.data;
  return (
    <>
      <dl className="mail-meta">{([['Betreff', m.subject], ['Von', m.from ?? '–'], ['An', m.to ?? '–'], ['Cc', m.cc], ['Bcc', m.bcc], [m.incoming ? 'Empfangen' : 'Gesendet', fmtDateTime(m.date)], ['Status', m.status],
        ['Anhänge', m.files.length ? m.files.join(', ') : m.attachments || undefined]] as const).map(([k, v]) => v && <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl>
      <iframe className="mail-frame" sandbox="" srcDoc={doc} title="Inhalt der E-Mail" />
    </>
  );
}
