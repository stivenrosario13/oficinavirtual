import type {PDFPage, rgb as makeRgb} from 'pdf-lib';

type Seal = {name: string; login: string; at: string};
export type IncidentSealDesign = {status: 'received' | 'approved' | 'rejected'; label: string; actor: string; detail: string; time: string};

export function drawIncidentDecisionSeals(page: PDFPage, data: Record<string,unknown> | undefined,
  reserved: {x:number; y:number; width:number; height:number} | null,
  rgb: typeof makeRgb, status: string,
  drawSeal: (page: PDFPage,x:number,y:number,width:number,height:number,design: IncidentSealDesign) => void) {
  const review = data?.incidentReviewSeal as Seal | undefined;
  const final = data?.incidentFinalSeal as Seal | undefined;
  if (!reserved || !review?.name || !review.at) return false;
  const margin = 34;
  const gutter = 14;
  const width = (page.getWidth() - margin * 2 - gutter) / 2;
  const {y,height} = reserved;
  page.drawRectangle({x:Math.min(margin,reserved.x)-1,y:y-1,width:page.getWidth()-margin*2+2,height:height+2,color:rgb(1,1,1)});
  const details = (seal: Seal) => ({
    actor: seal.name,
    detail: `Usuario: ${seal.login}`,
    time: new Date(seal.at).toLocaleString('es-DO',{timeZone:'America/Santo_Domingo'}),
  });
  drawSeal(page,margin,y,width,height,{status:'received',label:'REVISADO',...details(review)});
  const finalX = margin+width+gutter;
  if (final?.name && final.at) {
    const rejected = status === 'rejected';
    drawSeal(page,finalX,y,width,height,{status:rejected?'rejected':'approved',label:rejected?'RECHAZADO':'AUTORIZADO',...details(final)});
  } else {
    page.drawRectangle({x:finalX,y,width,height,borderColor:rgb(.75,.81,.85),borderWidth:.7});
    page.drawText('AUTORIZACIÓN FINAL PENDIENTE',{x:finalX+10,y:y+height/2,size:8,color:rgb(.35,.44,.50)});
  }
  return true;
}
