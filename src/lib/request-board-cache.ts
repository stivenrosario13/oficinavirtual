export const administrativeBoardUrl = '/api/institutional-documents?area=communications&channel=all&view=all&administrative=1&summary=1';
export const warehouseBoardUrl = '/api/institutional-documents?area=communications&channel=requirements&warehouse=1&summary=1&view=';

type Entry = { rows?: unknown[]; loadedAt?: number; pending?: Promise<unknown[]> };
const boards = new Map<string, Entry>();
const key = (sessionId: string, url: string) => JSON.stringify([sessionId, url]);
const freshForMs = 60_000;
let activeSession: string | undefined;

export function boardSnapshot<T>(sessionId: string, url: string): T[] | undefined {
  return boards.get(key(sessionId, url))?.rows as T[] | undefined;
}

export function loadBoard<T>(sessionId: string, url: string, read: () => Promise<T[]>, reuse = false): Promise<T[]> {
  const id = key(sessionId, url);
  const entry = boards.get(id) ?? {};
  if (reuse === true && entry.pending) return entry.pending as Promise<T[]>;
  if (reuse === true && entry.rows && Date.now() - (entry.loadedAt ?? 0) < freshForMs) return Promise.resolve(entry.rows as T[]);
  const pending = Promise.resolve().then(read).then(rows => {
    if (!Array.isArray(rows)) throw new Error('El servidor no devolvió un listado válido.');
    if (boards.get(id) === entry && entry.pending === pending) {
      entry.rows = rows;
      entry.loadedAt = Date.now();
    }
    return rows;
  }).finally(() => {
    if (entry.pending === pending) entry.pending = undefined;
  });
  entry.pending = pending;
  boards.set(id, entry);
  return pending;
}

export async function readBoard(url: string, fetcher: typeof fetch) {
  const response = await fetcher(url, { credentials: 'same-origin', cache: 'no-store' });
  if (!response.ok) throw new Error('No se pudo cargar el listado de solicitudes.');
  return response.json();
}

export function prepareRequestBoards(session: {id: string; role: string; supportTeam?: string | null; mustChangePassword?: boolean} | null, fetcher: typeof fetch) {
  if (activeSession !== session?.id) {
    activeSession = session?.id;
    boards.clear();
  }
  if (!session || session.mustChangePassword) return;
  const urls: string[] = [];
  if (session.role === 'Administrator') urls.push(administrativeBoardUrl);
  if (session.role === 'Administrator' || session.role === 'Warehouse' || session.supportTeam === 'WAREHOUSE') urls.push(warehouseBoardUrl + 'all');
  for (const url of urls) {
    void loadBoard(session.id, url, () => readBoard(url, fetcher), true).catch(() => {});
  }
}
