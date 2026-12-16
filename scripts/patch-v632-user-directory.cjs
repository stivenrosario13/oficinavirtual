const fs = require("node:fs");
const source = fs.readFileSync(0, "utf8");
const report = 'r&&e.jsx(__OperationalAccessReports,{members:w,scope:E==="ALL"?r:E,now:he,from:H,to:k,fetcher:G,onSessionExpired:D},E==="ALL"?r:E)';
const cards = ',!!w.length&&e.jsxs("section",{className:"operational-user-activity"';
const ledger = ',e.jsxs("div",{className:"audit-ledger",children:';
const start = source.indexOf(cards);
const end = source.indexOf(ledger, start);
if (source.split(report).length !== 2 || source.split(cards).length !== 2 ||
    start < 0 || end < start || !source.slice(start, end).includes('void ut(s)')) {
  throw new Error("Unexpected user activity layout.");
}
process.stdout.write((source.slice(0, start) + source.slice(end)).replace(report,
  report.replace('onSessionExpired:D}', 'onSessionExpired:D,userPdfBusy:rs,onDownloadUser:s=>{const a=w.find(i=>i.id===s);if(a)void ut(a)}}')));
