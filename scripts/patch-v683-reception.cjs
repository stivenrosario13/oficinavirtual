const fs = require('node:fs');
const ts = require('typescript');

const bundle = fs.readFileSync(process.argv[2], 'utf8');
const section = bundle.indexOf('const PortalReceptionRegister=(()=>{');
const start = bundle.indexOf('const localDateTime = ', section);
const end = bundle.indexOf('return ReceptionRegister;', start);
if (section < 0 || start < 0 || end < 0) throw new Error('Cannot locate the deployed reception register.');

function transpile(filename) {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
  });
  return outputText.replace(/^import .*;\r?\n/gm, '');
}

const component = transpile('src/components/vite/ReceptionRegister.tsx')
  .replace('export default function ReceptionRegister', 'function ReceptionRegister');
const exportTable = transpile('src/lib/operational-table-export.ts')
  .replace('export async function exportOperationalTable', 'async function exportOperationalTable')
  .replace('import("exceljs")', 'import("./operational-xlsx-V680.js")')
  .replace('import("jspdf")', 'import("./operational-pdf-V680.js")');
if (/^\s*(import|export)\s/m.test(component + exportTable)) throw new Error('Unexpected reception module syntax.');

const entry = 'u.jsx(PortalReceptionRegister,{canRegisterEvents:!J})';
if (bundle.split(entry).length !== 2) throw new Error('Missing reception entry.');
process.stdout.write((bundle.slice(0, start) + exportTable + '\n' + component + '\n' + bundle.slice(end))
  .replace(entry, 'u.jsx(PortalReceptionRegister,{})'));
