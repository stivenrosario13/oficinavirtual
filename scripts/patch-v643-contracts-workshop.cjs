const fs = require('node:fs');
const ts = require('typescript');
let source = fs.readFileSync(0, 'utf8');

function replace(before, after) {
  if (source.split(before).length !== 2) throw new Error('Unexpected release marker: ' + before);
  source = source.replace(before, () => after);
}

if (process.argv[2].startsWith('AdministrativeRequests-')) {
  replace('e.jsx("header",{className:"ar-board-header",children:e.jsx("h2",{children:"Consulta de solicitudes de contratos"})})',
    'e.jsx("div",{className:"ar-board ar-contract-heading",children:e.jsxs("header",{className:"ar-hero",children:[e.jsx("h2",{children:"Consulta de solicitudes de contratos"}),e.jsx("p",{children:"Consulta en qué etapa está una solicitud de contrato."})]})})');
} else {
  replace('function ye({department:r,onBack:d,onChanged:x,onDocument:p,managed:t',
    'function wasReviewed(item){return ["DELIVERED","DISCHARGED","INVENTORY"].includes(item.status)||item.events.some(event=>event.action==="WORK")}function ye({department:r,onBack:d,onChanged:x,onDocument:p,managed:t');
  replace('ae=J.filter(a=>a.status===m&&', 'ae=J.filter(a=>(m==="REVIEWED"?wasReviewed(a):a.status===m)&&');
  replace('a.returnName,a.replacementSerial].map', 'a.returnName,a.replacementSerial,a.agencyCode,a.agencyName].map');
  replace('b(Q),A(s==="DELIVER_AS_IS"', 'b(t&&s==="DELIVER_AS_IS"?"REVIEWED":Q),A(s==="DELIVER_AS_IS"');
  replace('envía los reparados a Almacén.', 'envía los equipos operativos o reparados a Almacén.');
  replace('children:te.filter(a=>a!=="REPLACEMENT"||J.some(s=>s.status==="REPLACEMENT")).map',
    'children:[...(t?["REVIEWED"]:[]),...te.filter(a=>a!=="REPLACEMENT"||J.some(s=>s.status==="REPLACEMENT"))].map');
  replace('children:[Y[a],e.jsx("b",{children:J.filter(s=>s.status===a).length})]',
    'children:[a==="REVIEWED"?"Equipos revisados":Y[a],e.jsx("b",{children:J.filter(s=>a==="REVIEWED"?wasReviewed(s):s.status===a).length})]');
  replace('children:Y[m]}),e.jsxs("label"', 'children:m==="REVIEWED"?"Equipos revisados":Y[m]}),e.jsxs("label"');
  replace('Equipo, serial, formulario o remitente', 'Equipo, serial, agencia, formulario o remitente');
  replace('e.jsx("th",{children:"Origen / destino final"}),e.jsx("th"',
    'e.jsx("th",{children:"Origen / destino final"}),m==="REVIEWED"&&e.jsx("th",{children:"Estado actual"}),e.jsx("th"');
  replace('e.jsx("td",{children:e.jsxs("div",{className:"wt-row-actions"',
    'm==="REVIEWED"&&e.jsx("td",{children:e.jsx("strong",{children:a.pendingWarehouse?"Pendiente de recibir en Almacén":a.events.some(event=>event.action==="WAREHOUSE_RECEIVE")?"Recibido en Almacén":Y[a.status]})}),e.jsx("td",{children:e.jsxs("div",{className:"wt-row-actions"');
  replace('Enviar operativo a Almacén', 'Marcar en condiciones y enviar a Almacén');
  replace('"No hay equipos con esa búsqueda":"No hay equipos en esta etapa"', '"No hay equipos con esa búsqueda":m==="REVIEWED"?"Aún no hay equipos revisados":"No hay equipos en esta etapa"');
  replace('children:"Los equipos aparecerán aquí al completar el paso anterior."',
    'children:m==="REVIEWED"?"Aquí se muestran los equipos con una revisión registrada y su destino.":"Los equipos aparecerán aquí al completar el paso anterior."');
}

const diagnostics = ts.createSourceFile('release.js', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS).parseDiagnostics;
if (diagnostics.length) throw new Error(diagnostics.map(item => item.messageText).join('\n'));
process.stdout.write(source);
