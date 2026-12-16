const fs = require('node:fs');
const ts = require('typescript');

let bundle = fs.readFileSync(0, 'utf8');
const start = bundle.indexOf('const ExecutiveWarehouseReport=(()=>{');
const end = bundle.indexOf('function Fe(', start);
if (start < 0 || end < 0) throw new Error('The warehouse report module was not found.');

const {outputText} = ts.transpileModule(fs.readFileSync('src/components/vite/ExecutiveWarehouseAgencyReport.tsx', 'utf8'), {
 compilerOptions: {target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.ESNext, jsx:ts.JsxEmit.ReactJSX},
});
const report = outputText.replace(/^import .*;\r?\n/gm, '')
 .replace('export default function ExecutiveWarehouseAgencyReport', 'function ExecutiveWarehouseAgencyReport');
if (/^\s*(import|export)\s/m.test(report)) throw new Error('Unexpected module syntax in warehouse report.');

bundle = bundle.slice(0, start) + `const ExecutiveWarehouseReport=(()=>{
 const {_jsx,_jsxs}={_jsx:e.jsx,_jsxs:e.jsxs};
 const {useEffect,useMemo,useState}=k;
 const apiFetch=de,downloadDocument=ae,realLogoData=se,buildExecutiveSectionPdf=Te;
 const warehouseBoardUrl='/api/institutional-documents?area=communications&channel=requirements&warehouse=1&summary=1&view=';
 ${report}
 return ExecutiveWarehouseAgencyReport;
})();
` + bundle.slice(end);
process.stdout.write(bundle);
