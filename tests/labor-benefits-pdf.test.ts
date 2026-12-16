import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {describe,it,expect} from 'vitest';
import {prepareAdministrativeForm} from '../src/lib/administrative-form-data';
import {buildAdministrativeFormPdf} from '../src/components/vite/administrativeFormPdf';
import {benefitsStatusLabel,benefitsBelongsToDepartment} from '../src/lib/labor-benefits-workflow';
import {buildReceiptCopy} from '../src/components/vite/institutionalReceiptPdf';
import type {DocumentDetail} from '../src/components/vite/DocumentSystemModule';
const logo='data:image/png;base64,'+readFileSync('public/loto-real-logo-transparent.png').toString('base64');
describe('prestaciones en cheque',()=>{
 it('reserva el inicio de la relación en la página 2 para ambas áreas solicitantes',async()=>{
  mkdirSync('outputs/benefits-pdf',{recursive:true});
  for(const department of ['Recursos Humanos','Administración']){
   const prepared=prepareAdministrativeForm('labor_benefits_request',{requestDate:'2026-11-21',reference:'Prestaciones QA'},[{agency:'605418 grupo mango',beneficiaryName:'Persona de prueba',exitDate:'2026-01-13',exitReason:'Desahucio',amount:'50,000',contact:'8095550100',paymentMethod:'Cheque'}],[],department,{displayName:'Solicitante QA'});
   expect(prepared.tables[0].startOnPageTwo).toBe(true);
   const bytes=await buildAdministrativeFormPdf({...prepared,number:'SOL-ADM-PRESTACIONES-QA',department,createdBy:'Solicitante QA',createdByLogin:'qa@example.test',responsible:'Contabilidad',logoData:logo,notes:prepared.reason});
   writeFileSync(`outputs/benefits-pdf/${department==='Administración'?'administracion':'rrhh'}.pdf`,Buffer.from(bytes));
  }
 });
 it('muestra estados específicos y conserva consulta de departamentos anteriores',()=>{
  expect(benefitsStatusLabel({status:'preparing_checks'})).toBe('Cheques en preparación');
  expect(benefitsStatusLabel({status:'paid'})).toBe('Pago completado');
  expect(benefitsBelongsToDepartment({recipientDepartment:'Administración',department:'Recursos Humanos',sharedWith:[{recipientDepartment:'Contabilidad'}]},'Contabilidad')).toBe(true);
  expect(benefitsBelongsToDepartment({recipientDepartment:'Administración',department:'Recursos Humanos',sharedWith:[{recipientDepartment:'Contabilidad'}]},'Caja')).toBe(false);
 });
 it('descarga el expediente pagado con referencia e historial sin mover la tabla a la primera página',async()=>{
  const document={id:560,title:'Prestaciones QA',status:'paid',department:'Administración',recipientDepartment:'Caja',ownerUserName:'qa',ownerDisplayName:'Solicitante QA',ownerLogin:'qa@example.test',createdUtc:'2026-11-21T12:00:00Z',receivedUtc:'2026-11-21T14:00:00Z',receiverDisplayName:'Caja QA',receiverLogin:'caja.qa',receiptCode:'REC-QA-560',history:[{action:'benefits-paid',actor:'Caja QA',login:'caja.qa',at:'2026-11-21T15:00:00Z',previousStatus:'cashier_received',note:'Pago completado. Referencia PAGO-QA-560'}],administrativeRequest:{number:'SOL-ADM-PAGADO-QA',assetType:'OTRO',targetType:'AGENCIA',targetName:'Contabilidad',reason:'Prestaciones QA',formType:'LABOR_BENEFITS_REQUEST',formData:{requestDate:'2026-11-21',rows:[{agency:'605418 grupo mango',beneficiaryName:'Persona QA',amount:'50000',contact:'8095550100'}]}}} as DocumentDetail;
  const bytes=await buildReceiptCopy(new Uint8Array(readFileSync('outputs/benefits-pdf/administracion.pdf')),document,logo,'https://example.test');
  writeFileSync('outputs/benefits-pdf/paid.pdf',bytes);
  expect(bytes.byteLength).toBeGreaterThan(1000);
 });
});
