using Microsoft.Data.SqlClient;
using System.Security.Claims;
using System.Text.Json;

public sealed record OperationalErrorReport(string? Action,string? Detail,string? Reference);
public sealed record OperationalErrorResolution(bool Resolved, string? Note);

static class OperationalErrorScope
{
 public static string Department(ClaimsPrincipal user)
 {
  var role=user.FindFirstValue(ClaimTypes.Role)??"";
  var team=user.FindFirstValue("support_team");
  return role switch {
   "GroupAdministrator"=>"SUPERVISION",
   "Department" when DepartmentAccounts.Valid(team)=>team!,
   "Warehouse"=>"WAREHOUSE",
   "GeneralServices" when team=="WORKSHOP"=>"WORKSHOP",
   "GeneralServices"=>"GENERAL_SERVICES",
   "HumanResources"=>"HUMAN_RESOURCES",
   "Technology" when team is "CALL_CENTER" or "TECHNICAL_FAILURE"=>team!,
   "Technology" when team == "TECHNICIANS"=>"TECHNICIANS",
   "Technology"=>"TECHNOLOGY",
   "Administrative"=>"ADMINISTRATIVE",
   _=>"ADMINISTRATIVE"
  };
 }
}

partial class Database
{
 public async Task<bool> SetOperationalErrorResolution(long id, OperationalErrorResolution resolution, ClaimsPrincipal user, CancellationToken ct)
 {
  var actor = user.FindFirstValue("display_name") ?? user.Identity?.Name ?? "Administrador";
  var state = JsonSerializer.Serialize(new { at = DateTime.UtcNow, actor, note = resolution.Note?.Trim() });
  await using var connection = await Open(ct);
  await using var command = new SqlCommand("""
      UPDATE dbo.audit_log
      SET after_data=CASE
          WHEN @resolved=0 THEN JSON_MODIFY(after_data,'$.resolution',NULL)
          WHEN JSON_QUERY(after_data,'$.resolution') IS NOT NULL THEN after_data
          ELSE JSON_MODIFY(after_data,'$.resolution',JSON_QUERY(@state)) END
      WHERE id=@id AND entity_type='operational_error' AND ISJSON(after_data)=1;
      """,connection);
  command.Parameters.AddWithValue("@id",id);
  command.Parameters.AddWithValue("@resolved",resolution.Resolved);
  command.Parameters.AddWithValue("@state",state);
  return await command.ExecuteNonQueryAsync(ct)==1;
 }

 public async Task RecordOperationalError(OperationalErrorReport report,ClaimsPrincipal user,CancellationToken ct)
 {
  var action=(report.Action??"OPERATION_ERROR").Trim();
  var detail=(report.Detail??"").Trim();
  if(action.Length==0||action.Length>80||detail.Length==0||detail.Length>1600)return;
  await using var connection=await Open(ct);
  await using var exists=new SqlCommand("SELECT CASE WHEN OBJECT_ID(N'dbo.audit_log',N'U') IS NULL THEN 0 ELSE 1 END",connection);
  if(Convert.ToInt32(await exists.ExecuteScalarAsync(ct))==0)return;
  var reference=(report.Reference??"").Trim();
  var metadata=JsonSerializer.Serialize(new {
   department=OperationalErrorScope.Department(user),
   actorId=user.FindFirstValue(ClaimTypes.NameIdentifier),
   reference=reference[..Math.Min(reference.Length,240)],
   detail
  });
  await using var command=new SqlCommand("INSERT INTO dbo.audit_log(entity_type,entity_id,action,after_data,actor_email) VALUES('operational_error',CONVERT(nvarchar(36),NEWID()),@action,@data,@actor);",connection);
  command.Parameters.AddWithValue("@action",action);
  command.Parameters.AddWithValue("@data",metadata);
  command.Parameters.AddWithValue("@actor",user.Identity?.Name??"");
  await command.ExecuteNonQueryAsync(ct);
 }
}
