import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { BellRing, Check, Clock3, ExternalLink, Monitor, Plus, Printer, RefreshCw, Ticket, Volume2, VolumeX, X } from "lucide-react";
import { apiFetch } from "@/lib/api-fetch";
import { fmtDateTime } from "@/lib/display";
import "./serviceTurns.css";

const apiPath = "/api/service-turns";
export const publicServiceTurnsPath = "/turnos/pantalla";
type Department = { id: number; name: string; prefix: string };
type WindowDesk = { id: number; name: string; departmentId: number };
type PublicCall = { code: string; department: string; windowName: string; calledAt: string };
type Turn = Omit<PublicCall, "windowName" | "calledAt"> & {
  id: string;
  departmentId: number;
  issuedAt: string;
  status: "waiting" | "called" | "completed" | "absent";
  windowId?: number;
};
type Board = { departments: Department[]; windows: WindowDesk[]; turns: Turn[] };
type TurnAction = "next" | "repeat" | "completed" | "absent";

async function readResult<T>(response: Response): Promise<T> {
  const result = await response.json().catch(() => null);
  if (!response.ok || result === null) throw new Error(result?.error || "No se pudo consultar el servicio de turnos.");
  return result as T;
}

function useTurnBoard<T>(publicView: boolean, onSessionExpired?: () => void) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  const pending = useRef<AbortController>(null);
  const refresh = useCallback(async (replace = false) => {
    if (pending.current && !replace) return;
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    try {
      const options: RequestInit = { cache: "no-store", signal: AbortSignal.any([request.signal, AbortSignal.timeout(15000)]) };
      const response = publicView
        ? await fetch(`${apiPath}/public`, { ...options, credentials: "omit" })
        : await apiFetch(`${apiPath}/board`, options);
      if (response.status === 401 && !publicView && !request.signal.aborted) onSessionExpired?.();
      const board = await readResult<T>(response);
      if (request.signal.aborted) return;
      setData(board);
      setError("");
    } catch (cause) {
      if (!request.signal.aborted) setError((cause as Error).message);
    } finally {
      if (pending.current === request) pending.current = null;
    }
  }, [publicView, onSessionExpired]);
  useEffect(() => {
    void refresh(true);
    const timer = window.setInterval(() => void refresh(), 4000);
    const online = () => void refresh(true);
    window.addEventListener("online", online);
    return () => { pending.current?.abort(); window.clearInterval(timer); window.removeEventListener("online", online); };
  }, [refresh]);
  return { data, error, refresh };
}

export function PublicServiceTurns() {
  const { data: calls, error } = useTurnBoard<PublicCall[]>(true);
  const [current, ...other] = calls ?? [];
  const [voice, setVoice] = useState(false);
  const previousCalls = useRef<PublicCall[]>(undefined);
  const announcer = useRef<ReturnType<typeof createTurnAnnouncer>>(null);
  const speech = window.speechSynthesis;
  useEffect(() => { document.title = "Turnos · Grupo Tejeda"; }, []);
  useEffect(() => {
    speech?.getVoices();
    return () => announcer.current?.stop();
  }, [speech]);
  useEffect(() => {
    if (!calls) return;
    const previous = previousCalls.current;
    previousCalls.current = calls;
    if (!voice) return;
    if (!previous) {
      if (calls[0]) announcer.current?.enqueue(turnMessage(calls[0]));
      return;
    }
    const announced = new Map(previous.map(call => [call.code, call.calledAt]));
    for (const call of [...calls].reverse()) {
      if (announced.get(call.code) !== call.calledAt) announcer.current?.enqueue(turnMessage(call));
    }
  }, [calls, voice]);

  function toggleVoice() {
    if (voice) {
      announcer.current?.stop();
      announcer.current = null;
    } else {
      previousCalls.current = calls;
      announcer.current = createTurnAnnouncer(speech);
      if (current) announcer.current.enqueue(turnMessage(current));
      else announcer.current.enqueue("Anuncios de turnos activados.", false);
    }
    setVoice(!voice);
  }

  return <main className="service-turn-public">
    <header>
      <div><span>Grupo Tejeda</span><h1>Turnos de atención</h1></div>
      <div className="service-turn-public-controls">
        <p><i data-offline={Boolean(error)} />{error ? "Conexión interrumpida" : calls ? "En vivo" : "Conectando…"}</p>
        {speech && <button type="button" onClick={toggleVoice}>{voice ? <VolumeX size={18} /> : <Volume2 size={18} />}
          {voice ? "Silenciar voz" : "Activar voz"}</button>}
      </div>
    </header>
    <section className="service-turn-current" aria-live="polite" aria-atomic="true">
      {current ? <>
        <p><BellRing aria-hidden="true" /> Acérquese a la ventanilla</p>
        <strong>{current.code}</strong>
        <h2>{current.windowName}</h2>
        <span>{current.department}</span>
      </> : <>
        <Clock3 aria-hidden="true" />
        <h2>{error ? "Esperando conexión" : calls ? "Espere su turno" : "Cargando turnos"}</h2>
      </>}
    </section>
    {other.length > 0 && <section className="service-turn-other" aria-label="Otros turnos llamados">
      <h2>También en atención</h2>
      {other.map(call => <article key={call.code}><strong>{call.code}</strong><span>{call.windowName}<small>{call.department}</small></span></article>)}
    </section>}
  </main>;
}

const latinAmericanSpanish = /^es-(419|ar|bo|cl|co|cr|cu|do|ec|gt|hn|mx|ni|pa|pe|pr|py|sv|us|uy|ve)(?:-|$)/i;

function spanishVoicePriority(voice: SpeechSynthesisVoice) {
  const locale = /^es-do(?:-|$)/i.test(voice.lang) ? 4 : 0;
  const natural = /\b(natural|neural|enhanced|premium)\b/i.test(voice.name);
  return locale + (natural ? 2 : 0) + (voice.localService ? 1 : 0);
}

function speakTurn(speech: SpeechSynthesis, message: string, signal: AbortSignal) {
  const utterance = new SpeechSynthesisUtterance(message);
  const voices = speech.getVoices().filter(voice => latinAmericanSpanish.test(voice.lang));
  voices.sort((first, second) => spanishVoicePriority(second) - spanishVoicePriority(first));
  utterance.voice = voices[0] ?? null;
  utterance.lang = utterance.voice?.lang ?? "es-MX";
  utterance.rate = 0.95;
  return new Promise<void>(resolve => {
    const finish = () => { signal.removeEventListener("abort", finish); resolve(); };
    utterance.onend = finish;
    utterance.onerror = finish;
    signal.addEventListener("abort", finish, { once: true });
    speech.speak(utterance);
  });
}

function playTurnBell(audio: AudioContext, signal: AbortSignal) {
  const start = audio.currentTime;
  const duration = 0.4;
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.001, start);
  gain.gain.exponentialRampToValueAtTime(0.18, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.001, start + duration - 0.03);
  gain.connect(audio.destination);

  return new Promise<void>(resolve => {
    const finish = () => {
      signal.removeEventListener("abort", finish);
      gain.disconnect();
      resolve();
    };
    signal.addEventListener("abort", finish, { once: true });
    for (const frequency of [784, 1176]) {
      const tone = audio.createOscillator();
      tone.frequency.value = frequency;
      tone.connect(gain);
      if (frequency === 784) tone.onended = finish;
      tone.start(start);
      tone.stop(start + duration);
    }
  });
}

function createTurnAnnouncer(speech: SpeechSynthesis) {
  const controller = new AbortController();
  const { signal } = controller;
  let audio: AudioContext | undefined;
  let ready: Promise<unknown> = Promise.resolve();
  try {
    audio = new AudioContext();
    ready = Promise.race([audio.resume().catch(() => {}), new Promise(resolve => window.setTimeout(resolve, 600))]);
  } catch {
    // Keep voice announcements available if the browser cannot play the bell.
  }
  let queue = Promise.resolve();

  return {
    enqueue(message: string, bell = true) {
      queue = queue.then(async () => {
        if (bell) {
          await ready;
          if (!signal.aborted && audio?.state === "running") await playTurnBell(audio, signal).catch(() => {});
        }
        if (!signal.aborted) await speakTurn(speech, message, signal);
      }).catch(() => {});
    },
    stop() {
      controller.abort();
      speech.cancel();
      void audio?.close().catch(() => {});
    },
  };
}

const spokenLetters = ["a", "be", "ce", "de", "e", "efe", "ge", "hache", "i", "jota", "ka", "ele", "eme",
  "ene", "o", "pe", "cu", "erre", "ese", "te", "u", "uve", "doble u", "equis", "ye", "zeta"];
const spokenDigits = ["cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve"];

function turnMessage(call: PublicCall) {
  const spokenCode = call.code.toUpperCase().split("-").map(part => (
    Array.from(part, character => spokenLetters[character.charCodeAt(0) - 65] ?? spokenDigits[Number(character)] ?? character).join(" ")
  )).join(", ");
  const windowName = call.windowName.trim();
  const destination = /^\d+$/.test(windowName) ? `la ventanilla ${windowName}` : windowName.replace(/^ventanilla\b/i, "la ventanilla");
  return `Turno ${spokenCode}. Por favor, pase a ${destination}, en ${call.department}.`;
}

function TurnReceipt({ turn }: { turn: Turn }) {
  return <article className="service-turn-receipt" aria-label="Comprobante del turno">
    <span>Grupo Tejeda</span>
    <h3>Turno de atención</h3>
    <div className="service-turn-receipt-code">{turn.code}</div>
    <p>{turn.department}</p>
    <time dateTime={turn.issuedAt}>{fmtDateTime(turn.issuedAt)}</time>
    <p>Espere a que su turno aparezca en pantalla.</p>
  </article>;
}

const receiptPrintStyles = `
  @page { margin: 0; }
  :root { color-scheme: light; }
  body { margin: 0; color: #000; background: #fff; font: 10pt/1.3 Arial, sans-serif; }
  .service-turn-receipt { box-sizing: border-box; max-width: 72mm; margin: 0 auto;
    padding: 7mm 5mm 4mm; text-align: center; overflow-wrap: anywhere; break-inside: avoid; }
  .service-turn-receipt span { font-weight: bold; }
  .service-turn-receipt h3 { font-size: 10pt; margin: 2mm 0 0; }
  .service-turn-receipt-code { margin: 2mm 0; font-size: 21pt; font-weight: bold; line-height: 1.05; }
  .service-turn-receipt p { margin: 1mm 0; }
  .service-turn-receipt time { display: block; margin: 2mm 0; font-size: 9pt; }
  .service-turn-receipt p:last-child { padding-top: 2mm; border-top: 1px dashed #000; }
`;

export default function ServiceTurns({ onSessionExpired }: { onSessionExpired: () => void }) {
  const expired = useRef(onSessionExpired);
  expired.current = onSessionExpired;
  const expire = useCallback(() => expired.current(), []);
  const { data, error: loadError, refresh } = useTurnBoard<Board>(false, expire);
  const [departmentId, setDepartment] = useState(0);
  const [windowDepartment, setWindowDepartment] = useState(0);
  const [receipt, setReceipt] = useState<Turn>();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const issueRequests = useRef(new Map<number, string>());
  const receiptPreview = useRef<HTMLDivElement>(null);
  const printFrame = useRef<HTMLIFrameElement>(null);
  const departments = data?.departments ?? [];
  const selected = departments.find(item => item.id === departmentId) ?? departments[0];
  const windows = data?.windows ?? [];
  const waiting = (data?.turns ?? []).filter(turn => turn.status === "waiting");
  const active = new Map((data?.turns ?? []).filter(turn => turn.status === "called").map(turn => [turn.windowId, turn]));

  function printReceipt() {
    const preview = receiptPreview.current?.firstElementChild;
    const frame = printFrame.current?.contentWindow;
    try {
      if (!preview || !frame) throw new Error();
      setError("");
      const doc = frame.document;
      const style = doc.createElement("style");
      style.textContent = receiptPrintStyles;
      doc.title = `Turno ${receipt?.code ?? ""}`;
      doc.documentElement.lang = "es";
      doc.head.querySelector("style")?.remove();
      doc.head.append(style);
      const ticket = doc.importNode(preview, true);
      const printTime = ticket.querySelector("time");
      if (printTime) {
        const printedAt = new Date().toISOString();
        printTime.dateTime = printedAt;
        printTime.textContent = fmtDateTime(printedAt);
      }
      doc.body.replaceChildren(ticket);
      frame.focus();
      frame.print();
    } catch {
      setError("No se pudo abrir la impresión. El comprobante sigue disponible para reintentar.");
    }
  }

  function viewReceipt(turn: Turn) {
    setReceipt(turn);
    receiptPreview.current?.parentElement?.scrollIntoView({ block: "nearest" });
  }

  async function send<T>(path: string, body: object, success: (value: T) => void) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await apiFetch(`${apiPath}/${path}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      if (response.status === 401) expire();
      success(await readResult<T>(response));
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      void refresh(true);
      running.current = false;
      setBusy(false);
    }
  }

  function issue() {
    if (!selected || running.current) return;
    const id = issueRequests.current.get(selected.id) ?? crypto.randomUUID();
    issueRequests.current.set(selected.id, id);
    void send<Turn>("issue", { id, departmentId: selected.id }, turn => {
      issueRequests.current.delete(selected.id);
      setReceipt(turn);
      setNotice(`Turno ${turn.code} emitido.`);
    });
  }

  function update(turn: Turn, windowId: number, action: TurnAction) {
    void send<Turn>("actions", { turnId: turn.id, windowId, action }, result => {
      const states = { next: "llamado", repeat: "llamado nuevamente", completed: "finalizado", absent: "marcado como ausente" };
      setNotice(`Turno ${result.code} ${states[action]}.`);
    });
  }

  function addDepartment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    void send<Department>("departments", { name: fields.get("name"), prefix: fields.get("prefix") }, result => {
      form.reset();
      setWindowDepartment(result.id);
      setNotice(`Departamento ${result.name} disponible. Agrega una ventanilla para atender sus turnos.`);
    });
  }

  function addWindow(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    void send<WindowDesk>("windows", { departmentId: Number(fields.get("department")), name: fields.get("name") }, result => {
      form.reset();
      setNotice(`Se agregó «${result.name}».`);
    });
  }

  return <section className="service-turn-desk" aria-labelledby="service-turn-title">
    <header className="service-turn-desk-header">
      <div><h1 id="service-turn-title">Turnos de atención</h1><p>Panel de recepción</p></div>
      <a href={publicServiceTurnsPath} target="_blank" rel="noopener"><Monitor size={18} /> Pantalla pública <ExternalLink size={15} /></a>
    </header>
    {data && <dl className="service-turn-metrics">
      <div><dt>En espera</dt><dd>{waiting.length}</dd></div>
      <div><dt>En atención</dt><dd>{active.size}</dd></div>
      <div><dt>Ventanillas disponibles</dt><dd>{windows.length - active.size}</dd></div>
    </dl>}
    {(loadError || error) && <div className="service-turn-alert" role="alert">
      <span>{error || loadError}</span>{loadError && <button type="button" onClick={() => void refresh(true)}><RefreshCw size={15} /> Actualizar</button>}
    </div>}
    {notice && <p className="service-turn-notice" role="status">{notice}</p>}
    {!data && !loadError && <p role="status">Cargando la fila…</p>}
    {data && <>
      <div className="service-turn-desk-columns">
        <section className="service-turn-panel service-turn-issue">
          <h2><Ticket size={22} /> Emitir turno</h2>
          <label>Departamento
            <select value={selected?.id ?? ""} onChange={event => setDepartment(Number(event.target.value))}>
              {departments.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <button type="button" className="service-turn-primary" onClick={issue} disabled={busy || !selected || !windows.some(desk => desk.departmentId === selected.id)}>
            <Ticket size={17} /> {busy ? "Procesando…" : "Emitir turno"}
          </button>
          {selected && !windows.some(desk => desk.departmentId === selected.id) && <p>Agrega una ventanilla a este departamento para emitir turnos.</p>}
          <div className="service-turn-print-preview">
            <div className="service-turn-preview-header"><h3>Vista previa</h3>
              {receipt && <button type="button" onClick={printReceipt}><Printer size={16} /> Imprimir turno</button>}
            </div>
            <div ref={receiptPreview}>
              {receipt ? <TurnReceipt turn={receipt} /> : <p className="service-turn-empty">Emite un turno o selecciónalo en la fila para ver su comprobante.</p>}
            </div>
          </div>
        </section>
        <section className="service-turn-panel">
          <h2><Clock3 size={22} /> Turnos en espera <strong className="service-turn-count">{waiting.length}</strong></h2>
          {!waiting.length && <p className="service-turn-empty">La fila está vacía.</p>}
          <ol className="service-turn-waiting">
            {waiting.map(turn => <li key={turn.id}>
              <div><strong>{turn.code}</strong><span>{turn.department}</span></div>
              <button type="button" onClick={() => viewReceipt(turn)} aria-label={`Ver comprobante ${turn.code}`}><Printer size={15} /> Ver turno</button>
            </li>)}
          </ol>
        </section>
      </div>
      <section className="service-turn-panel service-turn-operations">
        <h2><BellRing size={21} /> Ventanillas de atención</h2>
        <div className="service-turn-windows">
          {windows.map(desk => {
            const current = active.get(desk.id);
            const next = waiting.find(turn => turn.departmentId === desk.departmentId);
            return <article key={desk.id} className="service-turn-window">
              <header><div><h3>{desk.name}</h3><p>{departments.find(item => item.id === desk.departmentId)?.name}</p></div>
                <span className="service-turn-window-status" data-active={Boolean(current)}>{current ? "En atención" : "Disponible"}</span>
              </header>
              <div className="service-turn-window-current">
                <span>{current ? "Turno actual" : next ? "Siguiente turno" : "Sin turnos en espera"}</span>
                {(current || next) && <strong>{(current ?? next)?.code}</strong>}
              </div>
              <div className="service-turn-actions">
                <button type="button" className="service-turn-primary" disabled={busy || Boolean(current) || !next}
                  onClick={() => next && update(next, desk.id, "next")}><BellRing size={16} /> Llamar</button>
                <button type="button" disabled={busy || !current} onClick={() => current && update(current, desk.id, "repeat")}><Volume2 size={16} /> Volver a llamar</button>
              </div>
              {current && <div className="service-turn-actions service-turn-secondary-actions">
                <button type="button" disabled={busy} onClick={() => update(current, desk.id, "completed")}><Check size={15} /> Finalizar</button>
                <button type="button" disabled={busy} onClick={() => update(current, desk.id, "absent")}><X size={15} /> Ausente</button>
                <button type="button" onClick={() => viewReceipt(current)}><Printer size={15} /> Ver turno</button>
              </div>}
            </article>;
          })}
        </div>
      </section>
      <details className="service-turn-panel service-turn-settings">
        <summary><Plus size={18} /> Agregar departamentos y ventanillas</summary>
        <div className="service-turn-desk-columns">
          <form onSubmit={addDepartment}>
            <h3>Nuevo departamento</h3>
            <label>Nombre<input name="name" minLength={2} maxLength={80} required /></label>
            <label>Prefijo del turno<input name="prefix" minLength={2} maxLength={6} pattern="[A-Za-z0-9]{2,6}" placeholder="Ej. ADM" required /></label>
            <button type="submit" disabled={busy}><Plus size={16} /> Agregar departamento</button>
          </form>
          <form onSubmit={addWindow}>
            <h3>Nueva ventanilla</h3>
            <label>Departamento<select name="department"
              value={departments.some(item => item.id === windowDepartment) ? windowDepartment : selected?.id ?? ""}
              onChange={event => setWindowDepartment(Number(event.target.value))} required>
              {departments.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
            </select></label>
            <label>Nombre o número<input name="name" maxLength={60} placeholder="Ej. Ventanilla 2" required /></label>
            <button type="submit" disabled={busy || !departments.length}><Plus size={16} /> Agregar ventanilla</button>
          </form>
        </div>
      </details>
    </>}
    <iframe ref={printFrame} className="service-turn-print-frame" title="Impresión de turnos" aria-hidden="true" tabIndex={-1} />
  </section>;
}
