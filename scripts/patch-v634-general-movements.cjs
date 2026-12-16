const fs = require("node:fs");
let source = fs.readFileSync(0, "utf8");
function replace(before, after) {
  if (source.split(before).length !== 2) throw new Error("Unexpected audit layout: " + before);
  source = source.replace(before, after);
}
replace(',!r&&e.jsxs("div",{className:"audit-ledger"',
  ',e.jsxs("section",{className:"operational-access-reports operational-general-ledger","aria-label":"Movimientos generales",children:[e.jsx("header",{children:e.jsx("h2",{children:"Movimientos generales"})}),e.jsxs("div",{className:"audit-ledger"');
replace('children:"Siguiente"})]})]})]}):e.jsx(e.Fragment',
  'children:"Siguiente"})]})]})]})]}):e.jsx(e.Fragment');
replace('CREATED:"Ticket creado"',
  'SESSION_LOGIN:"Inicio de sesión",SESSION_LOGOUT:"Cierre de sesión",API_POST:"Solicitud registrada",API_PUT:"Registro actualizado",API_PATCH:"Cambio aplicado",API_DELETE:"Registro eliminado",CREATED:"Ticket creado"');
process.stdout.write(source);
