import { useMemo } from 'react';
import DOMPurify from 'dompurify';
import { useApp, useLoad } from '../app-context';
import { Failed, Loading } from '../ui';

/** Inhalt einer E-Mail, bereinigt und in einem isolierten Rahmen */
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
  return (
    <>
      <dl className="mail-meta">
        <dt>Von</dt><dd>{r.data.from ?? '–'}</dd><dt>An</dt><dd>{r.data.to ?? '–'}</dd>
        {r.data.attachments > 0 && <><dt>Anhänge</dt><dd>{r.data.attachments}</dd></>}
      </dl>
      <iframe className="mail-frame" sandbox="" srcDoc={doc} title="Inhalt der E-Mail" />
    </>
  );
}
