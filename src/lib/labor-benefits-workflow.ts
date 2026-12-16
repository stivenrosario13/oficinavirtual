import {administrativeChecksBlocked} from './administrative-profiles';

export type BenefitsAction={action:string;label:string;requiresNote:boolean};
export type BenefitsDocument={id:number;status:string;department:string;recipientDepartment?:string|null;administrativeRequest?:{formType?:string|null;number?:string|null};benefitsWorkflow?:{statusLabel:string;currentDepartment:string;actions:BenefitsAction[]};history?:{action:string;actor:string;at:string;note?:string;previousStatus:string}[]};
export const benefitsStatusNames:Record<string,string>={pending:'Enviada a Contabilidad',accounting_review:'En revisión de Contabilidad',pending_administration:'Pendiente de Administrativo',preparing_checks:'Cheques en preparación',checks_ready:'Cheques listos para entrega',checks_authorized:'Cheques autorizados para Caja',pending_cashier:'Cheques enviados a Caja',cashier_received:'Recibidos en Caja · pendiente de pago',paid:'Pago completado',correction_requested:'Devuelta para corrección',cancelled:'Solicitud anulada'};
export const benefitsRecipientNoteLabel='Nombre de quien recibe el cheque: ';
export function benefitsRecipientFromNote(note?:string|null){
 const text=note?.trim()||'';
 const marker=text.indexOf(benefitsRecipientNoteLabel);
 return marker===-1?'':text.slice(marker+benefitsRecipientNoteLabel.length).trim();
}
const benefitsDepartments:Record<string,string>={HUMAN_RESOURCES:'Recursos Humanos',ACCOUNTING:'Contabilidad',ADMINISTRATIVE:'Administración',CASHIER:'Caja'};
type BenefitsSession={role:string;email?:string;assignedDepartment?:string|null;supportTeam?:string|null};
const departmentName=(department?:string|null)=>department ? benefitsDepartments[department]||department : '';
export function benefitsAccountDepartment(session:BenefitsSession):string {
 const department=session.assignedDepartment||(session.role==='Department'?session.supportTeam:session.role==='HumanResources'?'HUMAN_RESOURCES':session.role==='Administrative'?'ADMINISTRATIVE':null);
 const name=departmentName(department);
 return ['Department','HumanResources','Administrative','Administrator'].includes(session.role)&&Object.values(benefitsDepartments).includes(name)?name:'';
}
export function canSeeBenefitsInDepartment(session:BenefitsSession,context?:string|null):boolean {
 if(administrativeChecksBlocked(session.email||''))return false;
 if(session.role==='Administrator')return !context||Object.values(benefitsDepartments).includes(departmentName(context));
 const account=benefitsAccountDepartment(session);
 return !!account&&(!context||departmentName(context)===account);
}
export function isLaborBenefits(document:unknown):boolean{return (document as BenefitsDocument)?.administrativeRequest?.formType==='LABOR_BENEFITS_REQUEST'}
export function benefitsSealLabel(status:string):string{return ({accounting_review:'EN REVISIÓN',preparing_checks:'PREPARANDO',checks_ready:'LISTOS',checks_authorized:'CHEQUES AUTORIZADOS',cashier_received:'EN CAJA',paid:'PAGADO'} as Record<string,string>)[status]||'RECIBIDO'}
export function benefitsFilterMatches(document:unknown,filter:string):boolean{
 const {status}=document as BenefitsDocument;
 if(filter==='all')return true;
 if(filter==='pending')return ['pending','pending_administration','pending_cashier','correction_requested'].includes(status);
 if(filter==='received')return ['accounting_review','preparing_checks','checks_ready','checks_authorized','cashier_received'].includes(status);
 return status===filter;
}
export function benefitsStatusLabel(document:unknown):string{
 const item=document as BenefitsDocument;
 return item.benefitsWorkflow?.statusLabel||benefitsStatusNames[item.status]||'Pendiente de revisión';
}
export function benefitsBelongsToDepartment(row:unknown,department:string):boolean{
 const item=row as BenefitsDocument&{isOwner?:boolean;sharedWith?:{recipientDepartment?:string|null}[]};
 return item.recipientDepartment===department||item.department===department&&item.isOwner===true||!!item.sharedWith?.some(share=>share.recipientDepartment===department);
}
