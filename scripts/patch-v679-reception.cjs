const fs = require('node:fs');
const ts = require('typescript');

const bundle = fs.readFileSync(process.argv[2], 'utf8');
const section = bundle.indexOf('const PortalReceptionRegister=(()=>{');
const start = bundle.indexOf('const localDateTime = ', section);
const end = bundle.indexOf('return ReceptionRegister;', start);
if (section < 0 || start < 0 || end < 0) throw new Error('Cannot locate the deployed reception register.');

const { outputText } = ts.transpileModule(fs.readFileSync('src/components/vite/ReceptionRegister.tsx', 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
});
const component = outputText.replace(/^import .*;\r?\n/gm, '')
  .replace('export default function ReceptionRegister', 'function ReceptionRegister');
if (/^\s*(import|export)\s/m.test(component)) throw new Error('Unexpected reception module syntax.');

const icons = `
const History=icon("M3 12a9 9 0 1 1 2.8 6.5M3 4v8h8m1-5v5l3 2");
const Printer=icon("M6 9V3h12v6m-12 9H3V9h18v9h-3m-12-4h12v7H6zm11-2h1");
const Search=icon("M14.5 14.5 20 20M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0z");
`;
process.stdout.write(bundle.slice(0, start) + icons + component + '\n' + bundle.slice(end));
