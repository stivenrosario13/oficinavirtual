const fs = require('node:fs');
const ts = require('typescript');

let bundle = fs.readFileSync(process.argv[2], 'utf8');
const section = bundle.indexOf('const PortalReceptionRegister=(()=>{');
const start = bundle.indexOf('const localDateTime = ', section);
const end = bundle.indexOf('return ReceptionRegister;', start);
if (section < 0 || start < 0 || end < 0) throw new Error('Cannot locate the deployed reception register.');

const { outputText } = ts.transpileModule(fs.readFileSync('src/components/vite/ReceptionRegister.tsx', 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
});
const component = outputText.replace(/^import .*;\r?\n/gm, '').replace('export default function ReceptionRegister', 'function ReceptionRegister');
if (/^\s*(import|export)\s/m.test(component)) throw new Error('Unexpected reception module syntax.');
bundle = bundle.slice(0, start) + component + '\n' + bundle.slice(end);

const before = 'u.jsx(PortalReceptionRegister,{readOnly:J})';
if (bundle.split(before).length !== 2) throw new Error('Unexpected V676 reception entry.');
process.stdout.write(bundle.replace(before, 'u.jsx(PortalReceptionRegister,{canRegisterEvents:!J})'));
