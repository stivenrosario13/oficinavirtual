using System.Reflection;
using System.Text.Json;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Configuration;

var assembly=Assembly.Load("RegistroAgencias.SqlServer.V536");
var json=new JsonSerializerOptions(JsonSerializerDefaults.Web);
object Model(string name,object value)=>JsonSerializer.Deserialize(JsonSerializer.Serialize(value,json),assembly.GetType(name)!,json)!;
void Check(bool ok,string message){if(!ok)throw new Exception(message);Console.WriteLine("PASS "+message);}
object Actor(string id,string department,string role="Department")=>Model("DocumentActor",new{id,role,team="",name=id,login=id+"@example.test",assignedDepartment=department});
var hr=Actor("qa-hr","Recursos Humanos","HumanResources");
var accounting=Actor("qa-accounting","Contabilidad");
var admin=Actor("qa-administration","Administración","Administrative");
var cashier=Actor("qa-cashier","Caja");
var stranger=Actor("qa-stranger","Tecnología","Technology");
var warehouse=Actor("qa-warehouse","Almacén","Warehouse");
var globalAdmin=Model("DocumentActor",new{id="qa-global",role="Administrator",team="",name="QA Global",login="qa-global@example.test"});
var workflow=assembly.GetType("LaborBenefitsWorkflow")!;
bool CanCreate(object actor)=>(bool)workflow.GetMethod("CanCreate")!.Invoke(null,[actor])!;
Check(CanCreate(hr)&&CanCreate(admin)&&CanCreate(globalAdmin)&&!CanCreate(accounting)&&!CanCreate(cashier),"Human Resources and administrators can open a new check request");
const string master="Server=localhost;Database=master;Integrated Security=True;TrustServerCertificate=True;Connect Timeout=5";
var name="Codex_BenefitsWorkflow_QA_"+Guid.NewGuid().ToString("N");
await using var root=new SqlConnection(master);await root.OpenAsync();
async Task Exec(SqlConnection c,string sql){await using var cmd=new SqlCommand(sql,c);await cmd.ExecuteNonQueryAsync();}
await Exec(root,$"CREATE DATABASE [{name}]");
try{
 var cs=new SqlConnectionStringBuilder(master){InitialCatalog=name}.ConnectionString;
 await using var c=new SqlConnection(cs);await c.OpenAsync();
 await Exec(c,"CREATE TABLE dbo.institutional_files(id bigint IDENTITY PRIMARY KEY,owner_id nvarchar(80),department nvarchar(80),area nvarchar(30),channel nvarchar(30),metadata nvarchar(max),file_data varbinary(max));");
 var type=assembly.GetType("Database")!;
 var config=new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string,string?>{{"ConnectionStrings:DefaultConnection",cs+";User Id=qa-placeholder"}}).Build();
 var db=Activator.CreateInstance(type,config)!;
 var connections=(List<(string Value,string Mode)>)type.GetField("connections",BindingFlags.NonPublic|BindingFlags.Instance)!.GetValue(db)!;
 connections.Clear();connections.Add((cs,"local-qa"));
 foreach(var field in new[]{"institutionalSchemaReady","administrativeFolderSchemaReady"})type.GetField(field,BindingFlags.NonPublic|BindingFlags.Static)!.SetValue(null,true);
 async Task<string?> Action(long id,object actor,string action,string note="QA detalle y referencia",string? sealQr=null)=>await (Task<string?>)type.GetMethod("InstitutionalChange")!.Invoke(db,[id,actor,action,Model("InstitutionalAction",new{note,sealQr}),CancellationToken.None])!;
 async Task<object> Read(long id){await using var cmd=new SqlCommand("SELECT metadata FROM institutional_files WHERE id=@id",c);cmd.Parameters.AddWithValue("@id",id);return Model("InstitutionalFile",JsonDocument.Parse((string)(await cmd.ExecuteScalarAsync())!).RootElement);}
 string State(object doc)=>(string)doc.GetType().GetProperty("Status")!.GetValue(doc)!;
 bool Access(object doc,object actor)=>(bool)doc.GetType().GetMethod("Accessible")!.Invoke(doc,[actor])!;
 foreach(var origin in new[]{("qa-hr","Recursos Humanos",hr),("qa-administration","Administración",admin)}){
  var metadata=JsonSerializer.Serialize(new{area="communications",channel="requirements",department=origin.Item2,recipientDepartment="Contabilidad",ownerUserName=origin.Item1,ownerLogin=origin.Item1+"@example.test",ownerDisplayName=origin.Item1,status="pending",sentUtc=DateTime.UtcNow,administrativeRequest=new{number="SOL-ADM-QA-"+origin.Item1,assetType="OTRO",targetType="AGENCIA",targetName="Contabilidad",reason="Prestaciones QA",formType="LABOR_BENEFITS_REQUEST",formData=new{rows=new[]{new{beneficiaryName="Persona QA",amount="50000"}}}}},json);
  await using var insert=new SqlCommand("INSERT institutional_files(owner_id,department,area,channel,metadata,file_data) OUTPUT INSERTED.id VALUES(@owner,@dept,'communications','requirements',@json,0x01)",c);
  insert.Parameters.AddWithValue("@owner",origin.Item1);insert.Parameters.AddWithValue("@dept",origin.Item2);insert.Parameters.AddWithValue("@json",metadata);
  var id=Convert.ToInt64(await insert.ExecuteScalarAsync());
  Check(await Action(id,cashier,"benefits-paid")!=null,"Caja cannot skip receipt or preparation: "+origin.Item2);
  Check(await Action(id,admin,"approve")!=null,"generic approval cannot bypass workflow");
  Check(!Access(await Read(id),warehouse)&&!Access(await Read(id),globalAdmin),"Unrelated accounts cannot consult private check requests, including a global administrator");
  Check(await Action(id,globalAdmin,"benefits-receive")!=null,"Global role alone cannot act for Accounting");
  Check(await Action(id,accounting,"benefits-receive")==null,"Accounting receives either origin: "+origin.Item2);
  Check(await Action(id,accounting,"benefits-return","")!=null,"return requires a reason");
  Check(await Action(id,accounting,"benefits-return")==null,"Accounting returns to the actual requesting department");
  Check(await Action(id,stranger,"benefits-resubmit")!=null,"unrelated department cannot resubmit");
  Check(await Action(id,origin.Item3,"benefits-resubmit")==null,"original requester resubmits same folio");
  Check(await Action(id,accounting,"benefits-receive")==null,"Accounting starts a new review");
  Check(await Action(id,accounting,"benefits-send-administration")==null,"Accounting validates and routes to Administration");
  Check(Access(await Read(id),accounting),"Accounting keeps read access after forwarding");
  Check(await Action(id,accounting,"benefits-ready")!=null,"previous department cannot prepare checks");
  Check(await Action(id,admin,"benefits-receive")==null,"Administration accepts preparation");
  Check(await Action(id,admin,"benefits-send-cashier")!=null,"Administration cannot deliver unprepared checks");
  Check(await Action(id,admin,"benefits-ready","")!=null,"check preparation requires check details");
  Check(await Action(id,admin,"benefits-ready")==null,"Administration registers prepared checks");
  Check(await Action(id,admin,"benefits-send-cashier")!=null,"Prepared checks require authorization before being sent");
  Check(await Action(id,accounting,"benefits-authorize-checks")!=null,"Accounting cannot authorize on behalf of Administration");
  Check(await Action(id,admin,"benefits-authorize-checks")==null&&State(await Read(id))=="checks_authorized","Administration authorizes prepared checks");
  Check(await Action(id,admin,"benefits-send-cashier")==null,"Authorized checks route to Caja");
  Check(Access(await Read(id),admin)&&Access(await Read(id),accounting)&&!Access(await Read(id),stranger),"earlier departments retain consultation; unrelated department stays excluded");
  Check(await Action(id,cashier,"benefits-receive")!=null,"Caja requires the authorized QR");
  Check(await Action(id,cashier,"benefits-receive",sealQr:$"REAL-CHEQUES|{id+1}|SOL-ADM-QA-{origin.Item1}")!=null,"Caja rejects a QR for a different document");
  Check(await Action(id,cashier,"benefits-receive",sealQr:$"REAL-CHEQUES|{id}|SOL-ADM-QA-{origin.Item1}")==null,"Caja confirms physical check receipt with its QR");
  Check(await Action(id,cashier,"benefits-paid","")!=null,"payment requires a reference");
  var paid=await Task.WhenAll(Action(id,cashier,"benefits-paid"),Action(id,cashier,"benefits-paid"));
  Check(paid.Count(r=>r==null)==1,"concurrent payment confirmations commit once");
  var final=await Read(id);Check(State(final)=="paid","workflow finishes paid");
  using var saved=JsonDocument.Parse(JsonSerializer.Serialize(final,json));
  Check(saved.RootElement.GetProperty("history").GetArrayLength()==11,"only successful transitions enter immutable history");
  Check(saved.RootElement.GetProperty("administrativeRequest").GetProperty("number").GetString()=="SOL-ADM-QA-"+origin.Item1,"same original folio survives the entire route");
 }
}finally{SqlConnection.ClearAllPools();await Exec(root,$"ALTER DATABASE [{name}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;DROP DATABASE [{name}]");}
