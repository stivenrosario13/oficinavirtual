const fs = require('node:fs');
const ts = require('typescript');

const [moduleName] = process.argv.slice(2);
let bundle = fs.readFileSync(0, 'utf8');
function replaceOnce(before, after) {
 if (bundle.split(before).length !== 2) throw new Error(`Unexpected ${moduleName} bundle near ${before.slice(0, 110)}`);
 bundle = bundle.replace(before, () => after);
}

if (moduleName === 'index-V599-UNICO-V650.js') {
 const {outputText} = ts.transpileModule(fs.readFileSync('src/components/vite/PortalHome.tsx', 'utf8'), {
  compilerOptions: {target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX},
 });
 const home = outputText.replace(/^import .*;\r?\n/gm, '')
  .replace('export default function PortalHome', 'function PortalHome');
 if (/^\s*(import|export)\s/m.test(home)) throw new Error('Unexpected module syntax in Inicio');
 replaceOnce('function dy(', `const PortalProfessionalHome=(()=>{
 const {_jsx,_jsxs,_Fragment}={_jsx:u.jsx,_jsxs:u.jsxs,_Fragment:Symbol.for('react.fragment')};
 const {useState,useMemo,useEffect}=D;
 const apiFetch=mt;
 ${home}
 return PortalHome;
 })();
 function dy(`);
 const defaultRoute = bundle.match(/_m=o=>Zm\(o\.email,o\.displayName\)\?"incidentReports":.+?(?=,cy=)/)?.[0];
 if (!defaultRoute) throw new Error('Default route not found');
 replaceOnce(defaultRoute, '_m=o=>Zm(o.email,o.displayName)?"incidentReports":"home"');
 replaceOnce('Ec={locations:', 'Ec={home:"Inicio",locations:');
 const shell = '};return u.jsxs("div",{className:`app-shell office-shell sidebar-layout';
 replaceOnce(shell, `};
 const professionalHomeModules=[
  Cl&&["support","Soporte","Tickets, hallazgos y seguimiento.",Fe,()=>ht&&!Pe?k("managerSupport"):J?li():k("tickets")],
  canViewForms&&(Ii||Pe)&&["forms","Formularios administrativos","Solicitudes, registros y autorizaciones.",Yn,()=>Pe?(Y("forms"),k("reception")):k("incidentReports")],
  canLookupContracts&&["contracts","Consulta de contratos","Busca la etapa de una solicitud.",kn,()=>k("contractLookup")],
  (ae||Pe)&&["warehouse-requests","Solicitudes a Almacén","Solicita equipos y consulta su estado.",Jl,()=>ae?k("warehouseRequests"):(Y("warehouse"),k("reception"))],
  kt&&["warehouse","Almacén central","Inventario y movimientos.",Jl,()=>k("warehouse")],
  vt&&["warehouse-control","Control diario de Almacén","Recepción, solicitudes y despacho.",qn,()=>k("warehouseQueue")],
  tl&&["workshop","Taller","Órdenes de trabajo y mantenimiento.",Jl,()=>k("workshop")],
  (J||r.supportDepartment==="TECHNOLOGY")&&Cl&&r.permissions.canManageAgencies&&["agency-directory","Actualizar agencias","Edita y exporta el directorio.",kn,()=>{Da("TECHNOLOGY");Ja(null);Dt({key:Date.now(),department:"TECHNOLOGY",section:"agencies"});Ee("tickets");be(!1)}],
  (J||r.permissions.canViewDashboard)&&["reports","Reportes","Indicadores operativos y ejecutivos.",rc,()=>k(J?"executiveReports":"dashboard")],
  J&&r.permissions.canManageUsers&&["users","Usuarios y permisos","Gestiona cuentas y accesos.",ya,()=>k("users")],
  (r.permissions.canAudit||r.permissions.canViewFieldAudits)&&["audit","Auditoría de campo","Revisiones y evidencias.",Mo,()=>k("audit")],
  (J||ht)&&["operational-audit","Auditoría operativa","Consulta la actividad y los movimientos.",Zi,()=>k(ht?"managerAudit":"systemAudit")],
  (Pe||ht)&&["files","Archivos y comunicaciones","Consulta documentos institucionales.",Vn,()=>Pe?(Y("files"),k("reception")):k("managerFiles")],
  el&&["live-queue","Cola en vivo","Consulta los casos activos.",qn,()=>k(Pe&&ht?"managerQueue":"queue")],
  ["locations","Ubicaciones de agencias","Consulta el mapa y las coordenadas.",kn,()=>k("locations")],
  J&&["storage","Almacenamiento","Consulta el espacio y los archivos.",Vn,()=>k("storage")]
 ].filter(Boolean).map(([id,title,description,icon,onSelect])=>({id,title,description,icon,onSelect}));
 return u.jsxs("div",{className:` + '`app-shell office-shell sidebar-layout');
 const principal = 'u.jsx("span",{className:"sidebar-section-label",children:"Principal"}),';
 replaceOnce(principal, principal + `u.jsxs("button",{type:"button",title:"Inicio",className:b==="home"?"active":"","aria-current":b==="home"?"page":void 0,onClick:()=>k("home"),children:[
 u.jsx("svg",{viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:2,strokeLinecap:"round",strokeLinejoin:"round","aria-hidden":true,children:u.jsx("path",{d:"m3 10 9-7 9 7v10H3z M9 20v-6h6v6"})}),u.jsx("span",{children:"Inicio"})]}),`);
 replaceOnce('u.jsxs("span",{className:"mobile-header-brand",children:', 'u.jsxs("button",{type:"button",className:"mobile-header-brand portal-home-brand-button","aria-label":"Ir al inicio",onClick:()=>k("home"),children:');
 const contractBranch = '):b==="contractLookup"&&canLookupContracts?';
 replaceOnce(contractBranch, '):b==="home"?u.jsx(PortalProfessionalHome,{displayName:r.displayName,modules:professionalHomeModules,allDepartments:J,unreadTickets:re,unreadMessages:Ft}):b==="contractLookup"&&canLookupContracts?');
} else if (moduleName.startsWith('TicketCenter-')) {
 replaceOnce('[an,nn]=l.useState({})','[an,nn]=l.useState(null)');
 replaceOnce('t.role!=="Department"&&ki("/api/support/metrics",void 0,7e3).then(o=>{nn(Object.fromEntries((Array.isArray(o.metrics)?o.metrics:[]).map(h=>[h.department,h])))})',
  'ki("/api/support/metrics",void 0,7e3).then(o=>{if(Array.isArray(o.metrics))nn(Object.fromEntries(o.metrics.map(h=>[h.department,h])))})');
 replaceOnce('r=$o?an[s.code]:$p[s.code],i=r||{tickets:0,findings:0,solutions:0},o=i.tickets,h=(r==null?void 0:r.supervisorPending)??0,p=(r==null?void 0:r.supervisorResolved)??0,g=i.findings',
  'r=$o?an?.[s.code]:$p[s.code],unknownDepartmentCount=$o&&an===null?"—":0,i=r||{tickets:unknownDepartmentCount,findings:unknownDepartmentCount,solutions:unknownDepartmentCount},o=i.tickets,h=r?.supervisorPending??unknownDepartmentCount,p=r?.supervisorResolved??unknownDepartmentCount,g=i.findings');
 replaceOnce('(r==null?void 0:r.supervisorTotal)??0','r?.supervisorTotal??unknownDepartmentCount');
} else {
 throw new Error(`Unexpected module ${moduleName}`);
}
process.stdout.write(bundle);
