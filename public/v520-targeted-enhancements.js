(function(){
  "use strict";
  var normalize=function(value){return String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();};
  var text=function(tag,className,value){var node=document.createElement(tag);if(className)node.className=className;node.textContent=value==null?"":String(value);return node;};
  function installSearch(){
    if(document.querySelector(".v520-header-search,.portal-global-search"))return;
    var header=document.querySelector(".site-header .site-header-inner,.site-header-inner,.site-header");if(!header)return;
    var box=document.createElement("label");box.className="v520-header-search";box.setAttribute("aria-label","Buscar en la Oficina Virtual");
    box.appendChild(text("span","","⌕"));var input=document.createElement("input");input.type="search";input.placeholder="Buscar en la Oficina Virtual...";input.setAttribute("aria-label","Buscar un módulo");box.appendChild(input);
    var results=document.createElement("div");results.className="v520-search-results";results.hidden=true;box.appendChild(results);
    var account=Array.from(header.children).find(function(child){return child.classList&&child.classList.contains("header-account");});if(account&&account.parentNode===header)header.insertBefore(box,account);else header.appendChild(box);
    var close=function(){results.hidden=true;results.replaceChildren();};
    var update=function(){var query=normalize(input.value);results.replaceChildren();if(!query){close();return;}var seen=new Set();var matches=Array.from(document.querySelectorAll("#portal-sidebar button,.portal-sidebar button")).filter(function(button){var label=(button.getAttribute("title")||button.textContent||"").trim();var key=normalize(label);if(!label||seen.has(key)||!key.includes(query))return false;seen.add(key);return true;}).slice(0,8);if(!matches.length){results.appendChild(text("div","v520-search-empty","No encontramos un módulo con ese nombre."));results.hidden=false;return;}matches.forEach(function(original){var button=document.createElement("button");button.type="button";button.appendChild(text("strong","",(original.getAttribute("title")||original.textContent||"").trim()));button.appendChild(text("small","","Abrir sección"));button.addEventListener("click",function(){original.click();input.value="";close();});results.appendChild(button);});results.hidden=false;};
    input.addEventListener("input",update);input.addEventListener("keydown",function(event){if(event.key==="Escape")close();if(event.key==="Enter"){event.preventDefault();var first=results.querySelector("button");if(first)first.click();}});document.addEventListener("click",function(event){if(!box.contains(event.target))close();});
  }
  var formatDate=function(value){if(!value)return"No registrado";var date=new Date(value);return Number.isNaN(date.getTime())?String(value):date.toLocaleString("es-DO",{timeZone:"America/Santo_Domingo"});};
  var valueOr=function(value,fallback){return value==null||String(value).trim()===""?fallback:String(value);};
  function detailArticle(label,value){var article=document.createElement("article");article.appendChild(text("small","",label));article.appendChild(text("p","",value));return article;}
  function traceArticle(row){var article=document.createElement("article");article.appendChild(text("small","","Responsables y trazabilidad"));var dl=document.createElement("dl");[["Supervisor",row.supervisor],["Técnico asignado",row.assignedTechnician||"Sin asignar"],["Resuelto por",row.resolvedBy||"No registrado"],["Detectado",formatDate(row.createdAt)],["Resuelto",formatDate(row.resolvedAt)],["Duración",row.resolutionMinutes==null?"No calculada":row.resolutionMinutes+" minutos"],["Evidencias",row.evidenceCount||0]].forEach(function(pair){var line=document.createElement("div");line.appendChild(text("dt","",pair[0]));line.appendChild(text("dd","",pair[1]));dl.appendChild(line);});article.appendChild(dl);return article;}
  function printFindings(rows,period){var win=window.open("","_blank","noopener,noreferrer");if(!win)return;var escape=function(value){return String(value||"").replace(/[&<>\"]/g,function(char){return({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"})[char];});var cards=rows.map(function(row){return '<article><h2>'+escape(row.agencyCode+' · '+row.agency+' — '+row.title)+'</h2><p><b>Grupo:</b> '+escape(row.group)+' · <b>Estado:</b> '+escape(row.status)+' · <b>Prioridad:</b> '+escape(row.priority)+'</p><h3>Hallazgo detectado</h3><p>'+escape(valueOr(row.detail,"Sin descripción adicional."))+'</p><h3>Diagnóstico técnico</h3><p>'+escape(valueOr(row.diagnosis,"Aún no registrado."))+'</p><h3>Solución aplicada</h3><p>'+escape(valueOr(row.solution,"Aún no registrada."))+'</p><h3>Verificación final</h3><p>'+escape(valueOr(row.verification,"Aún no registrada."))+'</p><h3>Recomendaciones</h3><p>'+escape(valueOr(row.recommendations,"Sin recomendaciones adicionales."))+'</p><p><b>Supervisor:</b> '+escape(row.supervisor)+' · <b>Técnico:</b> '+escape(row.assignedTechnician||"Sin asignar")+' · <b>Resuelto por:</b> '+escape(row.resolvedBy||"No registrado")+'</p><p><b>Detectado:</b> '+escape(formatDate(row.createdAt))+' · <b>Resuelto:</b> '+escape(formatDate(row.resolvedAt))+' · <b>Evidencias:</b> '+escape(row.evidenceCount||0)+'</p></article>';}).join("");win.document.write('<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Hallazgos automáticos</title><style>body{font:12px Arial;color:#142a3a;margin:28px}header{border-bottom:2px solid #087da2;margin-bottom:18px}article{break-inside:avoid;border:1px solid #b8ccd7;border-radius:8px;padding:14px;margin:0 0 14px}h1{margin:0 0 5px}h2{font-size:15px;color:#075d7b}h3{font-size:10px;text-transform:uppercase;color:#0a7897;margin:12px 0 3px}p{line-height:1.5;white-space:pre-wrap}@media print{button{display:none}}</style></head><body><header><h1>Hallazgos automáticos · detalle completo</h1><p>'+escape(period)+'</p><button onclick="print()">Imprimir / Guardar PDF</button></header>'+cards+'</body></html>');win.document.close();}
  }
  printFindings=function(rows,period){
    var win=window.open("","_blank");if(!win)return;
    var doc=win.document;doc.open();doc.write('<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Hallazgos automáticos</title><style>body{font:12px Arial;color:#142a3a;margin:28px}header{border-bottom:2px solid #087da2;margin-bottom:18px}article{break-inside:avoid;border:1px solid #b8ccd7;border-radius:8px;padding:14px;margin-bottom:14px}h2{font-size:15px;color:#075d7b}h3{font-size:10px;text-transform:uppercase;color:#0a7897;margin:12px 0 3px}p{line-height:1.5;white-space:pre-wrap}@media print{button{display:none}}</style></head><body></body></html>');doc.close();
    var header=doc.createElement("header");header.appendChild(doc.createElement("h1")).textContent="Hallazgos automáticos · detalle completo";header.appendChild(doc.createElement("p")).textContent=period;var button=doc.createElement("button");button.textContent="Imprimir / Guardar PDF";button.onclick=function(){win.print();};header.appendChild(button);doc.body.appendChild(header);
    rows.forEach(function(row){var card=doc.createElement("article");card.appendChild(doc.createElement("h2")).textContent=valueOr(row.agencyCode,"—")+" · "+valueOr(row.agency,"Agencia")+" — "+valueOr(row.title,"Hallazgo automático");[["Hallazgo detectado",row.detail],["Diagnóstico técnico",row.diagnosis],["Solución aplicada",row.solution],["Verificación final",row.verification],["Recomendaciones",row.recommendations]].forEach(function(pair){card.appendChild(doc.createElement("h3")).textContent=pair[0];card.appendChild(doc.createElement("p")).textContent=valueOr(pair[1],"No registrado.");});card.appendChild(doc.createElement("p")).textContent="Supervisor: "+valueOr(row.supervisor,"No registrado")+" · Técnico: "+valueOr(row.assignedTechnician,"Sin asignar")+" · Resuelto por: "+valueOr(row.resolvedBy,"No registrado")+" · Evidencias: "+Number(row.evidenceCount||0);doc.body.appendChild(card);});
  };
  function renderReportDetails(host,report){
    var old=host.querySelector(".v520-finding-details");if(old)old.remove();var rows=Array.isArray(report.findingDetails)?report.findingDetails:[];var section=document.createElement("section");section.className="v520-finding-details";
    var heading=document.createElement("header"),copy=document.createElement("div");copy.appendChild(text("small","","HALLAZGOS AUTOMÁTICOS · DETALLE COMPLETO"));copy.appendChild(text("h3","","Diagnósticos, soluciones y trazabilidad"));copy.appendChild(text("p","","Cada hallazgo conserva lo detectado, diagnóstico, solución, verificación, recomendaciones, responsables, fechas y evidencias."));heading.appendChild(copy);var print=document.createElement("button");print.type="button";print.textContent="Imprimir / Guardar PDF";print.disabled=!rows.length;print.addEventListener("click",function(){printFindings(rows,"Período consultado: "+formatDate(report.fromUtc)+" — "+formatDate(report.toUtc));});heading.appendChild(print);section.appendChild(heading);
    var summary=document.createElement("div");summary.className="v520-finding-summary";var resolved=rows.filter(function(row){return ["RESOLVED","CLOSED"].includes(row.status);}).length;var evidence=rows.reduce(function(total,row){return total+Number(row.evidenceCount||0);},0);[[rows.length,"Hallazgos detallados"],[resolved,"Solucionados"],[rows.length-resolved,"Pendientes"],[evidence,"Evidencias vinculadas"]].forEach(function(item){var card=document.createElement("article");card.appendChild(text("strong","",item[0]));card.appendChild(text("span","",item[1]));summary.appendChild(card);});section.appendChild(summary);
    if(!rows.length)section.appendChild(text("p","v520-finding-empty","No hay hallazgos automáticos en el período seleccionado."));else{var list=document.createElement("div");list.className="v520-finding-list";rows.forEach(function(row){var details=document.createElement("details"),title=document.createElement("summary"),identity=document.createElement("span");identity.appendChild(text("strong","",valueOr(row.agencyCode,"—")+" · "+valueOr(row.agency,"Agencia")));identity.appendChild(text("small","",valueOr(row.group,"Sin grupo")+" · "+valueOr(row.department,"Sin departamento")));title.appendChild(identity);title.appendChild(text("span","v520-finding-badge",valueOr(row.priority,"MEDIUM")));title.appendChild(text("span","v520-finding-badge",valueOr(row.status,"OPEN")));title.appendChild(text("b","",valueOr(row.title,"Hallazgo automático")));details.appendChild(title);var grid=document.createElement("div");grid.className="v520-finding-grid";grid.appendChild(detailArticle("Hallazgo detectado",valueOr(row.detail,"Sin descripción adicional.")));grid.appendChild(detailArticle("Diagnóstico técnico",valueOr(row.diagnosis,"Aún no se ha registrado un diagnóstico.")));grid.appendChild(detailArticle("Trabajo y solución aplicada",valueOr(row.solution,"Aún no se ha registrado una solución.")));grid.appendChild(detailArticle("Verificación final",valueOr(row.verification,"Aún no se ha registrado la verificación.")));grid.appendChild(detailArticle("Recomendaciones",valueOr(row.recommendations,"Sin recomendaciones adicionales.")));grid.appendChild(detailArticle("Ubicación",valueOr(row.address,valueOr(row.agencyCode,"—")+" · "+valueOr(row.agency,"Agencia"))));grid.appendChild(traceArticle(row));details.appendChild(grid);list.appendChild(details);});section.appendChild(list);}host.appendChild(section);
  }
  function downloadFindingsPdf(rows,period){
    if(!window.V520FindingsPdf)throw new Error("El generador institucional de PDF no está disponible.");
    window.V520FindingsPdf.download(rows,period);
  }
  var baseRenderReportDetails=renderReportDetails;
  renderReportDetails=function(host,report){baseRenderReportDetails(host,report);var rows=(Array.isArray(report.findingDetails)?report.findingDetails:[]).map(function(row){return window.V520FindingsPdf&&window.V520FindingsPdf.enrich?window.V520FindingsPdf.enrich(row):row;}),cards=host.querySelectorAll(".v520-finding-list details");cards.forEach(function(card,index){var row=rows[index],grid=card.querySelector(".v520-finding-grid");if(!row||!grid)return;grid.insertBefore(detailArticle("Por qué se creó automáticamente",valueOr(row.triggerReason,"La respuesta registrada activó una regla de incumplimiento.")),grid.firstChild);grid.insertBefore(detailArticle("Respuesta registrada en Auditoría de campo",valueOr(row.sourceAnswer,"Respuesta no disponible.")),grid.firstChild);grid.insertBefore(detailArticle("Pregunta de Auditoría de campo",valueOr(row.sourceQuestion,"Pregunta no identificada.")),grid.firstChild);});var button=host.querySelector(".v520-finding-details>header button");if(button){button.textContent="Descargar PDF detallado";button.onclick=function(event){event.preventDefault();event.stopImmediatePropagation();downloadFindingsPdf(rows,"Período consultado: "+formatDate(report.fromUtc)+" — "+formatDate(report.toUtc));};}};
  var renderWithPdfButton=renderReportDetails;
  renderReportDetails=function(host,report){renderWithPdfButton(host,report);var button=host.querySelector(".v520-finding-details>header button");if(!button)return;var clean=button.cloneNode(true);button.replaceWith(clean);clean.textContent="Descargar PDF detallado";clean.addEventListener("click",function(){downloadFindingsPdf(Array.isArray(report.findingDetails)?report.findingDetails:[],"Período consultado: "+formatDate(report.fromUtc)+" — "+formatDate(report.toUtc));});};
  var report=undefined;
  function installFindingDisclosure(){
    var toolbar=document.querySelector(".executive-reports > .executive-date-toolbar");
    if(!toolbar){if(report&&report.request)report.request.abort();report=undefined;return;}
    if(report&&report.toolbar===toolbar&&report.panel.isConnected)return;
    if(report&&report.request)report.request.abort();
    var panel=text("section","executive-findings-disclosure v520-finding-disclosure");
    panel.setAttribute("aria-label","Diagnósticos, soluciones y trazabilidad");
    var toggle=text("button","executive-findings-toggle");
    toggle.type="button";
    toggle.setAttribute("aria-expanded","false");
    toggle.setAttribute("aria-controls","v520-finding-body");
    toggle.appendChild(text("span","","Diagnósticos, soluciones y trazabilidad"));
    var action=toggle.appendChild(text("small","","Expandir"));
    var body=text("div","v520-finding-body");
    body.id="v520-finding-body";
    body.hidden=true;
    panel.append(toggle,body);
    toolbar.insertAdjacentElement("afterend",panel);
    var view={toolbar:toolbar,panel:panel,body:body,request:null};
    report=view;
    toggle.addEventListener("click",function(){
      var expanded=toggle.getAttribute("aria-expanded")==="true";
      toggle.setAttribute("aria-expanded",String(!expanded));
      action.textContent=expanded?"Expandir":"Ocultar";
      body.hidden=expanded;
      if(expanded){
        if(view.request)view.request.abort();
        body.replaceChildren();
      }else{
        loadFindingDetails(view);
      }
    });
  }
  async function loadFindingDetails(view){
    if(view.body.hidden||!view.panel.isConnected)return;
    if(view.request)view.request.abort();
    var request=new AbortController();
    view.request=request;
    var message=text("p","v520-finding-empty","Cargando hallazgos…");
    message.setAttribute("role","status");
    view.body.replaceChildren(message);
    try{
      var dates=view.toolbar.querySelectorAll('input[type="date"]'),params=new URLSearchParams();
      if(dates[0]&&dates[0].value)params.set("from",dates[0].value);
      if(dates[1]&&dates[1].value)params.set("to",dates[1].value);
      var response=await fetch("/api/executive-report"+(params.size?"?"+params.toString():""),{credentials:"same-origin",cache:"no-store",signal:request.signal});
      var data=await response.json();
      if(!response.ok)throw new Error(data.error||"No se pudo cargar el detalle de hallazgos.");
      if(request.signal.aborted||!view.panel.isConnected||view.body.hidden)return;
      view.body.replaceChildren();
      renderReportDetails(view.body,data);
    }catch(error){
      if(!request.signal.aborted&&view.panel.isConnected&&!view.body.hidden)message.textContent=error.message||"No se pudo cargar el detalle de hallazgos.";
    }finally{
      if(view.request===request)view.request=null;
    }
  }
  document.addEventListener("click",function(event){
    if(report&&event.target.closest(".executive-date-toolbar button")){
      var view=report;
      setTimeout(function(){if(report===view)loadFindingDetails(view);},500);
    }
  });
  var observer=new MutationObserver(function(){installSearch();installFindingDisclosure();});
  observer.observe(document.documentElement,{childList:true,subtree:true});
  installSearch();
  installFindingDisclosure();
})();
