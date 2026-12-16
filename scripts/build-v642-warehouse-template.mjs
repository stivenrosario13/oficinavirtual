import fs from 'node:fs/promises';
import path from 'node:path';
import {Workbook,SpreadsheetFile} from '@oai/artifact-tool';

const [output,previewFolder]=process.argv.slice(2);
const workbook=Workbook.create();
const agencies=workbook.worksheets.add('Agencias');
const articles=workbook.worksheets.add('Artículos');
const font='Helvetica Neue';
const kit=[
 ['00300318','2Connect Pos 2C-Aio-06 15.6 Pc All In One Touch / Brandeado Real Raza',1],
 ['00300317','Scanner 2Connect 2C-Sclt1000b Omr / Brandeado Real Raza',1],
 ['00300294','Monitores 2Connect 32´´',2],
 ['00300265','Cpu Horizontal Hp Prodesk 400G7 Raza',1],
 ['00400017','Regleta 6 Salidas',2],
 ['00400211','Cable Hdmi',2],
 ['00300217','Cable Red 7P',2],
 ['00300268','Bases Para Tv Raza',2],
];

function header(sheet,title,description,detail,labels,widths,lastRow){
 sheet.showGridLines=false;
 sheet.freezePanes.freezeRows(7);
 const table=sheet.getRange(`B2:D${lastRow}`);
 table.format.font={name:font,size:10,color:'#153047'};
 table.format.verticalAlignment='center';
 sheet.getRange(`B8:D${lastRow}`).format.rowHeight=14;
 sheet.getRange('A:A').format.columnWidth=2.83203125;
 for(const [index,column] of ['B','C','D'].entries())sheet.getRange(`${column}:${column}`).format.columnWidth=widths[index];
 for(const row of [2,3,5,6])sheet.getRange(`B${row}:D${row}`).merge();
 sheet.getRange('B2').values=[[title]];
 sheet.getRange('B2:D2').format.font={name:font,size:14,bold:true,color:'#112B42'};
 sheet.getRange('B2:D2').format.borders={bottom:{style:'thin',color:'#5D829D'}};
 sheet.getRange('B2:D2').format.rowHeight=24;
 sheet.getRange('B3').values=[[sheet.name]];
 sheet.getRange('B3:D3').format.font={name:font,size:10,bold:true,color:'#375D75'};
 sheet.getRange('B5').values=[[description]];
 sheet.getRange('B6').values=[[detail]];
 sheet.getRange('B5:D6').format.fill='#EAF4F9';
 sheet.getRange('B5:D6').format.rowHeight=18;
 sheet.getRange('B7:D7').values=[labels];
 sheet.getRange('B7:D7').format.fill='#15334C';
 sheet.getRange('B7:D7').format.font={name:font,size:10,bold:true,color:'#FFFFFF'};
 sheet.getRange('B7:D7').format.rowHeight=20;
 sheet.getRange(`B8:B${lastRow}`).setNumberFormat('@');
}
header(agencies,'Solicitudes a Almacén para agencias nuevas',
 'Pega un código por fila, a partir de la fila 8. Cada agencia recibe el kit completo de Artículos.',
 'Hasta 10,000 agencias por archivo. Completa las observaciones si necesitas indicar algún detalle.',
 ['Código de agencia','Falla','Observaciones'],[22,31,63],10007);
agencies.getRange('C8:C10007').values=Array.from({length:10000},()=>['Agencia nueva (Tecnología)']);
agencies.getRange('C8:C10007').format.fill='#F0F5F8';
header(articles,'Artículos solicitados por agencia',
 'Origen del kit: solicitud SOL-ALM-20261202123637-6F3A de la agencia 632953.',
 'Estas cantidades se aplican a cada agencia incluida en el archivo. Escoge códigos del catálogo de Almacén.',
 ['Código de artículo','Artículo','Cantidad'],[22,87,14],15);
articles.getRange('B8:D15').values=kit;
articles.getRange('D8:D15').setNumberFormat('0');
for(const row of [9,11,13,15])articles.getRange(`B${row}:D${row}`).format.fill='#F0F5F8';
workbook.recalculate();
for(const [sheet,range] of [[agencies,'A1:D14'],[articles,'A1:D16']]){
 const check=await workbook.inspect({kind:'table',range:`'${sheet.name}'!${range}`,include:'values,formulas',tableMaxRows:16,tableMaxCols:4});
 console.log(check.ndjson);
 const image=await workbook.render({sheetName:sheet.name,range,scale:1.2,format:'png'});
 await fs.writeFile(path.join(previewFolder,`${sheet.name}.png`),Buffer.from(await image.arrayBuffer()));
}
await fs.mkdir(path.dirname(output),{recursive:true});
await (await SpreadsheetFile.exportXlsx(workbook)).save(output);
