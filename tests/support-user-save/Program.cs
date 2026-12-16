using Microsoft.Data.SqlClient;
using Microsoft.AspNetCore.Http;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Security.Claims;
using System.Text.Json;

var api=Assembly.LoadFrom(Directory.GetFiles(AppContext.BaseDirectory,"RegistroAgencias.SqlServer.V*.dll").OrderByDescending(File.GetLastWriteTimeUtc).First());
const BindingFlags all=BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Static|BindingFlags.Instance;
var dbType=api.GetType("Database")!;var createType=api.GetType("AdminUserCreate")!;var updateType=api.GetType("AdminUserUpdate")!;
var createHandler=api.GetTypes().SelectMany(t=>t.GetMethods(all)).Single(m=>m.Name.Contains("b__")&&m.GetParameters().Select(p=>p.ParameterType).SequenceEqual(new[]{createType,dbType,typeof(CancellationToken)}));
var updateHandler=api.GetTypes().SelectMany(t=>t.GetMethods(all)).Single(m=>m.Name.Contains("b__")&&m.GetParameters().Select(p=>p.ParameterType).SequenceEqual(new[]{typeof(Guid),updateType,typeof(HttpContext),dbType,typeof(CancellationToken)}));
int checks=0;void Check(bool condition,string message){if(!condition)throw new Exception(message);checks++;Console.WriteLine("PASS "+message);}
async Task<object> Invoke(MethodInfo handler,params object?[] args){var target=handler.IsStatic?null:Activator.CreateInstance(handler.DeclaringType!,true);var task=(Task)handler.Invoke(target,args)!;await task;return task.GetType().GetProperty("Result")!.GetValue(task)!;}
var name="Codex_SupportSave_QA_"+Guid.NewGuid().ToString("N");
await using var master=new SqlConnection("Server=localhost;Database=master;Integrated Security=True;TrustServerCertificate=True;Connect Timeout=5");await master.OpenAsync();await Exec(master,$"CREATE DATABASE [{name}]");
try{
 var connectionString=$"Server=localhost;Database={name};Integrated Security=True;TrustServerCertificate=True";
 await using var connection=new SqlConnection(connectionString);await connection.OpenAsync();
 await Exec(connection,"""
 CREATE TABLE dbo.admin_users(id char(36) PRIMARY KEY,email nvarchar(320) NOT NULL UNIQUE,display_name nvarchar(160) NOT NULL,role varchar(40) NOT NULL,
 password_salt binary(16),password_hash binary(32),password_iterations int,is_active bit NOT NULL DEFAULT 1,must_change_password bit NOT NULL DEFAULT 1,
 last_login_at datetime2 NULL,created_at datetime2 NOT NULL DEFAULT SYSUTCDATETIME(),updated_at datetime2 NULL,permissions_json nvarchar(max),support_team varchar(30),region nvarchar(80),contact nvarchar(80),avatar_data varbinary(max));
 CREATE TABLE dbo.admin_user_groups(user_id char(36),group_name nvarchar(120),region nvarchar(80));
 CREATE TABLE dbo.agencies(id uniqueidentifier,grupo nvarchar(120),is_active bit,terminal nvarchar(120));
 INSERT dbo.agencies VALUES
 ('11111111-1111-1111-1111-111111111111',N'Grupo A',1,N'Agencia A'),
 ('22222222-2222-2222-2222-222222222222',N'Grupo B',1,N'Agencia B'),
 ('33333333-3333-3333-3333-333333333333',N'Grupo B',1,N'Agencia Sport elegida'),
 ('44444444-4444-4444-4444-444444444444',N'Grupo B',1,N'AGENCIA SPORT sin elegir');
 """);
 // Execute the production route handlers and persistence methods against an
 // isolated schema; bypass only the unrelated historical startup migrations.
 var db=RuntimeHelpers.GetUninitializedObject(dbType);
 dbType.GetField("connections",all)!.SetValue(db,new List<(string Value,string Mode)>{(connectionString,"isolated-test")});
 var failoverField=dbType.GetField("connectionFailover",all);if(failoverField is not null)failoverField.SetValue(db,Activator.CreateInstance(failoverField.FieldType,true));
 dbType.GetField("userPermissionSchemaReady",all)!.SetValue(null,true);
 dbType.GetMethod("InvalidateSupportStandard",all)!.Invoke(null,null);
 Check(dbType.GetProperty("SupportStandard",all)!.GetValue(null) is null,"Reference account unavailable in this scenario");
 var selected=new Dictionary<string,bool>{{"usesExplicitPermissions",true},{"profile:SUPPORT",true},{"canViewSupportDashboard",true},{"canCreateTickets",true},{"canAssignTickets",true},{"canResolveTickets",true},{"canManageUsers",false},{"canManageDepartment",false},{"canManageSupportChat",false},{"metadata",true}};
 object Create(string email,string team,List<string>? groups=null)=>Activator.CreateInstance(createType,[email,"Inocencio","TECHNOLOGY","Temporary-test-8642",null,null,groups??new List<string>(),selected,team])!;
 var agencyId = Guid.Parse("22222222-2222-2222-2222-222222222222");
 var sportId = Guid.Parse("33333333-3333-3333-3333-333333333333");
 var create = Create("inocencio.avila@grupotejeda.local","CALL_CENTER",["Grupo A"]);
 createType.GetProperty("AgencyIds")!.SetValue(create,new List<Guid>{agencyId,agencyId});
 createType.GetProperty("SportAgencyIds")!.SetValue(create,new List<Guid>{sportId});
 var result=await Invoke(createHandler,create,db,CancellationToken.None);
 Check(((IStatusCodeHttpResult)result).StatusCode==201,"Create Call Center support succeeds without Ross Mariel");
 var user=((IValueHttpResult)result).Value!;var id=(Guid)user.GetType().GetProperty("Id")!.GetValue(user)!;
 var effective=(Dictionary<string,bool>)user.GetType().GetProperty("EffectivePermissions")!.GetValue(user)!;
 Check((string)user.GetType().GetProperty("SupportTeam")!.GetValue(user)! == "CALL_CENTER"&&effective["canViewSupportDashboard"]&&effective["canAssignTickets"],"Created account opens Call Center support");
 Check(((List<string>)user.GetType().GetProperty("Groups")!.GetValue(user)!).SequenceEqual(["Grupo A"]),"Non-supervisor account retains assigned groups");
 List<Guid> AgencyIds(object row)=>(List<Guid>)row.GetType().GetProperty("AgencyIds")!.GetValue(row)!;
 List<Guid> SportAgencyIds(object row)=>(List<Guid>)row.GetType().GetProperty("SportAgencyIds")!.GetValue(row)!;
 Check(AgencyIds(user).SequenceEqual([agencyId]),"An individual agency outside the selected group is stored once");
 Check(SportAgencyIds(user).SequenceEqual([sportId]),"Grupo Sport selection persists separately");
 var scope=(string)dbType.GetMethod("AgencySelectionScope",all)!.Invoke(null,new object[]{"@user","@supervisor"})!;
 await using(var command=new SqlCommand("SELECT a.id FROM dbo.agencies a WHERE "+scope+" ORDER BY a.id",connection)){
  command.Parameters.AddWithValue("@user",id.ToString());
  command.Parameters.AddWithValue("@supervisor",0);
  var visible=new List<Guid>();
  await using var reader=await command.ExecuteReaderAsync();
  while(await reader.ReadAsync()) visible.Add(reader.GetGuid(0));
  Check(visible.SequenceEqual([Guid.Parse("11111111-1111-1111-1111-111111111111"),agencyId,sportId]),"Scope includes selected Sport agencies and excludes unselected Sport agencies");
 }
 byte[] hash;await using(var cmd=new SqlCommand("SELECT password_hash FROM dbo.admin_users WHERE id=@id",connection)){cmd.Parameters.AddWithValue("@id",id.ToString());hash=(byte[])(await cmd.ExecuteScalarAsync())!;}
 var context=new DefaultHttpContext{User=new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier,Guid.NewGuid().ToString()),new Claim(ClaimTypes.Role,"Administrator")],"qa"))};
 var body=Activator.CreateInstance(updateType,["inocencio.avila@grupotejeda.local","Inocencio Ávila","TECHNOLOGY",true,null,null,null,new List<string>{"Grupo A"},selected,"CALL_CENTER"]);
 result=await Invoke(updateHandler,id,body,context,db,CancellationToken.None);
 Check(((IStatusCodeHttpResult)result).StatusCode==200,"Edit Call Center support succeeds without Ross Mariel");
 Check(AgencyIds(((IValueHttpResult)result).Value!).SequenceEqual([agencyId]),"Omitting individual agencies preserves them for older clients");
 Check(SportAgencyIds(((IValueHttpResult)result).Value!).SequenceEqual([sportId]),"Older clients preserve Grupo Sport");
 updateType.GetProperty("SportAgencyIds")!.SetValue(body,new List<Guid>{agencyId});
 result=await Invoke(updateHandler,id,body,context,db,CancellationToken.None);
 Check(((IStatusCodeHttpResult)result).StatusCode==422,"Grupo Sport rejects an agency without Sport in the name");
 updateType.GetProperty("SportAgencyIds")!.SetValue(body,new List<Guid>());
 result=await Invoke(updateHandler,id,body,context,db,CancellationToken.None);
 Check(((IStatusCodeHttpResult)result).StatusCode==200 && SportAgencyIds(((IValueHttpResult)result).Value!).Count==0 && AgencyIds(((IValueHttpResult)result).Value!).SequenceEqual([agencyId]),"Removing Grupo Sport leaves individual agencies intact");
 updateType.GetProperty("AgencyIds")!.SetValue(body,new List<Guid>{Guid.NewGuid()});
 result=await Invoke(updateHandler,id,body,context,db,CancellationToken.None);
 Check(((IStatusCodeHttpResult)result).StatusCode==422,"Unknown agency is rejected");
 updateType.GetProperty("AgencyIds")!.SetValue(body,new List<Guid>());
 result=await Invoke(updateHandler,id,body,context,db,CancellationToken.None);
 Check(((IStatusCodeHttpResult)result).StatusCode==200 && AgencyIds(((IValueHttpResult)result).Value!).Count==0,"An empty selection removes individual assignments");
 if (args.Contains("--agency-assignments")){
  Console.WriteLine($"SUCCESS {checks} agency assignment checks");
  return;
 }
 Check(!effective["canManageUsers"]&&!effective["canManageDepartment"]&&!effective["canViewWorkshop"]&&!effective["canViewMaintenance"]&&!effective["canViewAgencyTransitions"]&&!effective["canViewAllSupportDepartments"],"Call Center excludes unrelated sections and global administration");
 await using(var cmd=new SqlCommand("SELECT COUNT(*) FROM dbo.admin_user_groups WHERE user_id=@id AND group_name=N'Grupo A'",connection)){cmd.Parameters.AddWithValue("@id",id.ToString());Check(Convert.ToInt32(await cmd.ExecuteScalarAsync())==1,"Editing a non-supervisor preserves its group scope");}
 await using(var cmd=new SqlCommand("SELECT password_hash,permissions_json FROM dbo.admin_users WHERE id=@id",connection)){cmd.Parameters.AddWithValue("@id",id.ToString());await using var reader=await cmd.ExecuteReaderAsync();await reader.ReadAsync();Check(hash.SequenceEqual((byte[])reader[0]),"Editing permissions preserves password");var saved=JsonSerializer.Deserialize<Dictionary<string,bool>>(reader.GetString(1))!;var canonical=(Dictionary<string,bool>)api.GetType("CallCenterSupportProfile")!.GetMethod("Permissions",all)!.Invoke(null,null)!;Check(canonical.All(p=>saved[p.Key]==selected.GetValueOrDefault(p.Key,p.Value))&&saved["metadata"],"Dedicated Call Center defaults preserve explicit edits and metadata");}
 result=await Invoke(createHandler,Create("inocencio.avila@grupotejeda.local","CALL_CENTER"),db,CancellationToken.None);
 Check(((IStatusCodeHttpResult)result).StatusCode==409,"Existing account conflict remains protected");
 result=await Invoke(createHandler,Create("invalid.area@grupotejeda.local","NOT_A_TEAM"),db,CancellationToken.None);
 Check(((IStatusCodeHttpResult)result).StatusCode==422,"Invalid department/team is still rejected");
 await using(var cmd=new SqlCommand("SELECT COUNT(*) FROM dbo.admin_users",connection))Check(Convert.ToInt32(await cmd.ExecuteScalarAsync())==1,"No reference account or duplicate user fabricated");
 dbType.GetField("supportStandard",all)!.SetValue(null,new Dictionary<string,bool>(selected){{"canUseSupportChat",true},{"canViewWorkshop",true},{"canViewAgencyTransitions",true}});
 result=await Invoke(createHandler,Create("second.support@grupotejeda.local","CALL_CENTER"),db,CancellationToken.None);
 Check(((IStatusCodeHttpResult)result).StatusCode==201,"Creation still succeeds with an available shared reference");
 var second=((IValueHttpResult)result).Value!;var permissions=(Dictionary<string,bool>)second.GetType().GetProperty("Permissions")!.GetValue(second)!;
 Check(permissions["canUseSupportChat"]&&!permissions["canViewWorkshop"]&&!permissions["canViewAgencyTransitions"],"Generic support reference cannot broaden Call Center access");
 Console.WriteLine($"SUCCESS {checks} production create/edit handler checks");
}finally{SqlConnection.ClearAllPools();await Exec(master,$"ALTER DATABASE [{name}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [{name}]");}
static async Task Exec(SqlConnection connection,string sql){await using var cmd=new SqlCommand(sql,connection);await cmd.ExecuteNonQueryAsync();}
