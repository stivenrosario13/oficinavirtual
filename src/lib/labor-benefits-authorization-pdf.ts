import type {PDFPage, PDFFont, PDFImage, rgb as makeRgb} from 'pdf-lib';

type SealBox = {x:number; y:number; width:number; height:number};
type Stamp = {name:string; login:string; time:string; number:string};
type StampResources = {font:PDFFont; bold:PDFFont; brand:PDFImage; qr:PDFImage; rgb:typeof makeRgb};

/** Same visual hierarchy as the institutional warehouse authorization seal. */
export function drawBenefitsAuthorizationSeal(page:PDFPage,box:SealBox,stamp:Stamp,
  {font,bold,brand,qr,rgb}:StampResources) {
  const {x,y,width,height}=box;
  const green=rgb(.035,.48,.32),navy=rgb(.045,.13,.21),white=rgb(1,1,1);
  const fit=(value:string,size:number)=>{
    let text=value.replace(/[^\x20-\x7e\xa0-\xff]/g,'-');
    while(text.length>1&&font.widthOfTextAtSize(text,size)>width-75)text=text.slice(0,-1);
    return text;
  };

  page.drawRectangle({x,y,width,height,color:white,borderColor:green,borderWidth:2});
  page.drawRectangle({x:x+3,y:y+3,width:width-6,height:height-6,borderColor:green,borderWidth:.7});
  page.drawRectangle({x:x+5,y:y+height-32,width:width-10,height:25,color:rgb(.93,.99,.96)});
  page.drawImage(brand,{x:x+10,y:y+height-27,width:40,height:15});
  page.drawText('GRUPO TEJEDA',{x:x+56,y:y+height-18,size:10.5,font:bold,color:navy});
  page.drawText('CONTROL INSTITUCIONAL',{x:x+56,y:y+height-27,size:6.2,font:bold,color:green});
  const iconX=x+width-78,iconY=y+height-19;
  page.drawCircle({x:iconX,y:iconY,size:8,color:green});
  page.drawLine({start:{x:iconX-4,y:iconY},end:{x:iconX-1,y:iconY-3},thickness:2,color:white});
  page.drawLine({start:{x:iconX-1,y:iconY-3},end:{x:iconX+5,y:iconY+4},thickness:2,color:white});
  page.drawText('AUTORIZADO',{x:iconX+12,y:iconY-3,size:9,font:bold,color:green});
  page.drawLine({start:{x:x+8,y:y+height-38},end:{x:x+width-8,y:y+height-38},thickness:1.1,color:green});
  page.drawText(fit(stamp.name,8.5),{x:x+10,y:y+height-51,size:8.5,font:bold,color:navy});
  page.drawText(fit(stamp.login?stamp.login:'Entrega de cheques a Caja',7.2),{x:x+10,y:y+height-64,size:7.2,font,color:green});
  page.drawText(fit(`Fecha y hora: ${stamp.time}`,7.2),{x:x+10,y:y+height-77,size:7.2,font,color:green});
  page.drawText(fit(`Código: ${stamp.number}`,6.4),{x:x+10,y:y+7,size:6.4,font:bold,color:navy});
  page.drawImage(qr,{x:x+width-62,y:y+7,width:52,height:52});
}
