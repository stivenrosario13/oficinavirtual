const fs = require("node:fs");
let source = fs.readFileSync(0, "utf8");
function replace(before, after) {
  if (source.split(before).length !== 2) throw new Error("Unexpected workshop asset marker: " + before);
  source = source.replace(before, after);
}
if (process.argv[2].startsWith("WorkshopBoard-")) {
  replace('p=["SENT","RECEIVED",x,r.status', 'direct=d.some(t=>t.action==="DELIVER_AS_IS"),p=direct?["SENT","RECEIVED","DELIVERED"]:["SENT","RECEIVED",x,r.status');
  replace('children:[["Enviado","Recibido",d.some',
    'children:[direct?["Registrado","Recibido en Taller","Enviado directo a Almacén"][N]:["Enviado","Recibido",d.some');
  replace('"Destino del reparado"', '"Destino del equipo"');
  replace('t.action==="WAREHOUSE_RECEIVE"?"Recibido en Almacén e ingresado a inventario":t.action==="WORK"',
    't.action==="WAREHOUSE_RECEIVE"?"Recibido en Almacén":t.action==="DELIVER_AS_IS"?"Equipo operativo enviado directo a Almacén":t.action==="WORK"');
  replace('s==="DELIVER"?"DELIVERED":a.status', '(s==="DELIVER"||s==="DELIVER_AS_IS")?"DELIVERED":a.status');
  replace('A(s==="DELIVER"?"Equipo reparado enviado a Almacén."',
    'A(s==="DELIVER_AS_IS"?"Equipo operativo enviado. Pendiente de recepción en Almacén.":s==="DELIVER"?"Equipo reparado enviado a Almacén."');
  const repair = 'e.jsxs("button",{disabled:!!h,onClick:()=>void q(a,"REPAIR"),children:[e.jsx(re,{}),"Enviar a reparación"]})';
  replace('m==="RECEIVED"&&e.jsx(e.Fragment,{children:' + repair + '})',
    'm==="RECEIVED"&&e.jsxs(e.Fragment,{children:[a.canDeliverAsIs&&e.jsxs("button",{disabled:!!h,onClick:()=>{if(window.confirm(`¿Confirmas que el equipo ${a.equipmentType} · ${a.serialNumber} está operativo y se enviará directamente a Almacén?`))void q(a,"DELIVER_AS_IS")},children:[e.jsx(H,{}),"Enviar operativo a Almacén"]}),' + repair + ']})');
} else {
  replace('d=t.events.find(o=>o.action==="DELIVER")', 'd=t.events.find(o=>o.action==="DELIVER"||o.action==="DELIVER_AS_IS")');
  replace('!["DELIVER","WAREHOUSE_RECEIVE"].includes(o.action)', '!["DELIVER","DELIVER_AS_IS","WAREHOUSE_RECEIVE"].includes(o.action)');
  replace('_=t.status==="SENT"||t.status==="RECEIVED"?', '_=d?.action==="DELIVER_AS_IS"?"ENVÍO DIRECTO A ALMACÉN":t.status==="SENT"||t.status==="RECEIVED"?');
  replace('notes:[t.failureCause,t.notes,d&&(i!=null&&i.note)?', 'notes:[t.failureCause,t.notes,d?.action==="DELIVER_AS_IS"?d.note:d&&(i!=null&&i.note)?');
}
process.stdout.write(source);
