using System.Reflection;
using System.Text.Json.Nodes;

var assemblyPath=args.Length==1?Path.GetFullPath(args[0]):Directory.GetFiles(AppContext.BaseDirectory,"RegistroAgencias.SqlServer.V*.dll").OrderByDescending(File.GetLastWriteTimeUtc).First();
var assembly=Assembly.LoadFrom(assemblyPath);
var actorType=assembly.GetType("DocumentActor")??throw new Exception("DocumentActor no disponible");
var profiles=assembly.GetType("AdministrativeProfiles")??throw new Exception("AdministrativeProfiles no disponible");
var manage=profiles.GetMethod("CanManageIncidentReports",BindingFlags.Static|BindingFlags.Public|BindingFlags.NonPublic)??throw new Exception("CanManageIncidentReports no disponible: "+string.Join(',',profiles.GetMethods(BindingFlags.Static|BindingFlags.Public|BindingFlags.NonPublic).Select(method=>method.Name)));
var decide=profiles.GetMethod("CanDecideIncidentTickets",BindingFlags.Static|BindingFlags.Public|BindingFlags.NonPublic)??throw new Exception("CanDecideIncidentTickets no disponible");
object Actor(string role,string name,string login)=>Activator.CreateInstance(actorType,["qa-id",role,"CALL_CENTER",name,login,null,null,false,false,false])!;
void Check(bool condition,string message){if(!condition)throw new Exception(message);Console.WriteLine("PASS "+message);}

foreach(var actor in new[]{
    Actor("Technology","Lucianny González","cuenta-legada@empresa.local"),
    Actor("Technology","Lucianny Gonzales","lucianny.gonzales@grupotejeda.local"),
    Actor("Technology","Yessica Mercedes","cuenta-yessica@empresa.local"),
    Actor("Administrator","Administrador principal","admin@local.com")})
{
    Check((bool)manage.Invoke(null,[actor])!,"operadora reconocida como administradora de incidentes");
    Check((bool)decide.Invoke(null,[actor])!,"operadora puede recibir y decidir incidentes");
}
var supervisor=Actor("GroupAdministrator","Steven Supervisor","steven@empresa.local");
Check(!(bool)decide.Invoke(null,[supervisor])!,"supervisor no puede autorizar incidentes");
var fileType=assembly.GetType("InstitutionalFile")!;
var requestType=assembly.GetType("AdministrativeRequestInfo")!;
var file=Activator.CreateInstance(fileType)!;
void SetFile(string key,object? value)=>fileType.GetProperty(key)!.SetValue(file,value);
bool Allows(string method,object actor)=>(bool)fileType.GetMethod(method)!.Invoke(file,[actor])!;
SetFile("Area","communications");
SetFile("Channel","requirements");
SetFile("Status","pending");
SetFile("OwnerUserName","other-supervisor");
SetFile("RecipientUserName","qa-id");
foreach (var form in new[]{"MODEM","FLEET","CONTRACT_REQUEST","CONTRACT_RENEWAL","INCIDENT_REPORT"})
{
    SetFile("AdministrativeRequest",Activator.CreateInstance(requestType,["QA",form=="FLEET"?"FLOTA":form,"AGENCY","QA",null,null,null,form,null]));
    SetFile("OwnerUserName","other-supervisor");
    Check(!Allows("Accessible",supervisor)&&!Allows("AccessibleForChanges",supervisor),$"supervisor no accede al formulario ajeno {form}");
    SetFile("OwnerUserName"," QA-ID ");
    bool supervisorCanAccess = form == "INCIDENT_REPORT";
    Check(Allows("Accessible",supervisor)==supervisorCanAccess&&Allows("AccessibleForChanges",supervisor)==supervisorCanAccess,$"el acceso del supervisor a su formulario {form} coincide con la restricción de incidentes");
    SetFile("OwnerUserName","other-supervisor");
    Check(Allows("Accessible",Actor("Administrator","Admin","admin@local.com")),$"administración conserva acceso autorizado a {form}");
}
SetFile("AdministrativeRequest",null);
Check(Allows("Accessible",supervisor),"la restricción conserva las comunicaciones dirigidas al supervisor");
var grantAction=profiles.GetMethod("IncidentGrantAction")!;
foreach (var login in new[]{"eddi.bono@grupotejeda.local","joel.vizcaino@grupotejeda.local"})
{
    Check((bool)decide.Invoke(null,[Actor("Technology","QA",login)])!,login+" puede decidir incidentes");
    Check((string?)grantAction.Invoke(null,["/api/institutional-documents/12/incident-tickets/decision","POST",login])=="decision",login+" tiene acceso a la decisión final");
    Check(grantAction.Invoke(null,["/api/institutional-documents/12/actions/receive","POST",login]) is null,"el autorizador final no recibe el informe");
    Check(grantAction.Invoke(null,["/api/institutional-documents/12/actions/approve","POST",login]) is null,"la aprobación documental general conserva su propio permiso");
}
foreach (var login in new[]{"joel.vizcaino","eddi.bono@example.test","usuario@grupotejeda.local"})
    Check(!(bool)decide.Invoke(null,[Actor("Technology","QA",login)])!,"sin permiso para "+login);

var workflow=assembly.GetType("IncidentDecisionWorkflow")!;
var apply=workflow.GetMethod("Apply")!;
var inputType=assembly.GetType("IncidentTicketDecisionInput")!;
var data=JsonNode.Parse("""{"rows":[{"ticketCode":"A"},{"ticketCode":"B"}]}""")!.AsObject();
var first=Actor("Technology","Yessica Mercedes","yesica.mercedes@grupotejeda.local");
var second=Actor("Technology","Joel Vizcaíno","joel.vizcaino@grupotejeda.local");
(string? Error,string? FinalStatus) Submit(object actor,int index,string status,int stage,decimal? amount=null,string? note=null)
{
    object?[] args=[data,actor,Activator.CreateInstance(inputType,[index,status,note,amount,stage]),DateTime.UtcNow,null];
    var error=(string?)apply.Invoke(null,args);
    return (error,(string?)args[4]);
}
Check(Submit(second,0,"APPROVED",2).Error!=null,"la autorización requiere el sello de revisión");
Check(Submit(first,0,"APPROVED",1,125m)==(null,null),"la primera revisión conserva el monto y no autoriza");
Check(Submit(second,0,"APPROVED",2).Error!=null,"el sello espera la revisión de todo el informe");
Check(Submit(first,1,"REJECTED",1,note:"Duplicado")== (null,null),"el último ticket genera el sello de revisión");
Check(data["incidentReviewSeal"]?["name"]?.GetValue<string>()=="Yessica Mercedes","el primer sello identifica a la revisora");
Check(Submit(first,0,"APPROVED",2).Error!=null,"la revisión no se puede autoautorizar");
Check(Submit(second,1,"APPROVED",2).Error!=null,"no se puede autorizar una compensación rechazada en revisión");
Check(Submit(second,0,"APPROVED",2,999m)==(null,null),"la autorización parcial conserva el informe abierto");
Check(data["rows"]?[0]?["approvedAmount"]?.GetValue<decimal>()==125m,"la autorización conserva el monto revisado");
Check(Submit(second,1,"REJECTED",2,note:"Duplicado")==(null,"approved"),"la última decisión cierra el informe");
Check(data["incidentFinalSeal"]?["name"]?.GetValue<string>()=="Joel Vizcaíno","el segundo sello identifica al autorizador final");
Check(Submit(second,0,"APPROVED",2).Error!=null,"una decisión final no se puede repetir");
