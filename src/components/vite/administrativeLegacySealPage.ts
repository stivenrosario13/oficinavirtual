import type {PDFDocument as PdfDocument} from 'pdf-lib';
import type {DocumentDetail} from './DocumentSystemModule';
import {administrativeCustodyLayout,administrativeSealLayout} from './administrativeSealLayout';
import {buildAdministrativeFormPdf} from './administrativeFormPdf';

export async function addLegacyAdministrativeSealPage(
 pdf:PdfDocument,item:DocumentDetail,logo:string,origin:string,loadPdf:(bytes:ArrayBuffer)=>Promise<PdfDocument>
){
 const request=item.administrativeRequest,subject=pdf.getSubject()||'';
 if((!request&&!/REAL-ADMINISTRATIVE-(?:REQUEST-V372|FORM-V376)/.test(subject))||request?.formType==='INCIDENT_REPORT')return pdf;
 const sizes=pdf.getPages().map(page=>page.getSize());
 const status=administrativeSealLayout(subject,sizes);
 const custody=administrativeCustodyLayout(subject,sizes);
 if(subject.includes('|ADMIN_FLOW=2')&&status?.page===0&&custody?.delivery.page===0&&custody.receipt.page===0)return pdf;
 if(request?.formType&&request.formType!=='LABOR_BENEFITS_REQUEST'&&request.assetType!=='INTERNET'&&request.formData&&Object.keys(request.formData).length&&!item.receiptSignature&&subject.startsWith('REAL-ADMINISTRATIVE-FORM-V376|')){
  const [{administrativeDocumentKind,administrativeDraftFromDocument},{prepareAdministrativeForm}]=await Promise.all([
   import('@/lib/administrative-form-save'),import('@/lib/administrative-form-data'),
  ]);
  const draft=administrativeDraftFromDocument(item);
  const prepared=prepareAdministrativeForm(administrativeDocumentKind(item),draft.values,draft.rows,draft.phones,item.department,{displayName:item.ownerDisplayName});
  return loadPdf(await buildAdministrativeFormPdf({
   number:request.number,title:prepared.title,subtitle:prepared.subtitle,department:item.department,createdBy:item.ownerDisplayName||item.ownerUserName,
   createdByLogin:item.ownerLogin||item.ownerUserName,responsible:draft.values.responsible||item.recipientDepartment||'Administración',
   target:prepared.target||request.targetName,fields:prepared.fields,tables:prepared.tables,bodySections:prepared.bodySections,
   notes:prepared.reason||request.reason,createdAt:new Date(item.createdUtc),logoData:logo,origin,
  }));
 }

 // Keep every archived page at its original scale, including scans and signatures.
 const number=request?.number||item.originalFileName?.replace(/\.pdf$/i,'')||String(item.id);
 const cover=await loadPdf(await buildAdministrativeFormPdf({
  number,title:item.title||'Formulario administrativo',subtitle:'Control de sellos',
  department:item.department,createdBy:item.ownerDisplayName||item.ownerUserName,responsible:item.recipientDepartment||'Administración',
  createdByLogin:item.ownerLogin||item.ownerUserName,target:request?.targetName||item.recipientDepartment||'Administración',
  fields:request?.agencyCode?[{label:'Código de agencia',value:request.agencyCode}]:[],
  notes:'Consulta los detalles en las páginas originales.',
  sealsOnly:true,omitPageNumbers:true,createdAt:new Date(item.createdUtc),logoData:logo,origin,
 }));
 const pages=await pdf.copyPages(cover,cover.getPageIndices());
 pages.forEach((page,index)=>pdf.insertPage(index,page));
 pdf.setSubject(cover.getSubject()||subject);
 return pdf;
}
