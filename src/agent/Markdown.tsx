import DOMPurify from 'dompurify';
import { marked } from 'marked';

const TAGS = ['p', 'br', 'strong', 'em', 'del', 'code', 'pre', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'hr', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'a'];

/** Antwort des Agenten mit Absätzen, Listen und Tabellen. Bilder und eigenes HTML bleiben draußen. */
export function Markdown({ text }: { text: string }) {
  const html = DOMPurify.sanitize(marked.parse(text, { async: false, breaks: true, gfm: true }), { ALLOWED_TAGS: TAGS, ALLOWED_ATTR: ['href'], ALLOWED_URI_REGEXP: /^https:/i });
  return <div className="md" dangerouslySetInnerHTML={{ __html: html.replaceAll('<a ', '<a target="_blank" rel="noopener noreferrer" ') }} />;
}
