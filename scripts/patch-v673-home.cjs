const fs = require('node:fs');
const ts = require('typescript');

let bundle = fs.readFileSync(process.argv[2], 'utf8');
function replaceOnce(before, after) {
  if (bundle.split(before).length !== 2) throw new Error(`Unexpected V672 module near ${before.slice(0, 95)}`);
  bundle = bundle.replace(before, () => after);
}

const start = bundle.indexOf('const PortalProfessionalHome=(()=>{');
const end = bundle.indexOf('function dy(', start);
if (start < 0 || end < 0 || !/return PortalHome;\s*\}\)\(\);\s*$/.test(bundle.slice(start, end))) {
  throw new Error('The current home view was not found.');
}

const { outputText } = ts.transpileModule(fs.readFileSync('src/components/vite/PortalHome.tsx', 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
});
const component = outputText.replace(/^import .*;\r?\n/gm, '')
  .replace('export default function PortalHome', 'function PortalHome')
  .replace('export function PortalControlPanel', 'function PortalControlPanel');
if (/^\s*(import|export)\s/m.test(component)) throw new Error('Unexpected home module syntax.');
bundle = bundle.slice(0, start) + `const [PortalProfessionalHome,PortalProfessionalPanel]=(()=>{
  const {_jsx,_jsxs,_Fragment}={_jsx:u.jsx,_jsxs:u.jsxs,_Fragment:Symbol.for('react.fragment')};
  const {useState,useMemo,useEffect}=D;
  const apiFetch=mt;
  const ChevronDown=props=>_jsx("svg",{...props,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:2,children:_jsx("path",{d:"m6 9 6 6 6-6"})});
  ${component}
  return [PortalHome,PortalControlPanel];
})();\n` + bundle.slice(end);

replaceOnce('Ec={home:"Inicio",', 'Ec={home:"Inicio",controlPanel:"Panel de control",');
const shell = '].filter(Boolean).map(([id,title,description,icon,onSelect])=>({id,title,description,icon,onSelect}));';
replaceOnce(shell, shell + `
const canOpenControlPanel=professionalHomeModules.some(({id})=>["support","locations","agency-directory"].includes(id)||canViewForms&&["warehouse","warehouse-control","warehouse-requests"].includes(id));
const quickAccessModules=canOpenControlPanel?[{id:"control-panel",title:"Panel de control",description:"Consulta las estadísticas de la operación.",icon:rc,onSelect:()=>k("controlPanel")},...professionalHomeModules]:professionalHomeModules;
`);
const general = 'u.jsx("span",{className:"sidebar-section-label",children:"General"}),';
replaceOnce(general, general + 'canOpenControlPanel&&u.jsxs("button",{type:"button",className:b==="controlPanel"?"active":"","aria-current":b==="controlPanel"?"page":void 0,onClick:()=>k("controlPanel"),children:[u.jsx(rc,{}),u.jsx("span",{children:"Panel de control"})]}),');
replaceOnce(
  'b==="home"?u.jsx(PortalProfessionalHome,{displayName:r.displayName,modules:professionalHomeModules,allDepartments:J,canViewFindings:J||r.permissions.canViewSupportFindings===true,canViewDocuments:canViewForms,unreadTickets:re,unreadMessages:Ft}):',
  'b==="home"?u.jsx(PortalProfessionalHome,{modules:quickAccessModules}):b==="controlPanel"&&canOpenControlPanel?u.jsx(PortalProfessionalPanel,{modules:professionalHomeModules,allDepartments:J,canViewFindings:J||r.permissions.canViewSupportFindings===true,canViewDocuments:canViewForms}):',
);
process.stdout.write(bundle);
