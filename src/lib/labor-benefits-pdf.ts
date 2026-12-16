import {isLaborBenefits,benefitsStatusLabel,benefitsRecipientFromNote} from './labor-benefits-workflow';
import {prepareAdministrativeForm,type Row} from './administrative-form-data';
import {buildAdministrativeFormPdf} from '../components/vite/administrativeFormPdf';
import type {DocumentDetail} from '../components/vite/DocumentSystemModule';
import {administrativeCustodyLayout,administrativeSealLayout} from '../components/vite/administrativeSealLayout';
import {drawBenefitsAuthorizationSeal} from './labor-benefits-authorization-pdf';
import {addLegacyAdministrativeSealPage} from '../components/vite/administrativeLegacySealPage';

export function canRebuildLaborBenefitsPdf(item:DocumentDetail){
 return isLaborBenefits(item)&&!!item.administrativeRequest?.number&&Array.isArray(item.administrativeRequest.formData?.rows);
}

export async function regenerateLaborBenefitsPdf(original:Uint8Array,item:DocumentDetail,logo:string,origin:string){
 if(!canRebuildLaborBenefitsPdf(item))return original;
 const form=item.administrativeRequest!.formData!;
 const number=item.administrativeRequest!.number;
 if(!Array.isArray(form.rows))return original;
 const values=Object.fromEntries(Object.entries(form).filter(([,v])=>typeof v==='string'||typeof v==='number').map(([k,v])=>[k,String(v)])) as Row;
 const rows=form.rows.filter(v=>v&&typeof v==='object').map(v=>Object.fromEntries(Object.entries(v as Record<string,unknown>).map(([k,value])=>[k,value==null?'':String(value)]))) as Row[];
 values.responsible='Contabilidad';
 const prepared=prepareAdministrativeForm('labor_benefits_request',values,rows,[],item.department,{displayName:item.ownerDisplayName});
 prepared.fields.push({label:'Estado de la solicitud',value:benefitsStatusLabel(item)},{label:'Departamento actual',value:item.recipientDepartment||'Contabilidad'});
 if(item.history?.length)prepared.bodySections.push({title:'04 / HISTORIAL DEL EXPEDIENTE',text:item.history.map(entry=>`${new Date(entry.at).toLocaleString('es-DO')} · ${entry.actor}: ${entry.note||entry.action}`).join('\n')});
 return new Uint8Array(await buildAdministrativeFormPdf({number,title:prepared.title,subtitle:prepared.subtitle,department:item.department,createdBy:item.ownerDisplayName,createdByLogin:item.ownerLogin||item.ownerUserName,responsible:values.responsible||'Contabilidad',target:prepared.target,fields:prepared.fields,tables:prepared.tables,bodySections:prepared.bodySections,notes:prepared.reason,omitSignatureSection:true,logoData:logo,origin,createdAt:new Date(item.createdUtc)}));
}

export async function buildBenefitsSealedCopy(original:Uint8Array,item:DocumentDetail,logo:string,origin:string){
 if(!isLaborBenefits(item)||!item.administrativeRequest?.number||!['checks_authorized','pending_cashier','cashier_received','paid'].includes(item.status))return null;
 const [{PDFDocument,StandardFonts,rgb},{default:QRCode},{drawWarehouseCustodySeal}]=await Promise.all([import('pdf-lib'),import('qrcode'),import('../components/vite/warehouseCustodySealPdf')]);
 const pdf=await addLegacyAdministrativeSealPage(
  await PDFDocument.load(await regenerateLaborBenefitsPdf(original,item,logo,origin)),item,logo,origin,bytes=>PDFDocument.load(bytes),
 );
 const pages=pdf.getPages(),sizes=pages.map(page=>page.getSize());
 const seal=administrativeSealLayout(pdf.getSubject()||'',sizes);
 const custody=administrativeCustodyLayout(pdf.getSubject()||'',sizes);
 if(!seal||!custody){
  if(item.status==='cashier_received'||item.status==='paid')throw new Error('No se encontró el espacio para los sellos de entrega y recepción en este formulario.');
  return null;
 }
 const page=pages[seal.page],font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
 const brand=await pdf.embedPng(logo);
 const number=item.administrativeRequest.number;
 const qr=await pdf.embedPng(await QRCode.toDataURL(`REAL-CHEQUES|${item.id}|${number}`,{width:256,margin:4}));
 const history=[...(item.history||[])].reverse();
 const authorization=history.find(event=>event.action==='benefits-authorize-checks');
 const authorizedAt=authorization?.at||(item.status==='checks_authorized'?item.decisionUtc:undefined);
 const date=(at:string)=>new Date(at).toLocaleString('es-DO',{timeZone:'America/Santo_Domingo'});
 drawBenefitsAuthorizationSeal(page,seal,{
  name:authorization?.actor||(item.status==='checks_authorized'?item.decisionBy:undefined)||'Administración',
  login:authorization?.login||'',
  time:authorizedAt?date(authorizedAt):'No registrada',number,
 },{font,bold,brand,qr,rgb});
 if(item.status==='cashier_received'||item.status==='paid'){
  const handoff=history.find(event=>event.action==='benefits-send-cashier');
  const received=history.find(event=>event.action==='benefits-receive'&&event.previousStatus==='pending_cashier');
  const when=received?.at||item.receivedUtc||handoff?.at||item.createdUtc;
  const recipient=benefitsRecipientFromNote(received?.note);
  const seals=[
   {status:'ENTREGADO' as const,name:received?.actor||item.receiverDisplayName||'Caja',login:received?.login||item.receiverLogin||'',time:date(when),number},
   {status:'RECIBIDO' as const,name:recipient||'Nombre por completar a mano',login:'',time:date(when),number},
  ];
  for(const [index,entry] of seals.entries()){
   const box=index===0?custody.delivery:custody.receipt;
   drawWarehouseCustodySeal(pages[box.page],entry,box.x,box.y,box.width,box.height,font,bold,brand,'CAJA');
  }
 }
 return pdf.save();
}
