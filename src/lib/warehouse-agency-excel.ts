export const newAgencyFailure={department:'TECHNOLOGY',code:'NEW_AGENCY',label:'Agencia nueva (Tecnología)'};
export const warehouseAgencyTemplate='/plantilla-agencias-nuevas.xlsx';
export const warehouseAgencyBatchLimit=10000;

export type WarehouseBulkAgency={id:string;codigo:string;terminal:string;grupo:string};
export type WarehouseBulkArticle={productId:string;name:string;quantity:number};
type AgencyRow={agency:WarehouseBulkAgency;notes:string;rowNumber:number};

export async function parseWarehouseAgencyWorkbook(bytes:ArrayBuffer,agencies:WarehouseBulkAgency[],inventory:{productId:string;name:string}[]){
 const {Workbook}=await import('exceljs');
 const book=new Workbook();
 await book.xlsx.load(bytes);
 const agencySheet=book.getWorksheet('Agencias'),articleSheet=book.getWorksheet('Artículos');
 if(agencySheet?.getCell('B7').text!=='Código de agencia'||articleSheet?.getCell('B7').text!=='Código de artículo')
  throw new Error('Usa la plantilla de Agencias nuevas y conserva los encabezados de las hojas Agencias y Artículos.');

 const agencyCatalog=new Map<string,WarehouseBulkAgency[]>();
 for(const agency of agencies){
  const code=agency.codigo.trim();
  const matching=agencyCatalog.get(code)||[];
  matching.push(agency);
  agencyCatalog.set(code,matching);
 }
 const articlesById=new Map(inventory.map(article=>[article.productId.trim(),article]));
 const numericAliases=new Map<string,typeof inventory>();
 const unpad=(code:string)=>code.replace(/^0+(?=\d)/,'');
 for(const article of articlesById.values()){
  const code=article.productId.trim();
  if(!/^\d+$/.test(code))continue;
  const alias=unpad(code);
  const matches=numericAliases.get(alias)||[];
  matches.push(article);
  numericAliases.set(alias,matches);
 }
 const importedAgencies:AgencyRow[]=[],articles:WarehouseBulkArticle[]=[],errors:string[]=[];
 const articleSourceIds:string[]=[];
 let hiddenAgencyRows=0;
 const seenAgencies=new Set<string>(),seenArticles=new Set<string>();
 const failures=new Set(['agencia nueva (tecnologia)','agencia nueva tecnologia','agencia nueva','new_agency']);
 const clean=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
 agencySheet.eachRow((row,index)=>{
  if(index<8)return;
  const code=row.getCell(2).text.trim(),failure=row.getCell(3).text.trim(),notes=row.getCell(4).text.trim();
  if(!code&&!notes&&(!failure||failures.has(clean(failure))))return;
  if(row.hidden){hiddenAgencyRows++;return;}
  const candidates=agencyCatalog.get(code);
  if(!code||candidates?.length!==1)errors.push(`Agencias, fila ${index}. Indica un código de agencia único y válido.`);
  else if(seenAgencies.has(code))errors.push(`Agencias, fila ${index}. El código ${code} está repetido.`);
  else if(failure&&!failures.has(clean(failure)))errors.push(`Agencias, fila ${index}. La falla debe ser Agencia nueva (Tecnología).`);
  else if(notes.length>800)errors.push(`Agencias, fila ${index}. Reduce las observaciones a 800 caracteres.`);
  else{seenAgencies.add(code);importedAgencies.push({agency:candidates[0],notes,rowNumber:index});}
 });
 articleSheet.eachRow((row,index)=>{
  if(index<8)return;
  const code=row.getCell(2).text.trim(),label=row.getCell(3).text.trim(),units=row.getCell(4).text.trim();
  if(!code&&!label&&!units)return;
  const aliases=/^\d+$/.test(code)?numericAliases.get(unpad(code)):undefined;
  const article=articlesById.get(code)||(aliases?.length===1?aliases[0]:undefined);
  const quantity=Number(units);
  if(!article)errors.push(aliases&&aliases.length>1
   ?`Artículos, fila ${index}. El código ${code} coincide con varios artículos. Usa el código exacto del catálogo.`
   :`Artículos, fila ${index}. El código ${code||'(vacío)'} no está en el catálogo de Almacén.`);
  else if(seenArticles.has(article.productId))errors.push(`Artículos, fila ${index}. El código ${code} está repetido.`);
  else if(article.name.length>100||!/^\d+$/.test(units)||!Number.isSafeInteger(quantity)||quantity<1||quantity>10000)
   errors.push(`Artículos, fila ${index}. Revisa el nombre del catálogo y usa una cantidad entera entre 1 y 10,000.`);
  else{
   seenArticles.add(article.productId);
   articles.push({productId:article.productId,name:article.name,quantity});
   articleSourceIds.push(code);
  }
 });
 if(!importedAgencies.length)errors.push('Agrega al menos una agencia en una fila visible de la hoja Agencias.');
 if(importedAgencies.length>warehouseAgencyBatchLimit)errors.push('El Excel admite hasta 10,000 agencias por lote.');
 if(!articles.length||articles.length>30||articles.reduce((total,row)=>total+row.quantity,0)>10000)
  errors.push('Incluye de 1 a 30 artículos y un máximo de 10,000 unidades por agencia.');
 return {agencies:importedAgencies,articles,articleSourceIds,errors,hiddenAgencyRows};
}
