const fs = require('node:fs');
const assert = require('node:assert/strict');
const ts = require('typescript');

const name = process.argv[2];
let output = fs.readFileSync(0, 'utf8');
function replace(original, next) {
  assert(output.includes(original), `${name}: missing ${original.slice(0, 120)}`);
  assert.equal(output.indexOf(original), output.lastIndexOf(original), `${name}: ambiguous replacement`);
  output = output.replace(original, () => next);
}

if (name.startsWith('labor-benefits-workflow-')) {
  replace('if (seal?.page !== 0 || !custody)\n        return null;', `if (seal?.page !== 0 || !custody) {
        if (item.status === "cashier_received" || item.status === "paid")
            throw new Error("No se encontró el espacio para los sellos de entrega y recepción en este formulario.");
        return null;
    }`);
  replace('export{J as LaborBenefitsProgress', `function canRebuildLaborBenefitsPdf(item){
    return z(item)&&!!item.administrativeRequest?.number&&Array.isArray(item.administrativeRequest.formData?.rows);
}
export{canRebuildLaborBenefitsPdf,J as LaborBenefitsProgress`);
} else {
  replace('buildBenefitsSealedCopy as __buildBenefitsSealedCopy,', 'buildBenefitsSealedCopy as __buildBenefitsSealedCopy,canRebuildLaborBenefitsPdf,');
  replace('!a.warehouseDelivery;h.useEffect(()=>{let x=!1,i="";return T(""),', `!a.warehouseDelivery,
  rebuildBenefits=E&&canRebuildLaborBenefitsPdf(a),
  benefitsCustody=__isBenefits(a)&&(a.status==="cashier_received"||a.status==="paid"),
  benefitsKey=benefitsCustody?[a.id,a.status,a.receivedUtc||""].join(":"):"",
  [sealedBenefitsKey,setSealedBenefitsKey]=h.useState(""),
  custodyReady=benefitsCustody&&sealedBenefitsKey===benefitsKey,
  pdfUnavailable=!v||s||(benefitsCustody&&!custodyReady);
  h.useEffect(()=>{let x=!1,i="";T("");if(rebuildBenefits){w(new Uint8Array());return;}return `);
  const originalDeps = name.includes('-V566-') ? 'a.administrativeRevision,a.filePreviewAvailable' : 'a.administrativeRevision';
  replace(originalDeps+']),h.useEffect', originalDeps+',rebuildBenefits]),h.useEffect');
  replace('x||I(q);', 'if(!x){I(q);setSealedBenefitsKey(benefitsKey);}');
  replace('x||(I(g=>g??_),T(`No se pudo preparar la copia sellada: ${i.message}. Se muestra el PDF original.`));', 'if(!x){if(_.length&&!benefitsCustody)I(g=>g??_);T(`No se pudo preparar la copia sellada: ${i.message}`);}');
  replace('[_,a,E]);async function ce', '[_,a,E,benefitsKey,benefitsCustody]);async function ce');
  replace('a.warehouseDelivery||a.administrativeDelivery?"ENTREGADO Y RECIBIDO"', 'benefitsCustody||a.warehouseDelivery||a.administrativeDelivery?"ENTREGADO Y RECIBIDO"');
  assert.equal(output.split('disabled:!v||s').length,4);
  output=output.replaceAll('disabled:!v||s','disabled:pdfUnavailable');
  replace('data:v,zoom:L,showAdministrativeSeal:!Z&&', 'data:benefitsCustody&&!custodyReady?null:v,zoom:L,showCustodySeals:custodyReady,showAdministrativeSeal:!benefitsCustody&&!Z&&');

  replace('function na({data:a,zoom:r=100,onPlace:C,mark:m,showAdministrativeSeal:y=!1})',
    'function na({data:a,zoom:r=100,onPlace:C,mark:m,showAdministrativeSeal:y=!1,showCustodySeals=false})');
  replace('ta(a,R,I,1.75);h.useEffect(()=>D(1),[a]),', `ta(a,R,I,1.75);
  const custodyShown=h.useRef(false),[jumpToCustody,setJumpToCustody]=h.useState(false);
  function revealCustodySeals(){D(1);setJumpToCustody(true);}
  h.useEffect(()=>{
    if(!showCustodySeals){custodyShown.current=false;return;}
    if(custodyShown.current)return;
    custodyShown.current=true;revealCustodySeals();
  },[showCustodySeals]);
  h.useLayoutEffect(()=>{
    if(!showCustodySeals||!jumpToCustody||T||R!==1||!I.current?.height||!o)return;
    const element=S.current;if(!element)return;
    element.scrollTop=element.scrollHeight;element.scrollIntoView({block:"nearest"});setJumpToCustody(false);
  },[showCustodySeals,jumpToCustody,T,R,o]);
  h.useEffect(()=>D(1),[a]),`);
  replace('e.jsxs("nav",{children:[f&&', 'e.jsxs("nav",{children:[showCustodySeals&&e.jsx("button",{type:"button",disabled:T,onClick:revealCustodySeals,children:"Ver sellos de entrega y recepción"}),f&&');
}

assert.deepEqual(ts.createSourceFile(name,output,ts.ScriptTarget.Latest,true).parseDiagnostics,[]);
process.stdout.write(output);
