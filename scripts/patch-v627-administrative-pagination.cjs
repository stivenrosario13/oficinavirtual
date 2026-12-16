const fs=require('node:fs');
const assert=require('node:assert/strict');
const ts=require('typescript');
const name=process.argv[2];
let bundle=fs.readFileSync(0,'utf8');
const read=path=>fs.readFileSync(path,'utf8');
const parse=text=>ts.createSourceFile('form.ts',text,ts.ScriptTarget.Latest,true);
const locate=(tree,symbol)=>tree.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text===symbol);
const compile=text=>ts.transpileModule(text,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText;
function replace(before,after){
  assert.equal(bundle.split(before).length,2,`${name}: unexpected matches for ${before.slice(0,100)}`);
  bundle=bundle.replace(before,()=>after);
}
function replaceFunction(symbol,current){
  const tree=parse(bundle),node=locate(tree,symbol);
  assert(node,`Missing ${symbol} in ${name}`);
  replace(node.getText(tree),current);
}
function fromSource(path,symbol){
  const tree=ts.createSourceFile(path,read(path),ts.ScriptTarget.Latest,true),node=locate(tree,symbol);
  assert.deepEqual(tree.parseDiagnostics,[]);
  assert(node,`Missing source function ${symbol}`);
  return compile(node.getText(tree));
}
const custody=(symbol)=>fromSource('src/components/vite/administrativeSealLayout.ts','administrativeCustodyLayout')
  .replace('export function administrativeCustodyLayout','function '+symbol);

if(name.startsWith('labor-benefits-workflow-')){
  const generator=fromSource('src/components/vite/administrativeFormPdf.ts','buildAdministrativeFormPdf')
    .replace('export async function buildAdministrativeFormPdf(', 'async function Y(')
    .replace("import('jspdf')",'import("./benefits-UIS473CF-V626.js")')
    .replace("import('qrcode')",'import("./benefits-IYML5U6U-V626.js")');
  assert(generator.startsWith('async function Y(')&&!generator.includes("import('"));
  replaceFunction('Y',generator);
  replaceFunction('ee',custody('ee'));
  replace('if (seal?.page !== 0 || !custody)', 'if (!seal || !custody)');
  replace('const page = pages[0], font =','const page = pages[seal.page], font =');
  replace('drawWarehouseCustodySeal(page, entry, box.x','drawWarehouseCustodySeal(pages[box.page], entry, box.x');
}else{
  const legacy=fromSource('src/components/vite/administrativeLegacySealPage.ts','addLegacyAdministrativeSealPage')
    .replace('export async function','async function')
    .replace('    const request =','    const administrativeSealLayout=qe,buildAdministrativeFormPdf=__buildAdministrativeFormPdf;\n    const request =')
    .replace("import('@/lib/administrative-form-save')",'import("./administrative-form-save-BuiZr0TK-V589-V590-V599-V626.js").then(module=>module.e)')
    .replace("import('@/lib/administrative-form-data')",'import("./administrative-form-data-274xajI3-V589-V590-V599-V626.js").then(module=>module.f)');
  assert(!legacy.includes("import('@")&&legacy.includes('buildAdministrativeFormPdf=__buildAdministrativeFormPdf'));
  replaceFunction('addLegacyAdministrativeSealPage',custody('administrativeCustodyLayout')+'\n'+legacy);
  replace('let g=Qe(v,w.getPages().map(j=>j.getSize()));','const g=administrativeCustodyLayout(v,w.getPages().map(j=>j.getSize()));');
  replace('const w=await y.load(_);await addLegacyAdministrativeSealPage(w,r,C,m,bytes=>y.load(bytes));','const w=await addLegacyAdministrativeSealPage(await y.load(_),r,C,m,bytes=>y.load(bytes));');
  replace('&&drawIncidentDecisionSeals(n,','&&i&&drawIncidentDecisionSeals(w.getPage(i.page),');
  replace('if(i?.page===0)xe(n,i.x,i.y,i.width,i.height)','if(i)xe(w.getPage(i.page),i.x,i.y,i.width,i.height)');
  replace('A(n,{...H,time:j,number:p.number},ee.x','A(w.getPage(ee.page),{...H,time:j,number:p.number},ee.x');
  const canvas=fromSource('src/components/vite/InstitutionalPdfCanvas.tsx','InstitutionalPdfCanvas')
    .replace(/^import [^\r\n]+\r?\n/gm,'')
    .replace('export default function InstitutionalPdfCanvas(', 'function na(')
    .replace('    const [sealPosition', '    const {useState,useEffect,useLayoutEffect,useRef}=h,{jsx:_jsx,jsxs:_jsxs}=e,_Fragment=Symbol.for("react.fragment"),usePdfPreview=ta,administrativeSealLayout=qe;\n    const [sealPosition')
    .replace("import('pdf-lib')",'import("./index-Cn5qmVkF-V589-V590-V599-V626.js")');
  assert(canvas.startsWith('function na(')&&canvas.includes('usePdfPreview=ta')&&canvas.includes('Ver sello')&&canvas.includes('Comprobante PDF')&&!canvas.includes("import('"));
  replaceFunction('na',canvas);
}
assert.deepEqual(parse(bundle).parseDiagnostics,[]);
process.stdout.write(bundle);
