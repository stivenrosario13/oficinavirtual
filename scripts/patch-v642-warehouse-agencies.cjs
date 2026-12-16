const fs = require('node:fs');
const ts = require('typescript');

function replaceOnce(source, before, after) {
  if (source.split(before).length !== 2) throw new Error('Unexpected composer anchor: ' + before);
  return source.replace(before, () => after);
}

function compile(path) {
  return ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
  }).outputText.replace(/^import .*;\r?\n/gm, '').replace(/^export \{\};\r?\n/gm, '');
}

let parser = compile('src/lib/warehouse-agency-excel.ts').replace(/^export /gm, '');
const refresh = process.argv[2] === '--refresh';
const baseline = refresh ? process.argv[3] : 'V641';
if (!/^V\d+$/.test(baseline || '')) throw new Error('Invalid baseline version');
parser = replaceOnce(parser, "import('exceljs')", `import('./exceljs.min-D2rlNpBt-V589-V590-V599-${baseline}.js').then(module => module.e)`);
const importer = compile('src/components/vite/WarehouseAgencyExcelImport.tsx')
  .replace('export default function ', 'function ')
  .replace(/\b(_jsx|_jsxs|_Fragment|useRef|useState|fetch|saveWarehouseRequest|warehouseRequestError|buildWarehouseRequestPdf)\b/g, name => ({
    _jsx:'e.jsx', _jsxs:'e.jsxs', _Fragment:'Symbol.for("react.fragment")', useRef:'c.useRef', useState:'c.useState',
    fetch:'M', saveWarehouseRequest:'Aa', warehouseRequestError:'he', buildWarehouseRequestPdf:'ba',
  })[name]);
let source = fs.readFileSync(0, 'utf8');
if (refresh) {
  const start = source.indexOf('const newAgencyFailure =');
  const end = source.indexOf('function Oa({', start);
  if (start < 0 || end <= start || !source.slice(start, end).includes('function WarehouseAgencyExcelImport(')) {
    throw new Error('Existing agency importer was not found');
  }
  source = source.slice(0, start) + parser + '\n' + importer + '\n' + source.slice(end);
} else {
source = replaceOnce(source, 'function Oa({', parser + '\n' + importer + '\nfunction Oa({');
source = replaceOnce(source, 'onSaved:He}){const oe=', 'onSaved:He}){const [bulkOpen,setBulkOpen]=c.useState(false),bulkDepartment=i.supportTeam||i.assignedDepartment||i.supportDepartment,canImportAgencies=!r&&!m&&!y&&(i.role==="Administrator"||i.role==="Technology"&&(bulkDepartment==null||["TECHNOLOGY","TECHNICAL_FAILURE","TECHNICIANS"].includes(bulkDepartment))||i.role==="Department"&&["TECHNOLOGY","TECHNICAL_FAILURE"].includes(bulkDepartment||""));const oe=');
source = replaceOnce(source, 'return c.useEffect(()=>{!y', 'c.useEffect(()=>{!y');
source = replaceOnce(source, '[y,Oe,p,w,R,z,E]),e.jsx("div",{className:"warehouse-request-backdrop"', '[y,Oe,p,w,R,z,E]);if(bulkOpen&&canImportAgencies)return e.jsx(WarehouseAgencyExcelImport,{session:i,department:H[o]||o,nextNumber:fe,onBack:()=>setBulkOpen(false),onSaved:He});return e.jsx("div",{className:"warehouse-request-backdrop"');
source = replaceOnce(source, 'children:e.jsx(ga,{})})]}),m&&e.jsxs("fieldset"', 'children:e.jsx(ga,{})})]}),canImportAgencies&&e.jsx("div",{children:e.jsx("button",{type:"button",disabled:p,onClick:()=>setBulkOpen(true),children:"Importar agencias nuevas desde Excel"})}),m&&e.jsxs("fieldset"');
}
const diagnostics = ts.createSourceFile('warehouse.js', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS).parseDiagnostics;
if (diagnostics.length) throw new Error(diagnostics.map(item => item.messageText).join('\n'));
process.stdout.write(source);
