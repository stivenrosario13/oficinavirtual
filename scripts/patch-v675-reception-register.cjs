const fs = require('node:fs');
const ts = require('typescript');

let bundle = fs.readFileSync(process.argv[2], 'utf8');
function replaceOnce(before, after) {
  if (bundle.split(before).length !== 2) throw new Error(`Unexpected V674 module near ${before.slice(0, 95)}`);
  bundle = bundle.replace(before, () => after);
}
const { outputText } = ts.transpileModule(fs.readFileSync('src/components/vite/ReceptionRegister.tsx','utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
});
const component=outputText.replace(/^import .*;\r?\n/gm,'').replace('export default function ReceptionRegister','function ReceptionRegister');
if (/^\s*(import|export)\s/m.test(component)) throw new Error('Unexpected reception module syntax.');
replaceOnce('function dy(', `const PortalReceptionRegister=(()=>{
  const {_jsx,_jsxs,_Fragment}={_jsx:u.jsx,_jsxs:u.jsxs,_Fragment:Symbol.for('react.fragment')};
  const {useState,useRef,useEffect}=D;
  const apiFetch=mt;
  const icon=path=>props=>_jsx("svg",{...props,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:2,strokeLinecap:"round",strokeLinejoin:"round",children:_jsx("path",{d:path})});
  const CalendarDays=icon("M5 5h14v15H5zM8 3v4m8-4v4M5 10h14");
  const ClipboardList=icon("M8 5H5v16h14V5h-3M8 3h8v5H8zM8 12h8m-8 4h8");
  const LogOut=icon("M10 4H5v16h5m4-12 4 4-4 4m4-4H9");
  const Plus=icon("M12 5v14M5 12h14");
  const RefreshCw=icon("M20 11a8 8 0 1 0-2 6m2-12v6h-6");
  const Users=icon("M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2m14-6a4 4 0 0 1 4 4v2M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm4-4a4 4 0 0 1 0 8");
  ${component}
  return ReceptionRegister;
})();\nfunction dy(`);
replaceOnce('Ec={home:"Inicio",', 'Ec={home:"Inicio",receptionRegister:"Registro de Recepción",');
replaceOnce('const professionalHomeModules=[', `const canOpenReceptionRegister=["Administrative","Department"].includes(r.role)&&["diana.ventura","emely.figueroa"].includes(r.email.trim().toLowerCase().split(/[\\\\/]/).at(-1).split("@")[0]);const professionalHomeModules=[canOpenReceptionRegister&&["reception-register","Registro de Recepción","Visitantes, eventos y actividades.",Mo,()=>k("receptionRegister")],`);
replaceOnce("title: 'Trabajo diario', ids: ['support'", "title: 'Trabajo diario', ids: ['reception-register', 'support'");
const menu='canLookupContracts&&u.jsxs("button",{type:"button",title:"Consulta de contratos"';
if(!bundle.includes(menu)) throw new Error('Missing reception navigation anchor.');
bundle=bundle.replace(menu,'canOpenReceptionRegister&&u.jsxs("button",{type:"button",className:b==="receptionRegister"?"active":"","aria-current":b==="receptionRegister"?"page":void 0,onClick:()=>k("receptionRegister"),children:[u.jsx(Mo,{}),u.jsx("span",{children:"Registro de Recepción"})]}),'+menu);
const route='b==="contractLookup"&&canLookupContracts?';
replaceOnce(route,'b==="receptionRegister"&&canOpenReceptionRegister?u.jsx(PortalReceptionRegister,{}):'+route);
process.stdout.write(bundle);
