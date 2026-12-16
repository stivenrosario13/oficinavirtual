import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {parse} from '@babel/parser';
import generateModule from '@babel/generator';
import {createRequire} from 'node:module';
const {build,transform}=createRequire(import.meta.resolve('vite'))('esbuild');
const generate=generateModule.default;
const base='release-reference/v558',target='release-reference/v560',assets=path.join(target,'wwwroot/assets');
const release='V560-FLUJO-CHEQUES-DISENO-V558-20261121';
const manifest=JSON.parse(fs.readFileSync(path.join(base,'manifest.json'),'utf8'));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex').toUpperCase();
for(const e of manifest.files)assert.equal(sha(fs.readFileSync(path.join(base,'wwwroot',e.path))),e.sha256);
fs.mkdirSync(target,{recursive:true});fs.cpSync(path.join(base,'wwwroot'),path.join(target,'wwwroot'),{recursive:true});
const dataName='administrative-form-data-274xajI3.js';
const bridge='./labor-benefits-workflow-V560.js';
await build({stdin:{contents:"export {default as LaborBenefitsProgress} from './src/components/vite/LaborBenefitsProgress';export * from './src/lib/labor-benefits-workflow';export {regenerateLaborBenefitsPdf} from './src/lib/labor-benefits-pdf';",resolveDir:process.cwd(),loader:'tsx'},bundle:true,format:'esm',platform:'browser',target:'es2022',jsx:'automatic',outfile:path.join(assets,'labor-benefits-workflow-V560.js'),minify:true,plugins:[{name:'approved-runtime',setup(b){
 b.onResolve({filter:/^(react|react\/jsx-runtime)$/},a=>({path:a.path,namespace:'bridge'}));
 b.onResolve({filter:/[\/]administrative-form-data$/},()=>({path:'data',namespace:'bridge'}));
 b.onResolve({filter:/[\/]administrativeFormPdf$/},()=>({path:'pdf',namespace:'bridge'}));
 b.onResolve({filter:/[\/]api-fetch$/},()=>({path:'fetch',namespace:'bridge'}));
 b.onResolve({filter:/^@\//},a=>({path:path.resolve('src',a.path.slice(2)+'.ts')}));
 b.onResolve({filter:/^\.\//,namespace:'bridge'},a=>({path:a.path,external:true}));
 b.onLoad({filter:/.*/,namespace:'bridge'},a=>({contents:a.path==='react'?"import{a as r}from'./icons-BP13l6N_.js';export function useState(...args){return r.useState(...args)}":a.path==='react/jsx-runtime'?"import{j}from'./index-ORIGINAL-V558.js';export function jsx(...args){return j.jsx(...args)}export function jsxs(...args){return j.jsxs(...args)}export const Fragment=Symbol.for('react.fragment');":a.path==='data'?`export{p as prepareAdministrativeForm}from'./${dataName}';`:a.path==='pdf'?`export{b as buildAdministrativeFormPdf}from'./${dataName}';`:"export{a as apiFetch}from'./index-ORIGINAL-V558.js';",loader:'js'}));
}}]});
function expr(s){return parse('('+s+')',{sourceType:'module'}).program.body[0].expression}
function stmt(s){return parse(s,{sourceType:'module',allowReturnOutsideFunction:true}).program.body[0]}
function walk(n,visit){if(!n||typeof n!=='object')return;const children=Object.entries(n);visit(n);for(const [key,value]of children){if(['loc','start','end'].includes(key))continue;if(Array.isArray(value))for(const child of [...value])walk(child,visit);else if(value&&typeof value==='object')walk(value,visit)}}
function imported(ast){ast.program.body.unshift(stmt(`import{LaborBenefitsProgress as __BenefitsProgress,isLaborBenefits as __isBenefits,benefitsStatusLabel as __benefitsLabel,benefitsSealLabel as __benefitsSealLabel,benefitsStatusNames as __benefitsNames,benefitsFilterMatches as __benefitsMatches,benefitsBelongsToDepartment as __benefitsBelongs,regenerateLaborBenefitsPdf as __regenerateBenefits}from'${bridge}';`))}
function exportedFunction(ast,key){const s=ast.program.body.filter(n=>n.type==='ExportNamedDeclaration').flatMap(n=>n.specifiers).find(n=>n.exported.name===key);assert.ok(s,`Missing export ${key}`);const f=ast.program.body.find(n=>n.type==='FunctionDeclaration'&&n.id.name===s.local.name);assert.ok(f);return f}
const formSource=parse((await transform(fs.readFileSync('src/lib/administrative-form-data.ts','utf8'),{loader:'ts',format:'esm'})).code,{sourceType:'module'}).program.body.map(n=>n.declaration||n);
for(const name of fs.readdirSync(assets).filter(n=>n.endsWith('.js'))){
 let text=fs.readFileSync(path.join(assets,name),'utf8');
 let ast;
 if(/^administrative-form-data-/.test(name)){
  ast=parse(text,{sourceType:'module'});
  const prepare=exportedFunction(ast,'p'),pdf=exportedFunction(ast,'b');let tables=0,loops=0;
  for(const [key,source]of [['p','prepareAdministrativeForm'],['v','validateAdministrativeForm']]){
   const original=exportedFunction(ast,key),updated=structuredClone(formSource.find(n=>n.id?.name===source));assert.ok(updated);updated.id=original.id;Object.assign(original,updated);
  }
  ast.program.body.push(structuredClone(formSource.find(n=>n.id?.name==='validDate')));
  walk(prepare,n=>{if(n.type==='ObjectExpression'&&n.properties.some(p=>p.key?.name==='title'&&generate(p.value).code.includes('PRESTACIONES SOLICITADAS'))){assert.ok(n.properties.some(p=>p.key?.name==='startOnPageTwo'));tables++}});
  let newPage,pdfVar;
  walk(pdf,n=>{if(n.type==='VariableDeclarator'&&n.init?.type==='ArrowFunctionExpression'&&generate(n.init).code.includes('.addPage('))newPage=n.id.name;if(n.type==='VariableDeclarator'&&n.init?.type==='NewExpression'&&generate(n.init).code.includes('format: "a4"'))pdfVar=n.id.name});
  assert.ok(newPage&&pdfVar);
  walk(pdf,n=>{if(n.type==='ForOfStatement'&&n.right.type==='LogicalExpression'&&n.right.left.type==='MemberExpression'&&n.right.left.property.name==='tables'){const row=n.left.declarations[0].id.name;n.body.body.unshift(stmt(`if(${row}.startOnPageTwo&&${pdfVar}.getNumberOfPages()===1)${newPage}(true);`));loops++}});
  assert.equal(tables,1);assert.equal(loops,1);
 }
 if(name==='InstitutionalDocumentDetail-CJ2_ocuw.js'){
  ast=parse(text,{sourceType:'module'});imported(ast);
  const detail=exportedFunction(ast,'I');const props=detail.params[0].properties;
  const item=props.find(p=>p.key.name==='item').value.name,changed=props.find(p=>p.key.name==='onChanged').value.name;
  const receive=exportedFunction(ast,'b');const args=receive.params.map(p=>p.name);
  receive.body.body.unshift(stmt(`${args[0]}=await __regenerateBenefits(${args.join(',')});`));
  let sealPatched=0;
  walk(receive,n=>{if(n.type==='VariableDeclarator'&&n.init?.type==='ConditionalExpression'){const code=generate(n.init).code;if(code.includes('AUTORIZADO A RETIRAR')&&code.includes('RECHAZADO')&&code.includes('RECIBIDO')){n.init=expr(`__isBenefits(${args[1]})?__benefitsSealLabel(${args[1]}.status):(${code})`);sealPatched++}}});assert.equal(sealPatched,1);
  let gated=0;
  walk(detail,n=>{
   if(n.type==='VariableDeclarator'&&n.init){const code=generate(n.init).code;if(code.includes('.receivedUtc')&&code.includes('["pending", "correction_requested", "approved"]')||code.includes('"GAS_LOG"')&&code.includes('"INCIDENT_REPORT"')&&code.includes('.status === "received"')){n.init=expr(`!__isBenefits(${item})&&(${code})`);gated++}}
   if(n.type==='LogicalExpression'&&n.operator==='&&'&&generate(n.right).code.includes('Reenviar para revisión'))n.left=expr(`!__isBenefits(${item})&&(${generate(n.left).code})`);
  });assert.equal(gated,2);
  const ret=detail.body.body.find(n=>n.type==='ReturnStatement');const children=ret.argument.arguments[1].properties.find(p=>p.key.name==='children').value;
  assert.equal(children.type,'ArrayExpression');children.elements.splice(1,0,expr(`e.jsx(__BenefitsProgress,{item:${item},onChanged:${changed}})`));
 }
 if(/^administrative-form-save-/.test(name)){
  ast=parse(text,{sourceType:'module'});const fn=exportedFunction(ast,'s');
  fn.body.body.unshift(stmt(`if(${fn.params[0].name}==='labor_benefits_request')${fn.params[1].name}.values.responsible='Contabilidad';`));
 }
 if(/^AdministrativeRequests-/.test(name)){
  ast=parse(text,{sourceType:'module'});imported(ast);let labels=0,filters=0;
  walk(ast,n=>{
   if(n.type==='ConditionalExpression'&&n.test.type==='BinaryExpression'&&n.test.right.value==='pending'&&n.consequent.type==='CallExpression'&&n.consequent.callee.property?.name==='includes'&&n.consequent.arguments[0]?.type==='MemberExpression'&&n.consequent.arguments[0].property.name==='status'){
    const row=generate(n.consequent.arguments[0].object).code,filter=generate(n.test.left).code,original=generate(n).code;Object.assign(n,expr(`__isBenefits(${row})?__benefitsMatches(${row},${filter}):(${original})`));
   }
   if(n.type==='LogicalExpression'&&n.operator==='||'&&n.left.type==='MemberExpression'&&n.left.computed&&n.left.property.type==='MemberExpression'&&n.left.property.property.name==='status'&&n.right.type==='MemberExpression'&&n.right.property.name==='status'){
    const row=generate(n.right.object).code,original={...n};Object.assign(n,expr(`__isBenefits(${row})?__benefitsLabel(${row}):(${generate(original).code})`));labels++;
   }
   if(n.type==='ArrayExpression'&&n.elements[0]?.type==='ArrayExpression'&&n.elements[0].elements[0]?.value==='all'&&n.elements[0].elements[1]?.value==='Todas'){
    n.elements.push(expr('([...Object.entries(__benefitsNames).filter(([key])=>!["pending","correction_requested","cancelled"].includes(key))])').elements[0]);filters++;
   }
  });assert.equal(labels,1);assert.equal(filters,1);
 }
 if(name==='administrative-requests-BOQTZZcu.js'){
  ast=parse(text,{sourceType:'module'});imported(ast);const fn=exportedFunction(ast,'b'),dept=exportedFunction(ast,'a');
  fn.body.body.unshift(stmt(`if(${fn.params[1].name}&&__isBenefits(${fn.params[0].name}))return __benefitsBelongs(${fn.params[0].name},${dept.id.name}(${fn.params[1].name}));`));
 }
 if(ast)text=generate(ast,{compact:true,comments:false}).code;
 // Version every static and dynamic module edge, including the newly introduced bridge.
 text=text.replace(/(["'])([^"'\s]+\.(?:js|css))(?:\?v=[^"']*)?\1/g,(_,quote,file)=>quote+file+'?v='+release+quote);
 fs.writeFileSync(path.join(assets,name),text);
}
for(const name of ['index.html','release-guard.js','version-web.json']){
 const p=path.join(target,'wwwroot',name);let text=fs.readFileSync(p,'utf8');text=text.replaceAll(manifest.release,release);fs.writeFileSync(p,text);
}
// Styles are frozen: only requested form behavior is changed.
for(const e of manifest.files.filter(e=>e.path.endsWith('.css')))assert.equal(sha(fs.readFileSync(path.join(target,'wwwroot',e.path))),e.sha256);
const qa=JSON.parse(fs.readFileSync(path.join(base,'qa.json'),'utf8'));qa.stage=target;qa.release=release;qa.preloadDependencies=qa.preloadDependencies.map(s=>s.replaceAll(manifest.release,release));
fs.writeFileSync(path.join(target,'qa.json'),JSON.stringify(qa,null,2)+'\n');
function walkFiles(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walkFiles(path.join(dir,e.name)):[path.join(dir,e.name)])}
const web=path.join(target,'wwwroot'),files=walkFiles(web).map(p=>({path:path.relative(web,p).replaceAll('\\','/'),sha256:sha(fs.readFileSync(p))})).sort((a,b)=>a.path.localeCompare(b.path));
fs.writeFileSync(path.join(target,'manifest.json'),JSON.stringify({release,files},null,2)+'\n');
console.log(JSON.stringify({target,release,files:files.length,stylesPreserved:manifest.files.filter(e=>e.path.endsWith('.css')).length}));
