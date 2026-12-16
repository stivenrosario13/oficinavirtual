import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import AppErrorBoundary from "./components/vite/AppErrorBoundary";
import { reportOperationalError } from "./lib/operational-error-report";
import "./vite.css";
import "./modern-2026.css";
import "./enterprise-2026.css";
import "./notification-links.css";
import "./license.css";
import "./theme-system.css";
import "./institutional-responsive-v165.css";
import "./chat-findings-polish-v166.css";
import "./mobile-complete-v167.css";
import "./transition-chat-v168.css";
import "./responsive-modern-v183.css";
import "./professional-ui-v185.css";
import "./chat-ticket-layout-v186.css";
import "./institutional-cards-mobile-v187.css";
import "./mobile-perfect-v188.css";
import "./ticket-area-agency-directory-v190.css";
import "./transition-evidence-filter-v193.css";
import "./ticket-mobile-list-v194.css";
import "./institutional-ultra-v195.css";
import "./transition-current-section-v203.css";
import "./transition-history-responsive-v205.css";
import "./ticket-action-focus-v206.css";
import "./mobile-system-audit-v207.css";
import "./mobile-ticket-header-polish-v209.css";
import "./helpdesk-mobile-professional-v210.css";
import "./ticket-filters-mobile-full-v211.css";
import "./resolved-ticket-mobile-agency-v212.css";
import "./report-dashboard-professional-v213.css";
import "./transition-mobile-professional-v214.css";
import "./transition-departments-evidence-v215.css";
import "./ticket-status-full-width-v216.css";
import "./ticket-layout-header-v217.css";
import "./mobile-camera-admin-header-v218.css";
import "./mobile-single-scroll-v220.css";
import "./admin-tabs-no-scroll-v221.css";
import "./transition-evidence-viewer-v222.css";
import "./transition-history-accordion-v223.css";
import "./finding-ticket-actions-v226.css";
import "./performance-v227.css";
import "./desktop-notifications-reports-v228.css";
import "./supervisor-pending-v229.css";
import "./ticket-duplicates-v233.css";
import "./supervisor-ticket-dashboard-v236.css";
import "./supervisor-ticket-inbox-v237.css";
import "./supervisor-ticket-separation-v238.css";
import "./maintenance-scanner-v246.css";
import "./maintenance-operations-v247.css";
import "./supervisor-agency-gps-v253.css";
import "./professional-sidebar-v254.css";
import "./design-system-v256.css";
import "./dashboard-modern-v258.css";
import "./unified-workspace-v260.css";
import "./workflow-professional-v261.css";
import "./mobile-desktop-color-parity-v264.css";
import "./maintenance-procurement-v267.css";
import "./maintenance-documents-v268.css";
import "./supervisor-ticket-evidence-v269.css";
import "./pwa-push-v295.css";
import "./release-v300-responsive.css";
import "./typography-scale-v315.css";
import "./mobile-section-navigation-v423.css";
import "./form-theme-v501.css";
import "./portal-card-navigation-v525.css";
import "./v520-integral-restoration-v528.css";
import "./portal-mobile-usability.css";
import "./portal-mobile-bottom-navigation.css";
import "./portal-mobile-page-titles.css";
import "./portal-request-board-layout.css";
import "./portal-incident-ticket-layout.css";
import "./portal-sidebar-refresh.css";
import "./portal-control-headers.css";

// Completa el registro para módulos heredados que todavía manejan sus propias
// solicitudes y para errores asíncronos que no llegan a un ErrorBoundary.
function isPortalRuntimeError(reason: unknown, filename?: string): boolean {
  if (reason instanceof Error && (reason.name === "AbortError" || "code" in reason && reason.code === "REQUEST_TIMEOUT")) return false;
  const locationPattern = /(?:https?|chrome-extension|moz-extension|safari-web-extension|blob):[^\s)]+/i;
  const resource = filename || (reason instanceof Error ? reason.stack?.match(locationPattern)?.[0] : undefined);
  if (!resource) return false;
  try {
    const url = new URL(resource, window.location.href);
    return url.origin === window.location.origin && /^\/(?:[^/]+\/)?assets\/[^/]+\.m?js(?::\d+){0,2}$/.test(url.pathname);
  } catch { return false; }
}

window.addEventListener("error", (event) => {
  if (!isPortalRuntimeError(event.error, event.filename)) return;
  reportOperationalError({
    action: "INTERFACE_ERROR",
    reference: event.filename ? event.filename.split("/").pop() : "Interfaz",
    detail: event.error instanceof Error ? event.error.message : event.message || "Error no controlado en la interfaz.",
  });
});
window.addEventListener("unhandledrejection", (event) => {
  const reason = event.reason;
  if (!isPortalRuntimeError(reason)) return;
  reportOperationalError({
    action: "ASYNC_ERROR",
    reference: "Operación asíncrona",
    detail: reason instanceof Error ? reason.message : String(reason || "Promesa rechazada sin detalle."),
  });
});

const PublicServiceTurns = lazy(() => import("./components/vite/ServiceTurns").then(module => ({ default: module.PublicServiceTurns })));
const isPublicTurnScreen = /^\/turnos\/pantalla\/?$/.test(window.location.pathname);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AppErrorBoundary>
      {isPublicTurnScreen ? <Suspense fallback={<p role="status">Cargando pantalla de turnos…</p>}><PublicServiceTurns /></Suspense> : <App />}
    </AppErrorBoundary>
  </StrictMode>,
);
