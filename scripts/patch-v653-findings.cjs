const fs=require('node:fs');
const ts=require('typescript');

let bundle=fs.readFileSync(0,'utf8');
function replaceOnce(before,after) {
 if(bundle.split(before).length!==2)throw Error(`Unexpected bundle near ${before.slice(0,100)}`);
 bundle=bundle.replace(before,()=>after);
}
const {outputText}=ts.transpileModule(fs.readFileSync('src/components/vite/ExecutiveFindingsDisclosure.tsx','utf8'),{
 compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX},
});
const panel=outputText.replace(/^import .*;\r?\n/gm,'')
 .replace('export default function ExecutiveFindingsDisclosure','function ExecutiveFindingsDisclosure');
if(/^\s*(import|export)\s/m.test(panel))throw Error('Unexpected module syntax in findings panel');
replaceOnce('function Fe(',`const ExecutiveFindingsPanel=(()=>{
 const {_jsx,_jsxs,_Fragment}={_jsx:e.jsx,_jsxs:e.jsxs,_Fragment:Symbol.for('react.fragment')};
 const {useState}=k;
 const Download=H,LoaderCircle=G;
 ${panel}
 return ExecutiveFindingsDisclosure;
})();
function Fe(`);
replaceOnce('{key:"findings",label:"Hallazgos registrados",value:U(i.findings)},','');
replaceOnce('e.jsxs("div",{children:[e.jsx("dt",{children:"Hallazgos"}),e.jsx("dd",{children:U(s)}),e.jsx("small",{children:"Detectados"})]}),','');
const placement='e.jsxs("section",{className:"executive-departments"';
replaceOnce(placement,'e.jsx(ExecutiveFindingsPanel,{report:i,periodText:x,downloading:p,downloadSection:z,label:A,departmentKey:C}),'+placement);
process.stdout.write(bundle);
