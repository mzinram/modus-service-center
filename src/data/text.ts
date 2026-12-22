/** HTML in Text; DOMParser führt nichts aus und lädt nichts nach. */
export function toText(html?: string) {
  if (!html) return undefined;
  if (!/<[a-z!/]/i.test(html)) return html.trim();
  const doc = new DOMParser().parseFromString(html.replace(/<(br|\/p|\/div|\/tr|\/li)[^>]*>/gi, '$&\n'), 'text/html');
  doc.querySelectorAll('style,script,title').forEach((x) => x.remove());
  return doc.body.textContent?.replace(/[ \t\u00a0]+/g, ' ').replace(/\s*\n\s*\n\s*/g, '\n\n').trim() || undefined;
}
