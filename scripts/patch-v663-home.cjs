const fs = require('node:fs');
const ts = require('typescript');

const bundle = fs.readFileSync(0, 'utf8');
const start = bundle.indexOf('const PortalProfessionalHome=(()=>{');
const end = bundle.indexOf('function dy(', start);
if (start < 0 || end < 0 || !/return PortalHome;\s*\}\)\(\);\s*$/.test(bundle.slice(start,end))) {
 throw new Error('The current home component was not found.');
}
const {outputText} = ts.transpileModule(fs.readFileSync('src/components/vite/PortalHome.tsx', 'utf8'), {
 compilerOptions: {target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.ESNext, jsx:ts.JsxEmit.ReactJSX},
});
const home = outputText.replace(/^import .*;\r?\n/gm, '')
 .replace('export default function PortalHome', 'function PortalHome');
if (/^\s*(import|export)\s/m.test(home)) throw new Error('Unexpected module syntax in Inicio.');
let patched = bundle.slice(0,start) + `const PortalProfessionalHome=(()=>{
 const {_jsx,_jsxs,_Fragment}={_jsx:u.jsx,_jsxs:u.jsxs,_Fragment:Symbol.for('react.fragment')};
 const {useState,useMemo,useEffect}=D;
 const apiFetch=mt;
 ${home}
 return PortalHome;
})();
` + bundle.slice(end);

if (process.argv.includes('--mobile-permissions')) {
 const replacements = [
  ['allDepartments:J,unreadTickets:re', 'allDepartments:J,canViewFindings:J||r.permissions.canViewSupportFindings===true,canViewDocuments:canViewForms,unreadTickets:re'],
  ['Cl&&["support","Soporte"', 'Cl&&(J||r.permissions.canViewSupportDashboard||ae&&!r.permissions.usesExplicitPermissions&&r.permissions.canCreateTickets)&&["support","Soporte"'],
  ['(ae||Pe)&&["warehouse-requests"', '(ae||Pe)&&r.permissions.canRequestWarehouse===true&&["warehouse-requests"'],
  ['(Pe||ht)&&["files"', '(Pe||ht)&&canViewForms&&["files"'],
  ['  ["locations","Ubicaciones de agencias"', '  (J||r.permissions.canView)&&["locations","Ubicaciones de agencias"'],
 ];
 for (const [before,after] of replacements) {
  if (patched.split(before).length!==2) throw new Error(`Unexpected Inicio release code: ${before}`);
  patched=patched.replace(before,after);
 }
}
process.stdout.write(patched);
