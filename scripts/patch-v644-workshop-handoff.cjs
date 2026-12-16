const fs = require('node:fs');
const ts = require('typescript');
const name = process.argv[2];
let source = fs.readFileSync(0, 'utf8');

function replace(before, after) {
  if (source.split(before).length !== 2) throw new Error('Unexpected release marker in ' + name + ': ' + before);
  source = source.replace(before, () => after);
}

const shipment = 'const wasSent=item=>item.events.some(event=>event.action==="DELIVER"||event.action==="DELIVER_AS_IS");'
  + 'const wasReceived=item=>item.events.some(event=>event.action==="WAREHOUSE_RECEIVE");'
  + 'const pendingReceipt=item=>item.status==="DELIVERED"&&wasSent(item)&&!wasReceived(item);';

if (name.startsWith('index-')) {
  replace('vt&&u.jsxs(u.Fragment,{children:[u.jsxs("button",{type:"button",className:b==="warehouse"',
    'kt&&u.jsxs("button",{type:"button",className:b==="warehouse"');
  replace('children:"Almacén central"})]}),u.jsxs("button",{type:"button",className:b==="warehouseQueue"',
    'children:"Almacén central"})]}),vt&&u.jsxs("button",{type:"button",className:b==="warehouseQueue"');
  replace('"aria-label":"Actualización automática activa"})]})]}),!Ot', '"aria-label":"Actualización automática activa"})]}),!Ot');
} else if (name.startsWith('WorkshopWarehouseRequests-')) {
  replace('function M({department:', shipment + 'function M({department:');
  replace('s.events.some(r=>r.action==="DELIVER")&&', 's.status==="DELIVERED"&&wasSent(s)&&');
  replace('const c=s=>i.filter(r=>s==="all"||(s==="pending"?r.pendingWarehouse:!r.pendingWarehouse)).length,f=i.filter(s=>(t==="all"||(t==="pending"?s.pendingWarehouse:!s.pendingWarehouse))&&',
    'const matches=(stage,item)=>stage==="all"||(stage==="pending"?pendingReceipt(item):wasReceived(item)),c=s=>i.filter(r=>matches(s,r)).length,f=i.filter(s=>matches(t,s)&&');
  replace('ALMACÉN · RECEPCIÓN DE EQUIPOS REPARADOS', 'ALMACÉN · RECEPCIÓN DE EQUIPOS DE TALLER');
  replace('Equipos enviados por Taller, separados de las solicitudes de los departamentos.', 'Los equipos permanecen pendientes hasta que Almacén confirme que los recibió físicamente.');
  replace('s.events.find(p=>p.action==="DELIVER")', 's.events.find(p=>p.action==="DELIVER"||p.action==="DELIVER_AS_IS")');
  replace('s.pendingWarehouse?"Pendiente de recibir":"Recibido en Almacén"', 'h?"Recibido en Almacén":"Pendiente de recibir"');
  replace('s.pendingWarehouse?"ENVIADO POR TALLER":"RECIBIDO EN ALMACÉN"', 'h?"RECIBIDO EN ALMACÉN":"ENVIADO POR TALLER"');
  replace('s.pendingWarehouse?"Consultar QR y recibir":"Consultar etapa"', 'h?"Consultar etapa":"Consultar QR y recibir"');
} else {
  const review = 'const awaitingDispatch=item=>item.status==="RECEIVED"&&item.events.some(event=>event.action==="MARK_CONDITION");'
    + 'const reviewStarted=item=>item.status==="RECEIVED"&&!awaitingDispatch(item)&&item.events.some(event=>event.action==="START_REVIEW");';
  replace('function wasReviewed(item){return [', shipment + review + 'function wasReviewed(item){return awaitingDispatch(item)||[');
  replace('r.pendingWarehouse?"Almacén · pendiente de recibir":r.events.some(t=>t.action==="WAREHOUSE_RECEIVE")?"Recibido en Almacén":Y[r.status]',
    'wasReceived(r)?"Recibido en Almacén":pendingReceipt(r)?"Almacén · pendiente de recibir":awaitingDispatch(r)?"En condiciones · pendiente de envío":reviewStarted(r)?"Equipos en revisión":Y[r.status]');
  replace('t.action==="WAREHOUSE_RECEIVE"?"Recibido en Almacén":t.action==="DELIVER_AS_IS"',
    't.action==="START_REVIEW"?"Revisión iniciada en Taller":t.action==="MARK_CONDITION"?"Equipo revisado y en condiciones":t.action==="WAREHOUSE_RECEIVE"?"Recibido en Almacén":t.action==="DELIVER_AS_IS"');
  replace('"Enviado directo a Almacén"', '"Enviado a Almacén"');
  replace('"Equipo operativo enviado directo a Almacén"', '"Equipo operativo enviado a Almacén"');
  replace('ae=J.filter(a=>(m==="REVIEWED"?wasReviewed(a):a.status===m)&&',
    'matchesStage=(item,stage)=>stage==="IN_REVIEW"?reviewStarted(item):stage==="REVIEWED"?wasReviewed(item):item.status===stage&&!(t&&stage==="RECEIVED"&&(reviewStarted(item)||awaitingDispatch(item))),stageLabel=stage=>stage==="IN_REVIEW"?"Equipos en revisión":stage==="REVIEWED"?"Equipos revisados":Y[stage],ae=J.filter(a=>matchesStage(a,m)&&');
  replace('b(t&&s==="DELIVER_AS_IS"?"REVIEWED":Q),A(s==="DELIVER_AS_IS"',
    'b(s==="START_REVIEW"?"IN_REVIEW":s==="MARK_CONDITION"||t&&s==="DELIVER_AS_IS"?"REVIEWED":Q),A(s==="START_REVIEW"?"Revisión registrada en Taller.":s==="MARK_CONDITION"?"Equipo en condiciones. Disponible para enviar a Almacén.":s==="DELIVER_AS_IS"');
  replace('[...(t?["REVIEWED"]:[]),...te.filter(a=>a!=="REPLACEMENT"||J.some(s=>s.status==="REPLACEMENT"))].map',
    'te.filter(a=>a!=="REPLACEMENT"||J.some(s=>s.status==="REPLACEMENT")).flatMap(a=>t&&a==="RECEIVED"?[a,"IN_REVIEW","REVIEWED"]:[a]).map');
  replace('a==="REVIEWED"?"Equipos revisados":Y[a],e.jsx("b",{children:J.filter(s=>a==="REVIEWED"?wasReviewed(s):s.status===a).length})',
    'stageLabel(a),e.jsx("b",{children:J.filter(s=>matchesStage(s,a)).length})');
  replace('children:m==="REVIEWED"?"Equipos revisados":Y[m]', 'children:stageLabel(m)');
  replace('children:a.pendingWarehouse?"Pendiente de recibir en Almacén":a.events.some(event=>event.action==="WAREHOUSE_RECEIVE")?"Recibido en Almacén":Y[a.status]',
    'children:wasReceived(a)?"Recibido en Almacén":pendingReceipt(a)?"Pendiente de recibir en Almacén":awaitingDispatch(a)?"En condiciones · pendiente de envío":Y[a.status]');
  const markBefore = 'm==="RECEIVED"&&e.jsxs(e.Fragment,{children:[a.canDeliverAsIs&&e.jsxs("button",{disabled:!!h,onClick:()=>{if(window.confirm(`¿Confirmas que el equipo ${a.equipmentType} · ${a.serialNumber} está operativo y se enviará directamente a Almacén?`))void q(a,"DELIVER_AS_IS")},children:[e.jsx(H,{}),"Marcar en condiciones y enviar a Almacén"]}),';
  replace(markBefore,
    't&&m==="RECEIVED"&&e.jsxs("button",{disabled:!!h,onClick:()=>void q(a,"START_REVIEW"),children:[e.jsx(ie,{}),"Iniciar revisión"]}),'
    + 'm==="REVIEWED"&&awaitingDispatch(a)&&a.canDeliverAsIs&&e.jsxs("button",{disabled:!!h,onClick:()=>{if(window.confirm(`¿Enviar a Almacén el equipo ${a.equipmentType} · ${a.serialNumber}?`))void q(a,"DELIVER_AS_IS")},children:[e.jsx(Z,{}),"Enviar a Almacén"]}),'
    + '(m==="RECEIVED"||m==="IN_REVIEW")&&e.jsxs(e.Fragment,{children:[m==="IN_REVIEW"&&a.canDeliverAsIs&&e.jsxs("button",{disabled:!!h,onClick:()=>void q(a,"MARK_CONDITION"),children:[e.jsx(H,{}),"Marcar en condiciones"]}),');
  replace('(m==="RECEIVED"||m==="REPAIR")&&', '(m==="RECEIVED"||m==="IN_REVIEW"||m==="REPAIR")&&');
  replace('["RECEIVED","REPAIR","REPLACEMENT","PART_REPLACEMENT"].includes(m)', '["RECEIVED","IN_REVIEW","REPAIR","REPLACEMENT","PART_REPLACEMENT"].includes(m)');
}

const diagnostics = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS).parseDiagnostics;
if (diagnostics.length) throw new Error(diagnostics.map(item => item.messageText).join('\n'));
process.stdout.write(source);
