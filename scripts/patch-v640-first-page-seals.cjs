const fs=require('node:fs');
const assert=require('node:assert/strict');
const ts=require('typescript');
const name=process.argv[2];
let bundle=fs.readFileSync(0,'utf8');
const parse=(text,file='form.ts')=>ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true);
const locate=(tree,symbol)=>tree.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text===symbol);
function replace(before,after){
 assert.equal(bundle.split(before).length,2,`${name}: expected one match for ${before.slice(0,100)}`);
 bundle=bundle.replace(before,()=>after);
}
function replaceFunction(symbol,current){
 const tree=parse(bundle),node=locate(tree,symbol);
 assert(node,`Missing ${symbol} in ${name}`);
 replace(node.getText(tree),current);
}
function fromSource(path,symbol){
 const tree=parse(fs.readFileSync(path,'utf8'),path),node=locate(tree,symbol);
 assert.deepEqual(tree.parseDiagnostics,[]);
 assert(node,`Missing source function ${symbol}`);
 return ts.transpileModule(node.getText(tree),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
}
if(name.startsWith('labor-benefits-workflow-')){
 const generator=fromSource('src/components/vite/administrativeFormPdf.ts','buildAdministrativeFormPdf')
  .replace('export async function buildAdministrativeFormPdf(', 'async function Y(')
  .replace("import('jspdf')",'import("./benefits-UIS473CF-V639.js")')
  .replace("import('qrcode')",'import("./benefits-IYML5U6U-V639.js")');
 assert(generator.startsWith('async function Y(')&&!generator.includes("import('"));
 replaceFunction('Y',generator);
 replace('const pdf = await PDFDocument.load(await regenerateLaborBenefitsPdf(original, item, logo, origin));',
  `let pdf = await PDFDocument.load(await regenerateLaborBenefitsPdf(original, item, logo, origin));
    const layout = administrativeSealLayout(pdf.getSubject() || '', pdf.getPages().map(page => page.getSize()));
    if (layout?.page !== 0) {
        const { addLegacyAdministrativeSealPage } = await import("./InstitutionalDocumentDetail-CJ2_ocuw-V589-V590-V599-V639.js");
        pdf = await addLegacyAdministrativeSealPage(pdf, item, logo, origin, bytes => PDFDocument.load(bytes));
    }`);
}else{
 const legacy=fromSource('src/components/vite/administrativeLegacySealPage.ts','addLegacyAdministrativeSealPage')
  .replace('    const request =','    const administrativeSealLayout=qe,buildAdministrativeFormPdf=__buildAdministrativeFormPdf;\n    const request =')
  .replace("import('@/lib/administrative-form-save')",'import("./administrative-form-save-BuiZr0TK-V589-V590-V599-V639.js").then(module=>module.e)')
  .replace("import('@/lib/administrative-form-data')",'import("./administrative-form-data-274xajI3-V589-V590-V599-V639.js").then(module=>module.f)');
 assert(!legacy.includes("import('@")&&legacy.includes('buildAdministrativeFormPdf=__buildAdministrativeFormPdf'));
 replaceFunction('addLegacyAdministrativeSealPage',legacy);
}
assert.deepEqual(parse(bundle).parseDiagnostics,[]);
process.stdout.write(bundle);
