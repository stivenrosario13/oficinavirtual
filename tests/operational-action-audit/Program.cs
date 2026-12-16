using System.Reflection;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.Routing.Patterns;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Configuration;

static void Verify(bool condition, string message)
{
    if (!condition) throw new InvalidOperationException(message);
    Console.WriteLine("PASS " + message);
}

var assembly = Assembly.Load("RegistroAgencias.SqlServer.V536");
var policy = assembly.GetType("OperationalActionAudit", true)!.GetMethod("RouteToAudit")!;
var failurePolicy = assembly.GetType("OperationalActionAudit", true)!.GetMethod("FailureRoute")!;
var retryRead = assembly.GetType("Database", true)!.GetMethod("RetryTransientRead", BindingFlags.Static | BindingFlags.NonPublic)!.MakeGenericMethod(typeof(int));
int readAttempts = 0;
Func<CancellationToken, Task<int>> transientRead = _ => ++readAttempts == 1 ? Task.FromException<int>(new TimeoutException()) : Task.FromResult(7);
Verify(await (Task<int>)retryRead.Invoke(null, [transientRead, CancellationToken.None])! == 7 && readAttempts == 2, "recovers once from a transient read failure");
int invalidAttempts = 0;
Func<CancellationToken, Task<int>> invalidRead = _ =>
{
    invalidAttempts++;
    return Task.FromException<int>(new InvalidOperationException());
};
try { await (Task<int>)retryRead.Invoke(null, [invalidRead, CancellationToken.None])!; }
catch (InvalidOperationException) { }
Verify(invalidAttempts == 1, "does not retry permanent failures");
var actor = new ClaimsPrincipal(new ClaimsIdentity([
    new Claim(ClaimTypes.Name, "qa@example.test"), new Claim(ClaimTypes.Role, "Technology")
], "test"));
var http = new DefaultHttpContext { User = actor };
string? Route(string template, string method)
{
    http.Request.Method = method;
    http.SetEndpoint(new RouteEndpoint(_ => Task.CompletedTask, RoutePatternFactory.Parse(template), 0, null, null));
    return (string?)policy.Invoke(null, [http]);
}
http.Request.Path = "/api/users/private-identifier";
http.Request.QueryString = new QueryString("?token=private-value");
Verify(Route("/api/users/{id}", "PATCH") == "/api/users/{id}", "audits only the route template");
Verify(Route("/api/users/{id}", "GET") == null, "ignores background or read-only GET requests");
Verify(Route("/api/admin/presence", "POST") == null, "excludes presence telemetry");
Verify(Route("/api/admin/logout", "POST") == null, "does not duplicate dedicated session events");
string? Failure(string template, string method, int status)
{
    Route(template, method);
    return (string?)failurePolicy.Invoke(null, [http, status]);
}
Verify(Failure("/api/tickets/{id}", "PATCH", 409) == "/api/tickets/{id}", "audits failed operational writes");
Verify(Failure("/api/tickets/{id}", "GET", 503) == "/api/tickets/{id}", "audits failed reads from the service");
Verify(Failure("/api/tickets/{id}", "GET", 404) == null, "ordinary empty reads do not flood the audit");
Verify(Failure("/api/operational-errors", "POST", 503) == null, "does not recursively log a failure of the audit service");
http.User = new ClaimsPrincipal(new ClaimsIdentity());
Verify(Route("/api/users/{id}", "PATCH") == null, "ignores anonymous activity");
Verify(Failure("/api/tickets/{id}", "PATCH", 500) == null, "ignores unauthenticated failures");

const string master = "Server=localhost;Database=master;Integrated Security=True;TrustServerCertificate=True;Connect Timeout=5";
var database = "Codex_OperationalActionAudit_QA_" + Guid.NewGuid().ToString("N");
await using var root = new SqlConnection(master);
await root.OpenAsync();
static async Task Execute(SqlConnection connection, string sql)
{
    await using var command = new SqlCommand(sql, connection);
    await command.ExecuteNonQueryAsync();
}
await Execute(root, $"CREATE DATABASE [{database}]");
try
{
    var connectionString = new SqlConnectionStringBuilder(master) { InitialCatalog = database }.ConnectionString;
    await using var connection = new SqlConnection(connectionString);
    await connection.OpenAsync();
    await Execute(connection, """
        CREATE TABLE dbo.admin_users (id char(36), display_name nvarchar(160), email nvarchar(256), role varchar(40), support_team varchar(40));
        INSERT dbo.admin_users VALUES (CONVERT(char(36),NEWID()),'QA','qa@example.test','TECHNOLOGY',NULL),
           (CONVERT(char(36),NEWID()),'Other','other@example.test','GENERAL_SERVICES',NULL);
        CREATE TABLE dbo.audit_log (id bigint IDENTITY, entity_type varchar(80), entity_id nvarchar(160), action varchar(80),
           before_data nvarchar(max), after_data nvarchar(max), actor_email nvarchar(256), created_at datetime2 DEFAULT SYSUTCDATETIME());
        INSERT dbo.audit_log(entity_type,entity_id,action,before_data,after_data,actor_email)
           VALUES('agency','200','AGENCY_DIRECTORY_UPDATED','private-old-value','private-new-value','qa@example.test');
        CREATE TABLE dbo.operational_user_sessions (id uniqueidentifier,user_email nvarchar(256),display_name nvarchar(160),
           department varchar(40),login_at datetime2,logout_at datetime2);
        INSERT dbo.operational_user_sessions VALUES
          (NEWID(),'qa@example.test','QA','TECHNOLOGY',DATEADD(minute,-20,SYSUTCDATETIME()),DATEADD(minute,-2,SYSUTCDATETIME())),
          (NEWID(),'other@example.test','Other','GENERAL_SERVICES',DATEADD(minute,-1,SYSUTCDATETIME()),NULL);
        """);
    var databaseType = assembly.GetType("Database", true)!;
    var config = new ConfigurationBuilder().AddInMemoryCollection(
        new Dictionary<string, string?> { ["ConnectionStrings:DefaultConnection"] = connectionString + ";User Id=qa-placeholder" }).Build();
    var db = Activator.CreateInstance(databaseType, config)!;
    var connections = (List<(string Value, string Mode)>)databaseType.GetField("connections", BindingFlags.Instance | BindingFlags.NonPublic)!.GetValue(db)!;
    connections.Clear();
    connections.Add((connectionString, "local-audit-qa"));
    var write = (Task)databaseType.GetMethod("RecordOperationalAction")!.Invoke(db,
        [actor, "PATCH", "/api/users/{id}", 200, CancellationToken.None])!;
    await write;
    var technician = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.Name, "qa@example.test"),
        new Claim(ClaimTypes.Role, "Technology"), new Claim("support_team", "TECHNICIANS")], "test"));
    var supervisor = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.Name, "other@example.test"),
        new Claim(ClaimTypes.Role, "GroupAdministrator")], "test"));
    await (Task)databaseType.GetMethod("RecordFailedOperationalAction")!.Invoke(db,
        [technician, "PATCH", "/api/tickets/{id}", 409, null, CancellationToken.None])!;
    await (Task)databaseType.GetMethod("RecordFailedOperationalAction")!.Invoke(db,
        [supervisor, "POST", "/api/submit", 500, new InvalidOperationException("private detail"), CancellationToken.None])!;
    Task<string> Read(string scope, bool errorsOnly = false, string? errorStatus = null, int limit = 200, Guid? user = null) =>
        (Task<string>)databaseType.GetMethod("DepartmentOperationalAudit")!.Invoke(db,
            [scope, DateTime.UtcNow.AddHours(-1), DateTime.UtcNow.AddHours(1), 0, CancellationToken.None, user, errorsOnly, errorStatus, limit])!;

    var global = await Read("ALL");
    using var events = JsonDocument.Parse(global);
    var actions = events.RootElement.EnumerateArray().Select(row => row.GetProperty("action").GetString()).ToArray();
    Verify(actions.Count(action => action == "SESSION_LOGIN") == 2 && actions.Count(action => action == "SESSION_LOGOUT") == 1,
        "shows stored session entries and recorded exits without inventing logout");
    Verify(actions.Contains("API_PATCH") && actions.Contains("AGENCY_DIRECTORY_UPDATED") &&
        events.RootElement.EnumerateArray().Any(row => row.GetProperty("reference").GetString() == "/api/users/{id}"),
        "shows confirmed operations and previously stored actions");
    Verify(!global.Contains("private-old-value") && !global.Contains("private-new-value"), "does not expose audit payloads");
    var scoped = await Read("TECHNOLOGY");
    Verify(scoped.Contains("qa@example.test") && !scoped.Contains("other@example.test"), "keeps the department boundary for session records");
    using var errors = JsonDocument.Parse(await Read("ALL", errorsOnly: true));
    Verify(errors.RootElement.GetArrayLength() == 2 &&
        errors.RootElement.EnumerateArray().All(row => row.GetProperty("module").GetString() == "OPERATION_ERROR"),
        "error view includes recorded operations from technicians and supervisors");
    var technicalErrors = await Read("TECHNICAL_FAILURE", errorsOnly: true);
    Verify(technicalErrors.Contains("HTTP 409") && !technicalErrors.Contains("HTTP 500"), "technician failures appear in their area without other departments");
    Verify(!errors.RootElement.GetRawText().Contains("private detail"), "keeps exception data out of the audit");
    var flagged = errors.RootElement.EnumerateArray().Single(row => row.GetProperty("detail").GetString()!.Contains("409"));
    var errorId = long.Parse(flagged.GetProperty("id").GetString()!.Split(':')[1]);
    var resolutionType = assembly.GetType("OperationalErrorResolution", true)!;
    Task<bool> Resolve(bool resolved, string note) => (Task<bool>)databaseType.GetMethod("SetOperationalErrorResolution")!.Invoke(
        db, [errorId, Activator.CreateInstance(resolutionType, resolved, note), actor, CancellationToken.None])!;
    Verify(await Resolve(true, "Se verificó la recuperación.") && await Resolve(true, "Duplicado"), "resolves a failure and accepts a safe retry");
    using var resolved = JsonDocument.Parse(await Read("ALL", true, "resolved"));
    using var pending = JsonDocument.Parse(await Read("ALL", true, "pending"));
    Verify(resolved.RootElement.GetArrayLength() == 1 && pending.RootElement.GetArrayLength() == 1 &&
        resolved.RootElement[0].GetProperty("resolutionNote").GetString() == "Se verificó la recuperación." &&
        resolved.RootElement[0].GetProperty("detail").GetString()!.Contains("409"), "moves the incident while preserving the original and resolution details");
    Verify(await Resolve(false, "") && (await Read("ALL", true, "resolved")) == "[]", "can reopen a resolved incident");
    await using var userCommand = new SqlCommand("SELECT id FROM dbo.admin_users WHERE email='qa@example.test';", connection);
    var userId = Guid.Parse((string)(await userCommand.ExecuteScalarAsync())!);
    using var limited = JsonDocument.Parse(await Read("ALL", limit: 1, user: userId));
    Verify(limited.RootElement.GetArrayLength() == 2 && limited.RootElement.EnumerateArray().All(row =>
        row.GetProperty("login").GetString() == "qa@example.test"), "filters by actor and adds one row for next-page detection");
}
finally
{
    SqlConnection.ClearAllPools();
    await Execute(root, $"ALTER DATABASE [{database}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [{database}]");
}
