type OperationalError = {
  action: string;
  detail: string;
  reference?: string;
};

const recentlyReported = new Map<string, number>();
const COOLDOWN_MS = 30_000;
let enabled = false;
let sessionGeneration = 0;

export function setOperationalErrorReporting(allowed: boolean): void {
  sessionGeneration++;
  enabled = allowed;
  recentlyReported.clear();
}

/** Reports a failed operation without delaying or changing the user's flow. */
export function reportOperationalError(error: OperationalError): void {
  if (!enabled || typeof window === "undefined" || !navigator.onLine) return;
  const route = error.reference?.match(/^(GET|HEAD|POST|PUT|PATCH|DELETE) \/api\/([a-z][a-z-]{0,60})(?:\/|$)/i);
  const reference = route ? `${route[1]} /api/${route[2]}` : "Interfaz de Oficina Virtual";
  if (route && ["operational-errors", "manager-team-members", "department-audit", "health", "version", "license", "admin"].includes(route[2]) &&
      (route[2] !== "admin" || /^\w+ \/api\/admin\/(session|presence|login|logout)(?:\/|$)/i.test(error.reference ?? ""))) return;
  const detail = error.action === "INTERFACE_ERROR" ? "La página no pudo completar una función de la interfaz."
    : error.action === "ASYNC_ERROR" ? "Una operación asíncrona de la página terminó con un error."
    : error.detail;
  const fingerprint = `${error.action}|${reference}|${detail}`.slice(0, 700);
  const previous = recentlyReported.get(fingerprint) || 0;
  if (Date.now() - previous < COOLDOWN_MS) return;
  recentlyReported.set(fingerprint, Date.now());
  if (recentlyReported.size > 100) recentlyReported.clear();

  const generation = sessionGeneration;
  void globalThis.fetch("/api/operational-errors", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: error.action.slice(0, 80),
      detail: detail.slice(0, 1600),
      reference,
    }),
  }).then(response => {
    if (generation === sessionGeneration && (response.status === 401 || response.status === 403)) enabled = false;
  }).catch(() => undefined);
}
