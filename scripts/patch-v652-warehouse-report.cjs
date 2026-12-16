const fs=require('node:fs');
const ts=require('typescript');

let bundle=fs.readFileSync(0,'utf8');
function replaceOnce(before,after) {
 if(bundle.split(before).length!==2)throw Error(`Unexpected executive report bundle near ${before}`);
 bundle=bundle.replace(before,()=>after);
}

const {outputText}=ts.transpileModule(fs.readFileSync('src/components/vite/ExecutiveWarehouseAgencyReport.tsx','utf8'),{
 compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX},
});
const report=outputText.replace(/^import .*;\r?\n/gm,'')
 .replace('export default function ExecutiveWarehouseAgencyReport','function ExecutiveWarehouseAgencyReport');
if(/^\s*(import|export)\s/m.test(report))throw Error('Unexpected module syntax in warehouse report');
replaceOnce('function Fe(',`const ExecutiveWarehouseReport=(()=>{
 const {_jsx,_jsxs}={_jsx:e.jsx,_jsxs:e.jsxs};
 const {useEffect,useMemo,useState}=k;
 const apiFetch=de,downloadDocument=ae,realLogoData=se,buildExecutiveSectionPdf=Te;
 const warehouseBoardUrl='/api/institutional-documents?area=communications&channel=requirements&warehouse=1&summary=1&view=';
 ${report}
 return ExecutiveWarehouseAgencyReport;
})();
function Fe(`);
const marker='M&&e.jsx("p",{className:"executive-error",role:"alert",children:M})';
replaceOnce(marker,'e.jsx(ExecutiveWarehouseReport,{}),'+marker);
process.stdout.write(bundle);
