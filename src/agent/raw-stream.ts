/** Teile einer Aktivität, die hier gebraucht werden */
interface RawActivity { type?: string; text?: string; conversation?: { id?: string } }

const listeners = new Set<(r: Response) => Promise<unknown>>();
let installed = false;

/** Das SDK bietet keinen Zugriff auf die Rohdaten, deshalb liest die App bei fetch mit. Nur Antworten von Copilot Studio werden kopiert. */
function install() {
  if (installed) return;
  installed = true;
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const r = await original(input, init);
    if (listeners.size && /\.powerplatform\.com\/copilotstudio\//.test(r.url)) {
      const read = Promise.all([...listeners].map((l) => l(r.clone())));
      // Nach einem Fehler bricht das SDK die Verbindung ab, deshalb wird die Begründung vorher gelesen
      if (!r.ok) await read;
    }
    return r;
  };
}

/** Liest die Antworten des Agenten mit, bis `stop` aufgerufen wird. */
export function listen() {
  install();
  let ok: Promise<string>[] = [], failed: Promise<string> | undefined;
  const add = (r: Response) => { const text = read(r); if (r.ok) ok.push(text); else failed ??= text; return text; };
  listeners.add(add);
  return {
    activities: async () => (await Promise.all(ok)).flatMap(parse),
    failure: async () => (await failed) ?? '',
    clear() { ok = []; },
    stop() { listeners.delete(add); },
  };
}

/** Liest höchstens bis zum Endereignis. Bricht das SDK die Verbindung ab, bleibt das Gelesene erhalten. */
async function read(r: Response) {
  const reader = r.body?.getReader(), decoder = new TextDecoder();
  let text = '';
  try {
    while (reader && !/^event: ?end/m.test(text)) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
    }
    void reader?.cancel().catch(() => {});
  } catch { /* abgebrochen */ }
  return text;
}

function parse(text: string): RawActivity[] {
  return text.split(/\r?\n\r?\n/).flatMap((block) => {
    const data = block.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5)).join('\n');
    try { const v: unknown = JSON.parse(data); return v && typeof v === 'object' ? [v as RawActivity] : []; } catch { return []; }
  });
}
