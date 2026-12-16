const fs = require('node:fs');
const assert = require('node:assert/strict');
const ts = require('typescript');

const name = process.argv[2];
const bundle = fs.readFileSync(0, 'utf8');
const read = path => fs.readFileSync(path, 'utf8');
const parse = (input, file) => ts.createSourceFile(file, input, ts.ScriptTarget.Latest, true);
const findFunction = (tree, symbol) => tree.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === symbol);
const transpile = source => ts.transpileModule(source, {
  compilerOptions: {jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext}
}).outputText.replace(/^import [^\r\n]*\r?\n/gm, '').replace(/^export (?:default )?/gm, '');

let output = bundle;
function replace(original, next) {
  assert(output.includes(original), `${name}: missing ${original.slice(0, 160)}`);
  assert.equal(output.indexOf(original), output.lastIndexOf(original), `${name}: ambiguous replacement`);
  output = output.replace(original, () => next);
}
function replaceFunction(symbol, next) {
  const tree = parse(output, name);
  const node = findFunction(tree, symbol);
  assert(node, `${name}: missing function ${symbol}`);
  replace(node.getText(tree), next);
}

if (bundle.includes('/api/admin/presence?active=')) {
  const validation = transpile(read('src/lib/session-validation.ts'))
    .replace(/^const passwordChangeEvent = [^;]+;\s*/m, '')
    .replace(/\bapiFetch\b/g, 'mt')
    .replace(/\bpasswordChangeEvent\b/g, 'gc')
    .replace('function startSessionValidation(', 'function zv(');
  replaceFunction('zv', validation);

  const telemetry = transpile(read('src/lib/operational-error-report.ts'))
    .replace(/\brecentlyReported\b/g, 'mc')
    .replace(/^const mc = new Map\(\);\s*/m, '')
    .replace(/\bCOOLDOWN_MS\b/g, 'Nv')
    .replace(/^const Nv = [^;]+;\s*/m, '')
    .replace('function reportOperationalError(', 'function Ji(');
  replaceFunction('Ji', telemetry);
  replace('ce.status>=400&&ce.status!==401&&Ji(', 'ce.status>=500&&Ji(');

  const oldEffect = 'D.useEffect(()=>{if(r!=null&&r.id)return zv(()=>{localStorage.removeItem(Qn),K(null),ve(!1)})},[r==null?void 0:r.id,r==null?void 0:r.persistentSessionToken]);';
  const newEffect = 'const backgroundOperationsAllowed=Boolean(r&&!r.mustChangePassword&&r.role!=="Department"&&!r.permissions["profile:WAREHOUSE_REQUESTER"]);D.useEffect(()=>{if(!r?.id)return;setOperationalErrorReporting(backgroundOperationsAllowed);const stop=zv(()=>{localStorage.removeItem(Qn);K(null);ve(!1);},backgroundOperationsAllowed);return()=>{stop();setOperationalErrorReporting(false);};},[r?.id,r?.persistentSessionToken,backgroundOperationsAllowed]);';
  replace(oldEffect, newEffect);
  replace('async function ve(ie){ie.preventDefault(),H(!0),U("");try{const be={method:"POST"', 'async function ve(ie){ie.preventDefault();if(Y)return;H(!0),U("");try{const be={method:"POST"');
  replace('className:"alert portal-login-error",children:', 'className:"alert portal-login-error",role:"alert",children:');
  replace('Si es tu primer acceso, prueba la contraseña temporal 123456.', 'Si es tu primer acceso, usa la contraseña temporal que te asignaron.');
} else if (name.startsWith('TicketCenter-')) {
  replace('ki("/api/support/directory",void 0,1e4)', 'ki(t.role==="Department"?"/api/support/catalog":"/api/support/directory",void 0,1e4)');
  replace('E(""),ki("/api/support/metrics"', 'E(""),t.role!=="Department"&&ki("/api/support/metrics"');
} else if (name.startsWith('ProfileSettings-')) {
  replace('className:"profile-password-form",onSubmit:E,children:[', 'className:"profile-password-form",onSubmit:E,children:[a.jsx("input",{type:"text",hidden:true,name:"username",autoComplete:"username",value:s.email,readOnly:true}),');
} else if (name.startsWith('labor-benefits-workflow-')) {
  const progress = transpile(read('src/components/vite/LaborBenefitsProgress.tsx'))
    .replace('function LaborBenefitsProgress({ item, onChanged }) {','function J({ item, onChanged }) {\n    const useState=M,useRef=(value)=>te.useRef(value),submitDocumentAction=Z,isLaborBenefits=z,benefitsStatusLabel=j,_jsx=I,_jsxs=x;');
  assert(progress.includes('function J('));
  replaceFunction('J', progress);
  const action = transpile(read('src/lib/document-action.ts'))
    .replace('function submitDocumentAction(', 'function Z(')
    .replace('await fetch(', 'await Q(');
  assert(action.includes('function Z('));
  replaceFunction('Z', action);
} else {
  throw new Error(`Unexpected module ${name}`);
}

assert.deepEqual(parse(output, name).parseDiagnostics, []);
process.stdout.write(output);
