import { useMemo } from 'react';
import DOMPurify from 'dompurify';

/** Fremdes HTML: bereinigt, ohne Skripte und externe Bilder (Tracking), nur in isoliertem Rahmen */
export function HtmlFrame({ html, title }: { html: string; title: string }) {
  const doc = useMemo(() => {
    const clean = DOMPurify.sanitize(html, { FORBID_TAGS: ['style', 'form', 'input', 'button', 'iframe', 'link', 'meta', 'base'], FORBID_ATTR: ['srcset', 'background'] });
    const policy = "default-src 'none'; img-src data:; style-src 'unsafe-inline'";
    return `<!doctype html><meta http-equiv="Content-Security-Policy" content="${policy}"><style>body{font:15px/1.55 "Segoe UI",system-ui,sans-serif;color:#1a171b;margin:0;overflow-wrap:anywhere}img:not([src^="data:"]){display:none}</style>${clean}`;
  }, [html]);
  return <iframe className="mail-frame" sandbox="" srcDoc={doc} title={title} />;
}
