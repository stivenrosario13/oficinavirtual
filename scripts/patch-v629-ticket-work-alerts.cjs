const fs = require("node:fs");
const source = fs.readFileSync(0, "utf8");
const marker = 'u.jsxs("main",{className:`workspace${Fl?" incident-report-workspace":""}`,children:[';
const entry = "function dy(";
if (source.split(marker).length !== 2 || source.split(entry).length !== 2 ||
    !source.includes("onOpenTicket:jt") || !source.includes(" as D,")) {
  throw new Error("Unexpected deployed app entry.");
}

process.stdout.write(source
  .replace(entry, 'const __TicketWorkAlerts=D.lazy(()=>import("./TicketWorkAlerts-V629.js"));' + entry)
  .replace(marker, marker + 'u.jsx(D.Suspense,{fallback:null,children:u.jsx(__TicketWorkAlerts,{session:r,fetcher:mt,onOpen:jt,paused:Fl})}),'));
