const fs = require('node:fs');
const ts = require('typescript');

const bundle = fs.readFileSync(0, 'utf8');
const marker = 'u.jsxs("nav",{className:"sidebar-nav",children:[';
const start = bundle.indexOf(marker);
if (start < 0 || bundle.split(marker).length !== 2) throw new Error('The sidebar menu was not found.');
const source = ts.createSourceFile('index.js', bundle, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
let children;
function findMenu(node) {
 if (ts.isCallExpression(node) && node.getStart(source) === start) {
  children = node.arguments[1].properties.find(prop => prop.name.getText(source) === 'children').initializer;
 } else if (node.pos <= start && start < node.end) {
  ts.forEachChild(node, findMenu);
 }
}
findMenu(source);
const items = children?.elements.map(element => element.getText(source));
const expected = [
 'mobile-settings-links','Ubicaciones de agencias','Gerencia','Almacenamiento','Usuarios y permisos',
 'Reportes ejecutivos','Principal','Inicio','Auditoría de campo','Mi panel','Organización',
 'Almacén central','Departamentos','Taller','Soporte de Almacén','Soporte','Mis tickets',
 'canSupport','Consulta de contratos','Formularios administrativos','Informes de incidentes',
 'Solicitudes a Almacén','Actualizar agencias','Auditoría operativa','Cola en vivo',
];
if (items?.length !== expected.length || !expected.every((label,index) => items[index].includes(label))) {
 throw new Error('The deployed menu does not match the expected routes.');
}

const label = name => `u.jsx("span",{className:"sidebar-section-label",children:${JSON.stringify(name)}})`;
for (const index of [1, 3, 4, 5]) {
 items[index] = items[index].replace('u.jsxs("button",{', `u.jsxs("button",{title:${JSON.stringify(expected[index])},`);
}
const order = [
 items[0], label('General'), items[7], items[9], items[5], items[2],
 '(vt||tl||Cl||r.role==="Department"||el)&&'+label('Operaciones'),
 ...[12,11,13,14,15,16,21,24,22].map(index=>items[index]),
 '(Pe||canLookupContracts||canViewForms&&(J||nn&&!ae))&&'+label('Documentos'),
 ...[17,19,18,20].map(index=>items[index]),
 '(!Pt&&(r.permissions.canAudit||r.permissions.canViewFieldAudits)||!Pe&&(J&&r.permissions.canManageAudits||r.permissions.canManageDepartment))&&'+label('Auditoría'),
 items[8], items[23], label('Configuración'), items[1], items[4], items[3],
];
process.stdout.write(bundle.slice(0, children.getStart(source)) + '[' + order.join(',') + ']' + bundle.slice(children.end));
