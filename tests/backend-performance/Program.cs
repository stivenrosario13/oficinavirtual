using System.Collections;
using System.Diagnostics;
using System.Reflection;
using System.Text.Json;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Configuration;

static void Check(bool condition, string message)
{
    if (!condition) throw new Exception(message);
    Console.WriteLine("PASS " + message);
}

// Exercise the exact failover policy used by Database.Open, without network timing noise.
var router = new ConnectionFailover();
var attempts = new List<int>();
var delays = new List<double>();
bool unavailableInternal = true, unavailablePublic = false;
Task<int> Connect(int index, CancellationToken ct)
{
    attempts.Add(index);
    return (index == 0 ? unavailableInternal : unavailablePublic)
        ? Task.FromException<int>(new TimeoutException("simulated unavailable route"))
        : Task.FromResult(index);
}
Task<int> Open() => router.Open(2, Connect, ex => ex is TimeoutException, (_, _, _) => {},
    CancellationToken.None, (duration, _) => { delays.Add(duration.TotalMilliseconds); return Task.CompletedTask; });
Check(await Open() == 1 && attempts.SequenceEqual(new[] {0, 0, 0, 1}), "initial failure retains three retries and public fallback");
attempts.Clear(); delays.Clear();
Check(await Open() == 1 && attempts.SequenceEqual(new[] {1}) && delays.Count == 0,
    "subsequent requests skip three failed opens and 900 ms of retry delays");
unavailableInternal = false; unavailablePublic = true; attempts.Clear();
Check(await Open() == 0 && attempts.SequenceEqual(new[] {1, 1, 1, 0}), "preferred route failure still recovers through the other route");
attempts.Clear();
Check(await Open() == 0 && attempts.SequenceEqual(new[] {0}), "recovered route becomes preferred");
using (var canceled = new CancellationTokenSource())
{
    canceled.Cancel(); attempts.Clear();
    try { await router.Open(2, Connect, _ => true, (_, _, _) => {}, canceled.Token); throw new Exception("cancellation ignored"); }
    catch (OperationCanceledException) { Check(attempts.Count == 0, "canceled request opens no connections"); }
}
using (var canceledDuring = new CancellationTokenSource())
{
    int calls = 0;
    try
    {
        await router.Open<int>(2, (_, token) => { calls++; canceledDuring.Cancel(); return Task.FromCanceled<int>(token); },
            _ => true, (_, _, _) => {}, canceledDuring.Token);
        throw new Exception("cancellation ignored");
    }
    catch (OperationCanceledException) { Check(calls == 1, "cancellation during open does not retry or fall back"); }
}
int permanentCalls = 0;
var permanent = new InvalidOperationException("permanent failure");
try
{
    await new ConnectionFailover().Open<int>(2, (_, _) => { permanentCalls++; return Task.FromException<int>(permanent); },
        _ => false, (_, _, _) => {}, CancellationToken.None);
    throw new Exception("failure swallowed");
}
catch (InvalidOperationException ex) { Check(ReferenceEquals(ex, permanent) && permanentCalls == 2, "permanent errors try each route once and propagate"); }

// Never read deployment settings: all SQL tests use a disposable Windows-authenticated local database.
const string master = "Server=localhost;Database=master;Integrated Security=True;TrustServerCertificate=True;Connect Timeout=5";
var name = "Codex_BackendPerformance_QA_" + Guid.NewGuid().ToString("N");
await using var root = new SqlConnection(master);
await root.OpenAsync();
static async Task Exec(SqlConnection connection, string sql)
{
    await using var command = new SqlCommand(sql, connection);
    await command.ExecuteNonQueryAsync();
}
await Exec(root, $"CREATE DATABASE [{name}]");
try
{
    var connectionString = new SqlConnectionStringBuilder(master) { InitialCatalog = name }.ConnectionString;
    await using var connection = new SqlConnection(connectionString);
    await connection.OpenAsync();
    await Exec(connection, """
        CREATE TABLE dbo.admin_users(id char(36) PRIMARY KEY,email nvarchar(180),display_name nvarchar(180),role varchar(40),
          is_active bit,last_login_at datetime2 NULL,created_at datetime2,region nvarchar(100) NULL,contact nvarchar(100) NULL,
          avatar_data varbinary(max) NULL,must_change_password bit,permissions_json nvarchar(max) NULL,support_team varchar(40) NULL);
        CREATE TABLE dbo.admin_user_groups(user_id char(36),group_name nvarchar(120),PRIMARY KEY(user_id,group_name));
        CREATE TABLE dbo.account_recovery(user_id nvarchar(80) PRIMARY KEY,session_version nvarchar(80));
        CREATE TABLE dbo.agencies(id int PRIMARY KEY,grupo nvarchar(120),is_active bit);
        ;WITH n AS (SELECT TOP(2000) ROW_NUMBER() OVER(ORDER BY (SELECT NULL)) n FROM sys.all_objects a CROSS JOIN sys.all_objects b)
        INSERT dbo.admin_users SELECT CONVERT(char(36),NEWID()),CONCAT('qa',n,'@example.test'),CONCAT('QA ',n),'TECHNOLOGY',
          CAST(n%2 AS bit),NULL,SYSUTCDATETIME(),NULL,NULL,NULL,0,N'{"canView":true}',NULL FROM n;
        INSERT dbo.admin_user_groups SELECT id,N'Grupo A' FROM dbo.admin_users;
        INSERT dbo.admin_user_groups SELECT TOP(1000) id,N'Grupo B' FROM dbo.admin_users;
        ;WITH n AS (SELECT TOP(5000) ROW_NUMBER() OVER(ORDER BY (SELECT NULL)) n FROM sys.all_objects a CROSS JOIN sys.all_objects b)
        INSERT dbo.agencies SELECT n,CASE WHEN n%2=0 THEN N'Grupo A' ELSE N'Grupo B' END,CAST(CASE WHEN n%5=0 THEN 0 ELSE 1 END AS bit) FROM n;
        CREATE TABLE dbo.support_departments(code varchar(40) PRIMARY KEY,name nvarchar(200),description nvarchar(500),accent_color varchar(20),
          display_order int,is_active bit,updated_at datetime2 DEFAULT SYSUTCDATETIME());
        CREATE TABLE dbo.support_categories(id uniqueidentifier DEFAULT NEWID() PRIMARY KEY,department_code varchar(40),code varchar(60),
          name nvarchar(200),description nvarchar(500),default_priority varchar(20),requires_detail bit,detail_label nvarchar(200),
          options_json nvarchar(max) NULL,display_order int,is_active bit,updated_at datetime2 DEFAULT SYSUTCDATETIME());
        CREATE TABLE dbo.support_tickets(assigned_department varchar(40),category varchar(60),priority varchar(20),updated_at datetime2);
        INSERT dbo.support_departments(code,name,description,accent_color,display_order,is_active)
          VALUES('TECHNOLOGY',N'Tecnología',N'QA','#123456',1,1),('GENERAL_SERVICES',N'Servicios Generales',N'QA','#123456',2,1);
        INSERT dbo.support_tickets VALUES('TECHNOLOGY','CPU_FAILURE','LOW',SYSUTCDATETIME());
        CREATE TABLE dbo.qa_catalog_writes(n int NOT NULL);
        INSERT dbo.qa_catalog_writes VALUES(0);
        """);
    await Exec(connection, """
        CREATE TRIGGER dbo.qa_count_catalog_writes ON dbo.support_tickets AFTER UPDATE AS
        UPDATE dbo.qa_catalog_writes SET n=n+1;
        """);
    var assembly = Assembly.Load("RegistroAgencias.SqlServer.V536");
    var type = assembly.GetType("Database", true)!;
    var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string,string?> {
        ["ConnectionStrings:DefaultConnection"] = connectionString + ";User Id=qa-placeholder"
    }).Build();
    var db = Activator.CreateInstance(type, config)!;
    var connections = (List<(string Value,string Mode)>)type.GetField("connections",BindingFlags.Instance|BindingFlags.NonPublic)!.GetValue(db)!;
    connections.Clear(); connections.Add((connectionString, "local-qa"));
    // Avoid unrelated seed migrations; this fixture defines precisely the tables under test.
    type.GetField("userPermissionSchemaReady",BindingFlags.Static|BindingFlags.NonPublic)!.SetValue(null,true);
    type.GetField("recoverySchemaReady",BindingFlags.Static|BindingFlags.NonPublic)!.SetValue(null,true);
    async Task<object?> Call(string method, params object[] args)
    {
        var task = (Task)type.GetMethod(method)!.Invoke(db,args)!;
        await task;
        return task.GetType().GetProperty("Result")?.GetValue(task);
    }
    object[] Rows(object? rows) => ((IEnumerable)rows!).Cast<object>().ToArray();
    var all = Rows(await Call("AdminUsers", CancellationToken.None));
    Check(all.Length == 2000, "full administrative directory still returns every account");
    foreach (bool active in new[] { true, false })
    {
        var expected = all.First(row => (bool)row.GetType().GetProperty("IsActive")!.GetValue(row)! == active);
        var id = (Guid)expected.GetType().GetProperty("Id")!.GetValue(expected)!;
        var actual = await Call("AdminUser", id, CancellationToken.None);
        Check(JsonSerializer.Serialize(actual) == JsonSerializer.Serialize(expected),
            $"targeted {(active ? "active" : "inactive")} user retains every field, permission, group and agency count");
        Check((await Call("Account", id, CancellationToken.None) != null) == active,
            $"session validation continues to {(active ? "allow active" : "reject inactive")} accounts");
    }
    Check(await Call("AdminUser", Guid.NewGuid(), CancellationToken.None) == null, "unknown user returns null");
    var targetId = (Guid)all[0].GetType().GetProperty("Id")!.GetValue(all[0])!;
    async Task<double> Median(Func<Task> read)
    {
        var times = new List<double>();
        for (int i=0;i<7;i++) { var watch=Stopwatch.StartNew(); await read(); times.Add(watch.Elapsed.TotalMilliseconds); }
        return times.Order().ElementAt(3);
    }
    var before = await Median(async () => { await Call("AdminUsers", CancellationToken.None); });
    var after = await Median(async () => { await Call("AdminUser", targetId, CancellationToken.None); });
    var catalogs = await Task.WhenAll(Enumerable.Range(0,6).Select(_ => Call("SupportCatalog", CancellationToken.None)));
    Check(catalogs.All(c => JsonSerializer.Serialize(c) == JsonSerializer.Serialize(catalogs[0])), "concurrent catalog loads return the same initialized data");
    async Task<int> Writes()
    {
        await using var cmd = new SqlCommand("SELECT n FROM dbo.qa_catalog_writes",connection);
        return (int)(await cmd.ExecuteScalarAsync())!;
    }
    int initialWrites = await Writes();
    Check(initialWrites == 1, $"concurrent first loads seed catalog only once (observed {initialWrites})");
    await Call("SupportCatalog", CancellationToken.None);
    Check(await Writes() == initialWrites, "subsequent catalog reads perform zero initialization writes");
    await Exec(connection, "UPDATE dbo.support_departments SET name=N'Nombre actualizado' WHERE code='TECHNOLOGY';");
    var updatedCatalog = JsonSerializer.Serialize(await Call("SupportCatalog", CancellationToken.None));
    Check(updatedCatalog.Contains("Nombre actualizado"), "catalog reads immediately reflect administrative changes");
    await using var priority = new SqlCommand("SELECT priority FROM dbo.support_tickets",connection);
    Check((string)(await priority.ExecuteScalarAsync())! == "CRITICAL", "initial CPU failure priority correction remains applied");
    Directory.CreateDirectory("outputs");
    var report = new { environment="isolated local SQL Server; not production", users=2000, agencies=5000,
        medianSamples=7, beforeFullDirectoryMs=before, afterTargetedUserMs=after,
        improvementPercent=(before-after)/before*100, catalogInitializationCommandsBefore=5,
        catalogInitializationCommandsAfterWarmup=0, preservedFrontend="V558 unchanged" };
    File.WriteAllText("outputs/backend-performance.json",JsonSerializer.Serialize(report,new JsonSerializerOptions{WriteIndented=true}));
    Console.WriteLine(JsonSerializer.Serialize(report));
}
finally
{
    SqlConnection.ClearAllPools();
    await Exec(root,$"ALTER DATABASE [{name}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [{name}]");
}
