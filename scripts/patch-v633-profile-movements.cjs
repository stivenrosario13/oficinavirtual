const fs = require("node:fs");
let source = fs.readFileSync(0, "utf8");
function replace(before, after) {
  if (source.split(before).length !== 2) throw new Error("Unexpected audit layout: " + before);
  source = source.replace(before, after);
}
replace('if(a)void ut(a)}},E==="ALL"?r:E),e.jsxs("div",{className:"audit-ledger"',
  'if(a)void ut(a)},visibleTicketNumbers:C.map(s=>s.ticketNumber),onOpenReference:s=>{const a=C.find(i=>i.ticketNumber===s);if(a)t(a)}},E==="ALL"?r:E),!r&&e.jsxs("div",{className:"audit-ledger"');
process.stdout.write(source);
