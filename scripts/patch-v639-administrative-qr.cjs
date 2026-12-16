const fs=require('node:fs');
const assert=require('node:assert/strict');
const ts=require('typescript');
const name=process.argv[2];
let text=fs.readFileSync(0,'utf8');
function replace(before,after){
 assert(typeof before==='string'?text.includes(before):before.test(text),`${name} missing ${before}`);
 text=text.replace(before,()=>after);
}

const parser=ts.transpileModule(fs.readFileSync('src/lib/administrative-delivery-qr.ts','utf8'),{
 compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext},
}).outputText.replace('export function','function');
replace('function AdministrativeRequestsContent(',parser+'\nfunction AdministrativeRequestsContent(');
const state=text.match(/const Z=.+?,b=Z\?l\.administrativeRequest\.internet\.modemQuantity\|\|0:0;/);
assert(state,`${name} missing asset count`);
replace(state[0],'');
replace(/async function Ke\(\)\{var a,i;if\(!\(!l\|\|H\.current\)\)\{if\(!s\.trim\(\)\|\|Q\.trim\(\)\.length<3\)\{[^}]+\}/,
 state[0]+
 'const pickupCode=administrativePickupCode(s,l?.administrativeRequest?.number),ready=Q.trim().length>=3&&(!Z||T.length===b);'+
 'const Ke=t.useCallback(async()=>{if(!l||!ready||!pickupCode||H.current)return;');
replace('receivedBy:Q.trim(),sealQr:s','receivedBy:Q.trim(),sealQr:pickupCode');
replace('catch(n){w(n.message);}finally{H.current=!1,_(!1);}}}return',
 'catch(n){w(!Z&&n.message.startsWith("Selecciona exactamente 1 unidad")?"El servidor todavía pide seleccionar un activo. Actualiza la API y vuelve a escanear.":n.message);}' +
 'finally{H.current=!1,_(!1);}},[T,l,Z,C,pickupCode,ready,Q]);' +
 't.useEffect(()=>{if(!l||!pickupCode||!ready)return;const timer=window.setTimeout(()=>void Ke(),300);return()=>window.clearTimeout(timer);},[Ke,l,pickupCode,ready,s]);return');
replace('onSubmit:a=>{a.preventDefault(),Ke();}','onSubmit:a=>a.preventDefault()');
replace('autoFocus:!0,required:!0,minLength:3,value:Q','autoFocus:(l.administrativeRequest?.targetName||"").trim().length<3,required:!0,readOnly:D,minLength:3,value:Q');
replace('ref:ce,required:!0,autoComplete:"off"','ref:ce,autoFocus:(l.administrativeRequest?.targetName||"").trim().length>=3,required:!0,readOnly:D,spellCheck:false,autoComplete:"off"');
replace('Escanea el sello de esta solicitud y confirma con Enter','Escanea el QR de esta solicitud');
replace(/Puedes escanear el QR principal del formulario o el QR del sello AUTORIZADO A RETIRAR\.[^"]+/,
 'Con el nombre de quien recibe, escanea el QR de esta solicitud. El retiro se confirma automáticamente.');
replace(/e\.jsx\("button",\{className:"primary",disabled:D\|\|!s\.trim\(\)[^}]+Confirmar entrega y actualizar formulario"\}\)/,
 'D&&e.jsx("span",{role:"status",children:"Registrando entrega…"}),de&&e.jsx("button",{type:"button",disabled:D,onClick:()=>{oe("");w("");ce.current?.focus();},children:"Volver a escanear"})');
assert.deepEqual(ts.createSourceFile(name,text,ts.ScriptTarget.Latest,true).parseDiagnostics,[],name);
process.stdout.write(text);
