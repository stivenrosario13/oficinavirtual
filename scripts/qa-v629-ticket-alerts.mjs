import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(process.env.WAREHOUSE_QA_PLAYWRIGHT ||
  "C:/Users/pc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/loader.cjs");
const { chromium } = require("playwright");
const [root, output] = process.argv.slice(2);
const release = JSON.parse(readFileSync(path.join(root, "version-web.json"), "utf8")).release;
const adminAlerts = !release.startsWith("V629-");
const warehouseNavigation = release.startsWith("V636-");
const workshopDirect = release.startsWith("V637-");
const visualOnly = release.startsWith("V635-") || warehouseNavigation || workshopDirect;
const restoredGeneral = release.startsWith("V634-") || visualOnly;
const profileMovements = release.startsWith("V633-") || restoredGeneral;
const unifiedDirectory = release.startsWith("V632-") || profileMovements;
const integratedAudit = release.startsWith("V631-") || unifiedDirectory;
const version = release.split("-")[0];
const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".json": "application/json", ".png": "image/png" };
const server = createServer((request, response) => {
  const route = new URL(request.url, "http://localhost").pathname;
  const file = path.join(root, route === "/" ? "index.html" : route);
  try {
    const body = readFileSync(file);
    response.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream" }).end(body);
  } catch { response.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const browser = await chromium.launch({ channel: "msedge", headless: true });
const baseUrl = `http://127.0.0.1:${server.address().port}/`;
const day = 86_400_000;
const past = days => new Date(Date.now() - days * day).toISOString().replace(/Z$/, "");
const base = {
  id: "1", ticketNumber: 101, codigo: "QA", terminal: "QA", grupo: "Mango", category: "ELECTRICAL_FAILURE",
  assignedDepartment: "TECHNOLOGY", ticketType: "SUPPORT", status: "OPEN", subject: "Ticket del grupo Mango",
  description: "Ticket ficticio", createdByName: "Eva Supervisora", createdByUsername: "eva", priority: "MEDIUM",
  createdAt: past(10.2), updatedAt: past(0.1), history: [], evidence: [],
};
const tickets = [
  { ...base, assignedTeam: "TECHNICIANS", isAssignedToCurrentUser: true, assignedTechnicianId: "qa" },
  { ...base, id: "2", ticketNumber: 102, createdAt: past(1.9) },
  { ...base, id: "3", ticketNumber: 103, createdAt: past(1.2), status: "PENDING" },
  { ...base, id: "4", ticketNumber: 104, createdAt: past(4), history: [{ action: "UNASSIGNED", createdAt: past(0.2) }] },
  { ...base, id: "5", ticketNumber: 105, status: "RESOLVED", ticketType: "INTERNAL", isAssignedToCurrentUser: true,
    assignedTechnicianId: "qa", assignedTeam: "TECHNICIANS", createdByName: "Mario Soporte", resolvedByName: "Ana Técnica", closedAt: past(0.1) },
  { ...base, id: "6", ticketNumber: 106, assignedDepartment: "GENERAL_SERVICES", status: "PENDING" },
];
const finding = {
  id: "finding-qa", profileId: "profile-qa", codigo: "QA", terminal: "QA", grupo: "Mango",
  supervisorName: "Rosa Auditora", supervisorUserId: "rosa", supervisorLogin: "rosa", department: "TECHNOLOGY",
  assignedTechnicianId: "qa", assignedTechnicianName: "Ana Técnica", status: "OPEN", submittedAt: past(1),
  title: "Cableado deteriorado", detail: "Registro de prueba", findingKey: "CABLE", priority: "MEDIUM", evidence: [],
};
const scenarios = process.argv.includes("--workshop-only") ? [
  { key: "workshop-direct", role: "Administrator", scope: "all", width: 1366 },
] : process.argv.includes("--warehouse-only") ? [
  { key: "warehouse-mobile", role: "GroupAdministrator", scope: "assigned-groups", width: 390, canViewForms: true },
  { key: "warehouse-desktop", role: "GroupAdministrator", scope: "assigned-groups", width: 1366, canViewForms: false },
] : [
  ...(adminAlerts ? [
    { key: "admin", role: "Administrator", scope: "all", width: 390, expected: "En toda la Oficina Virtual hay 5 tickets sin resolver." },
  ] : []),
  ...(integratedAudit ? [
    { key: "audit", role: "Administrator", scope: "all", assign: true, width: 1366, expected: "En toda la Oficina Virtual hay 5 tickets sin resolver." },
  ] : []),
  { key: "technician", role: "Technology", scope: "support-department", team: "TECHNICIANS", width: 390, expected: "Tienes 1 ticket del grupo Mango sin resolver desde hace 10 días." },
  { key: "department", role: "Technology", scope: "support-department", assign: true, width: 1366, expected: "Tienes 4 tickets sin resolver." },
  { key: "supervisor", role: "GroupAdministrator", scope: "assigned-groups", width: 390, expected: "Tienes 2 tickets sin resolver." },
  { key: "denied", role: "Technology", scope: "support-department", team: "TECHNICIANS", width: 390 },
];

try {
  for (const scenario of scenarios) {
    const page = await browser.newPage({ viewport: { width: scenario.width, height: 820 }, serviceWorkers: "block" });
    page.setDefaultTimeout(6500);
    const errors = [];
    const reads = [];
    let evaConnected = false;
    let workshopStatus = "SENT";
    const workshopActions = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript(() => {
      localStorage.setItem("push-prompt-dismissed", "1");
      window.qaSpoken = [];
      window.speechSynthesis.getVoices = () => [];
      window.speechSynthesis.speak = utterance => {
        window.qaSpoken.push({ text: utterance.text, lang: utterance.lang });
        utterance.onstart?.();
        utterance.onend?.();
      };
    });
    await page.route("**/api/**", route => {
      const name = new URL(route.request().url()).pathname;
      reads.push(name);
      if (name === "/api/admin/session") return route.fulfill({ json: {
        authenticated: true, id: "qa", email: "qa@example.test", displayName: "Usuario de prueba",
        role: scenario.role, scope: scenario.scope, supportDepartment: scenario.role === "Administrator" ? null : "TECHNOLOGY", supportTeam: scenario.team,
        permissions: {
          canView: true, canViewSupportDashboard: true, canViewTicketNotifications: !!scenario.expected,
          canCreateTickets: true, canAssignTickets: !!scenario.assign, canResolveTickets: true, canViewSupportFindings: true,
          canViewAllSupportDepartments: scenario.role === "Administrator",
          canManageAudits: scenario.role === "Administrator",
          canViewDocuments: scenario.canViewForms === true,
        },
      } });
      if (name === "/api/license/status") return route.fulfill({ json: { enabled: true, allowed: true, status: "ACTIVE", code: "ACTIVE", message: "QA" } });
      if (name === "/api/tickets") {
        const visible = scenario.key === "supervisor" ? tickets.map(ticket =>
          ticket.id === "3" ? { ...ticket, isCreatedByCurrentUser: true } : ticket) : tickets;
        return route.fulfill({ json: { tickets: visible } });
      }
      if (name === "/api/tickets/notifications" && scenario.key === "audit") {
        return route.fulfill({ json: { notifications: [{ ...tickets[4], eventType: "RESOLVED", notificationId: "qa-notification" }] } });
      }
      if (name.startsWith("/api/tickets/") && name.endsWith("/1")) return route.fulfill({ json: tickets[0] });
      if (name === "/api/tickets/findings") return route.fulfill({ json: { findings: [finding] } });
      if (name === "/api/tickets/technicians") return route.fulfill({ json: { technicians: [{
        id: "qa", name: "Ana Técnica", department: "TECHNOLOGY", isTechnician: true, supportTeam: "TECHNICIANS",
      }, { id: "eva", name: "Eva Supervisora", department: "SUPERVISION", role: "GroupAdministrator",
        isAgencySupervisor: true, isTechnician: false, groups: ["Mango", "Costa Norte", "Mango"] }] } });
      if (name === "/api/manager-team-members") return route.fulfill({ json: { members: [
        { id: "qa", email: "ana@example.test", displayName: "Ana Técnica", role: "TECHNOLOGY", department: "TECHNICIANS",
          supportTeam: "TECHNICIANS", sessionCount: 12, todaySessionCount: 2, lastLoginAt: past(0.1), lastActivityAt: past(0.03),
          hasOpenSession: true, isOnline: true, totalConnectedSeconds: 12800 },
        { id: "eva", email: "eva@example.test", displayName: "Eva Supervisora", role: "GROUP_ADMIN", department: "SUPERVISION",
          sessionCount: 4, lastLoginAt: past(10), lastActivityAt: past(9.8), lastSessionSeconds: 600, hasOpenSession: evaConnected },
        { id: "caja", email: "caja@example.test", displayName: "Caja QA", role: "DEPARTMENT", department: "CASHIER", sessionCount: 0 },
      ] } });
      if (name === "/api/admin/users") return route.fulfill({ json: { users: [
        { id: "archived", email: "archivada@example.test", displayName: "Cuenta Archivada", role: "GROUP_ADMIN", isActive: false, lastLoginAt: past(30) },
      ] } });
      if (name === "/api/department-audit") return route.fulfill({ json: [
        { id: "a1", at: past(0.3), actor: "Ana Técnica", login: "qa", action: "ASSIGNED", module: "SUPPORT", department: "TECHNOLOGY", reference: "#101", detail: "Asignación QA" },
        { id: "a2", at: past(0.2), actor: "Eva Supervisora", login: "eva@example.test", action: "PROFILE_CREATED", module: "FIELD_AUDIT", department: "SUPERVISION", reference: "Agencia QA", detail: "Auditoría QA" },
        ...(restoredGeneral ? [
          { id: "s1", at: past(0.1), actor: "Ana Técnica", login: "qa", action: "SESSION_LOGIN", module: "SESSION", department: "TECHNOLOGY", reference: "Oficina Virtual" },
          { id: "s2", at: past(0.1), actor: "Eva Supervisora", login: "eva@example.test", action: "API_PATCH", module: "PORTAL_OPERATION", department: "SUPERVISION", reference: "/api/grupos/{id}" },
        ] : []),
      ] });
      if (name === "/api/groups") return route.fulfill({ json: { groups: [] } });
      if (name === "/api/support/catalog") return route.fulfill({ json: { departments: [{
        code: "TECHNOLOGY", name: "Tecnología", isActive: true, categories: [{ code: "ELECTRICAL_FAILURE", name: "Avería eléctrica", isActive: true }],
      }, { code: "GENERAL_SERVICES", name: "Servicios Generales", isActive: true, categories: [{
        code: "ELECTRICAL_FAILURE", name: "Avería eléctrica", isActive: true,
      }] }] } });
      if (name === "/api/support/directory") return route.fulfill({ json: { departments: [] } });
      if (name === "/api/support/metrics") return route.fulfill({ json: { metrics: [] } });
      if (name === "/api/workshop/qa/actions") {
        const data = route.request().postDataJSON();
        assert.equal(data.expectedStatus, workshopStatus);
        workshopActions.push(data.action);
        workshopStatus = data.action === "RECEIVE" ? "RECEIVED" : "DELIVERED";
        return route.fulfill({ json: { ok: true } });
      }
      if (name === "/api/workshop/manage" || name === "/api/workshop") {
        const direct = workshopStatus === "DELIVERED";
        return route.fulfill({ json: [{
          id: "qa", agencyId: "qa-agency", agencyCode: "123", agencyName: "Agencia QA", documentNumber: "TAL-OPERATIVO",
          qrToken: "REAL-MNT|TAL-OPERATIVO", equipmentType: "Monitor QA", serialNumber: "OPERATIVO-1", quantity: 1,
          department: "TECHNOLOGY", senderName: "Taller QA", returnName: "Taller QA",
          sentAt: past(0.1), status: workshopStatus, failureCause: "Retiro de agencia",
          canOperate: true, canDeliverAsIs: workshopStatus === "RECEIVED", pendingWarehouse: direct, events: direct ? [
            { id: "r1", action: "RECEIVE", status: "RECEIVED", occurredAt: past(0.1), actorName: "Taller QA" },
            { id: "r2", action: "DELIVER_AS_IS", status: "DELIVERED", occurredAt: past(0.05), actorName: "Taller QA" },
          ] : [],
        }] });
      }
      if (name === "/api/warehouse/fulfillment/inventory") return route.fulfill({ json: [] });
      if (name === "/api/institutional-documents") return route.fulfill({ json: [] });
      if (name.includes("/agencies")) return route.fulfill({ json: { agencies: [], groups: [], regions: [] } });
      return route.fulfill({ json: {} });
    });
    const portal = baseUrl + "?_release=" + release;
    await page.goto(portal);
    await page.locator(".site-header-inner").waitFor().catch(async error => {
      throw new Error(JSON.stringify({ scenario: scenario.key, errors, visible: (await page.locator("body").innerText()).slice(0, 900) }), { cause: error });
    });
    if (scenario.key === "workshop-direct") {
      await page.locator("#portal-sidebar").getByRole("button", { name: "Taller", exact: true }).click();
      const workshop = page.locator(".workshop-workspace");
      await workshop.getByRole("button", { name: "Recibir", exact: true }).click();
      page.once("dialog", dialog => dialog.accept());
      await workshop.getByRole("button", { name: "Enviar operativo a Almacén", exact: true }).click();
      await workshop.getByText("Equipo operativo enviado. Pendiente de recepción en Almacén.", { exact: true }).waitFor();
      assert.deepEqual(workshopActions, ["RECEIVE", "DELIVER_AS_IS"]);
      await workshop.getByRole("button", { name: "Trazabilidad", exact: true }).click();
      await workshop.getByText("Equipo operativo enviado directo a Almacén", { exact: true }).waitFor();
      assert.deepEqual(errors, [], scenario.key);
      await page.close();
      continue;
    }
    if (scenario.key.startsWith("warehouse-")) {
      const sidebar = page.locator("#portal-sidebar");
      const openSections = () => page.getByRole("button", { name: "Secciones", exact: true }).click();
      if (scenario.width < 900) await openSections();
      await sidebar.getByRole("button", { name: "Solicitudes a Almacén", exact: true }).click();
      const requests = page.getByRole("region", { name: "Solicitudes de equipo" });
      await requests.getByRole("heading", { name: "Solicitudes de equipo", exact: true }).waitFor();
      assert.equal(await page.getByRole("region", { name: "Consulta de dueño de agencia" }).count(), 0);
      await requests.getByRole("button", { name: "Nueva solicitud", exact: true }).click();
      const composer = page.getByRole("dialog", { name: "Solicitud de equipos y materiales" });
      await composer.waitFor().catch(async error => {
        throw new Error(JSON.stringify({ reads, errors, body: (await page.locator("body").innerText()).slice(-2200) }), { cause: error });
      });
      await composer.getByRole("button", { name: "Cerrar", exact: true }).click();
      if (scenario.width < 900) await openSections();
      const reception = sidebar.getByRole("button", { name: "Solicitudes administrativas", exact: true });
      if (scenario.canViewForms) {
        await reception.click();
        await page.getByRole("region", { name: "Consulta de dueño de agencia" }).waitFor();
        assert.equal(await requests.count(), 0);
      } else {
        assert.equal(await reception.count(), 0);
      }
      assert.deepEqual(errors, [], scenario.key);
      await page.close();
      continue;
    }
    const alert = page.getByRole("complementary", { name: "Aviso de tickets pendientes" });
    if (scenario.expected) {
      await alert.getByText(scenario.expected, { exact: true }).waitFor();
      assert.equal(await alert.getByText("2 tickets llevan 24 horas o más sin asignar.").count(), scenario.key === "department" ? 1 : 0);
      if (scenario.key === "admin") {
        await alert.getByText("Tickets pendientes · Resumen general", { exact: true }).waitFor();
        await alert.getByText("3 tickets llevan 24 horas o más sin asignar.", { exact: true }).waitFor();
        const sections = page.locator(".mobile-main-nav, .portal-mobile-dock").getByRole("button", { name: "Secciones", exact: true });
        const visibleSections = sections.filter({ visible: true });
        assert.equal(await visibleSections.locator("svg rect").count(), 4);
        await visibleSections.click();
        const closeMenu = page.getByRole("button", { name: "Cerrar menú", exact: true });
        await closeMenu.waitFor();
        await closeMenu.click();
      }
      const bounds = await alert.boundingBox();
      assert(bounds.x >= 0 && bounds.x + bounds.width <= scenario.width);
      if (scenario.width < 900) assert(bounds.y + bounds.height < 750);
      if (output) await alert.screenshot({ path: path.join(output, `alerta-${scenario.key}.png`) });

      if (!visualOnly) {
        await page.locator("body").press("Shift");
        await page.waitForFunction(() => window.qaSpoken.length === 1);
        const [spoken] = await page.evaluate(() => window.qaSpoken);
        assert(spoken.text.includes(scenario.expected));
        assert.equal(spoken.lang, "es-DO");
        await alert.getByRole("button", { name: "Silenciar voz" }).click();
        await alert.getByRole("button", { name: "Activar voz" }).waitFor();
      } else {
        await page.locator("body").press("Shift");
        assert.deepEqual(await page.evaluate(() => window.qaSpoken), []);
        assert.equal(await alert.getByRole("button", { name: /voz/i }).count(), 0);
      }
      await page.reload();
      await alert.getByText(scenario.expected, { exact: true }).waitFor();
      await page.locator("body").press("Shift");
      assert.deepEqual(await page.evaluate(() => window.qaSpoken), []);
      if (scenario.key === "technician") {
        await alert.getByRole("button", { name: "Cerrar aviso" }).click();
        await alert.getByRole("button", { name: "Ver aviso de tickets" }).click();
        await alert.getByText(scenario.expected, { exact: true }).waitFor();
        if (!visualOnly) {
          await alert.getByRole("button", { name: "Activar voz" }).click();
          await page.waitForFunction(() => window.qaSpoken.length === 1);
        } else {
          assert.deepEqual(await page.evaluate(() => window.qaSpoken), []);
        }
        await alert.getByRole("button", { name: "Ver ticket #101" }).click();
        const facts = page.locator(".support-case-facts:visible");
        if (integratedAudit) await page.locator(".ticket-action-modal-heading").getByText("Ticket completo", { exact: true }).waitFor();
        for (const value of ["Ticket vía supervisores", "Tecnología", "Avería eléctrica", "Eva Supervisora", "Ana Técnica"]) {
          await facts.getByText(value, { exact: true }).waitFor();
        }
        await page.goto(portal + "&ticket=105&ticketId=5&ticketType=INTERNAL&ticketStatus=RESOLVED&department=TECHNOLOGY");
        for (const value of ["Ticket interno", "Mario Soporte", "Ana Técnica"]) {
          await facts.getByText(value, { exact: true }).waitFor();
        }
      }
      if (scenario.key === "department") {
        await page.goto(portal + "&findingId=finding-qa&department=TECHNOLOGY");
        const facts = page.locator(".support-case-facts:visible");
        await facts.waitFor({ timeout: 19_000 }).catch(async error => {
          throw new Error(JSON.stringify({ reads, errors, visible: (await page.locator("body").innerText()).slice(-2400) }), { cause: error });
        });
        for (const value of ["Hallazgo", "Cableado deteriorado", "Rosa Auditora", "Ana Técnica", "Tecnología"]) {
          await facts.getByText(value, { exact: true }).waitFor();
        }
      }
      if (scenario.key === "audit") {
        await alert.getByRole("button", { name: "Ver ticket #106" }).click();
        const complete = page.locator(".ticket-action-modal-heading");
        await complete.getByText("Ticket completo", { exact: true }).waitFor().catch(async error => {
          throw new Error(JSON.stringify({ reads, errors, visible: (await page.locator("body").innerText()).slice(-4300) }), { cause: error });
        });
        await page.getByRole("button", { name: "Asignar responsable", exact: true }).filter({ visible: true }).first().click();
        await page.waitForFunction(() => [...document.querySelectorAll("option")]
          .some(option => option.textContent === "Eva Supervisora · Supervisor · Grupos: Costa Norte, Mango"));
        await page.getByRole("button", { name: "Volver al ticket completo", exact: true }).click();
        await page.getByRole("button", { name: "Cerrar ticket", exact: true }).click();
        await page.getByRole("button", { name: /Centro de notificaciones/ }).first().click();
        await page.getByRole("button", { name: /Caso resuelto · Ticket #105/ }).click();
        await complete.getByText("Ticket completo", { exact: true }).waitFor();
        await page.locator(".support-case-facts:visible").getByText("Ticket interno", { exact: true }).waitFor();
        await page.getByRole("button", { name: "Cerrar ticket", exact: true }).click();
        await page.getByRole("button", { name: "Auditoría operativa", exact: true }).filter({ visible: true }).first().click();
        const report = page.getByRole("region", { name: "Reportes de acceso y actividad" });
        await report.getByRole("row", { name: /Ana Técnica/ }).waitFor();
        assert.match(await report.getByRole("row").nth(1).innerText(), /Ana Técnica/);
        if (unifiedDirectory) {
          assert.equal(await page.locator(".operational-user-activity").count(), 0);
          await report.getByRole("row", { name: /Cuenta Archivada.*Cuenta desactivada/ }).waitFor();
          await report.getByRole("row", { name: /Caja QA.*Sin acceso registrado/ }).waitFor();
          await report.getByRole("row", { name: /Ana Técnica/ }).locator(".status-online").waitFor();
          await report.getByRole("row", { name: /Ana Técnica/ }).getByRole("button", { name: "Ver ficha" }).click();
          const personalPdf = page.waitForEvent("download");
          await report.getByRole("button", { name: "Descargar PDF completo" }).click();
          assert.match((await personalPdf).suggestedFilename(), /^Expediente_operativo_.*\.pdf$/);
          await report.getByLabel("Estado de conexión", { exact: true }).selectOption("connected");
          assert.equal(await report.getByRole("row", { name: /Caja QA/ }).count(), 0);
          await report.getByLabel("Estado de conexión", { exact: true }).selectOption("");
        }
        await report.getByRole("row", { name: /Ana Técnica/ }).getByRole("button", { name: "Ver movimientos" }).click();
        if (profileMovements) {
          const profile = report.getByRole("region", { name: "Movimientos de Ana Técnica" });
          await profile.locator(".audit-ledger-row").first().waitFor();
          assert.equal(await page.locator(".audit-ledger").count(), restoredGeneral ? 2 : 1);
          assert.equal(await profile.locator(".audit-ledger").count(), 1);
          assert.equal(await profile.locator(".audit-ledger-row").count(), restoredGeneral ? 2 : 1);
          if (restoredGeneral) {
            const general = page.getByRole("region", { name: "Movimientos generales" });
            await general.getByText("Inicio de sesión", { exact: true }).waitFor();
            await general.getByText("Cambio aplicado", { exact: true }).waitFor();
            await profile.getByText("Inicio de sesión", { exact: true }).waitFor();
            assert.equal(await profile.getByText("Cambio aplicado", { exact: true }).count(), 0);
          }
          assert.equal(await profile.getByText("Asignación QA", { exact: true }).count(), 0);
          await profile.getByRole("button", { name: "Ver detalle", exact: true }).first().click();
          await profile.getByRole("button", { name: "Abrir ticket completo", exact: true }).waitFor();
        }
        await report.getByText("Asignación QA", { exact: true }).waitFor();
        assert.equal(await report.getByText("Auditoría QA", { exact: true }).count(), 0);
        for (const [tab, key] of [["Más conexiones", "mas_conexiones"], ["Sin acceso reciente", "sin_acceso_reciente"]]) {
          await report.getByRole("button", { name: tab, exact: true }).click();
          if (key.startsWith("sin_")) {
            assert.match(await report.getByRole("row").nth(1).innerText(), /Caja QA.*Sin acceso registrado/s);
            await report.getByRole("row", { name: /Eva Supervisora/ }).waitFor();
            assert.equal(await report.getByRole("row", { name: /Ana Técnica/ }).count(), 0);
          }
          for (const [format, extension] of [["Excel", "xlsx"], ["PDF", "pdf"]]) {
            const downloaded = page.waitForEvent("download");
            await report.getByRole("button", { name: "Exportar informe a " + format }).click();
            const file = await downloaded;
            assert.equal(file.suggestedFilename(), "Auditoria_" + key + "." + extension);
            const data = readFileSync(await file.path());
            assert(data.length > 900);
            if (format === "Excel") {
              const { Workbook } = (await import("exceljs")).default;
              const workbook = new Workbook();
              await workbook.xlsx.load(data);
              assert.equal(workbook.worksheets[0].getCell("B5").value, key === "mas_conexiones" ? "Ana Técnica" : "Caja QA");
            } else assert.equal(data.toString("utf8", 0, 4), "%PDF");
          }
        }
        const exportedMovements = page.waitForEvent("download");
        await report.getByRole("button", { name: "Exportar movimientos a Excel" }).click();
        const movementFile = await exportedMovements;
        const { Workbook } = (await import("exceljs")).default;
        const workbook = new Workbook();
        await workbook.xlsx.readFile(await movementFile.path());
        assert.equal(workbook.worksheets[0].getCell("B5").value, "Ana Técnica");
        assert.equal(workbook.worksheets[0].getCell("B6").value, "Eva Supervisora");
        if (unifiedDirectory) {
          await report.getByRole("button", { name: "Todos los usuarios", exact: true }).click();
          evaConnected = true;
          await page.evaluate(() => window.dispatchEvent(new Event("support-live-refresh")));
          await report.getByRole("row", { name: /Eva Supervisora/ }).locator(".status-idle").waitFor({ timeout: 24_000 });
          await report.getByText("2 conectados ahora", { exact: true }).waitFor();
        }
      }
    } else {
      await page.waitForFunction(version => performance.getEntriesByType("resource")
        .some(entry => entry.name.endsWith(`/TicketWorkAlerts-${version}.js`)), version);
      assert.equal(await alert.count(), 0);
    }
    assert.deepEqual(errors, [], scenario.key);
    await page.close();
  }
  console.log(process.argv.includes("--workshop-only") ? "Recepción y envío directo de Taller verificados." :
    process.argv.includes("--warehouse-only") ? "Solicitudes y Recepción verificadas en escritorio y móvil." : "Verificadas alertas, permisos y detalles de los tres tipos de caso.");
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
