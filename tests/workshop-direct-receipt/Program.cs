using System.Reflection;
using System.Text.Json;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Configuration;

static void Check(bool value, string message)
{
    if (!value) throw new InvalidOperationException(message);
    Console.WriteLine("PASS " + message);
}
static async Task Execute(SqlConnection connection, string sql)
{
    await using var command = new SqlCommand(sql, connection);
    await command.ExecuteNonQueryAsync();
}

const string master = "Server=localhost;Database=master;Integrated Security=True;TrustServerCertificate=True;Connect Timeout=5";
var database = "Codex_WorkshopDirect_QA_" + Guid.NewGuid().ToString("N");
await using var root = new SqlConnection(master);
await root.OpenAsync();
await Execute(root, $"CREATE DATABASE [{database}]");
try
{
    var connectionString = new SqlConnectionStringBuilder(master) { InitialCatalog = database }.ConnectionString;
    await using var connection = new SqlConnection(connectionString);
    await connection.OpenAsync();
    await Execute(connection, """
        CREATE TABLE dbo.agencies(id char(36) PRIMARY KEY,codigo nvarchar(30),terminal nvarchar(160),grupo nvarchar(160));
        CREATE TABLE dbo.maintenance_movements(id uniqueidentifier PRIMARY KEY,agency_id char(36),ticket_id uniqueidentifier,department varchar(40),
           technician_user_id nvarchar(80),technician_name nvarchar(160),movement_type varchar(30),equipment_type nvarchar(100),component_type nvarchar(100),
           failure_cause nvarchar(200),serial_number nvarchar(120),quantity int,notes nvarchar(2000),created_by_user_id nvarchar(80),created_by_name nvarchar(160),
           created_at datetime2 DEFAULT SYSUTCDATETIME(),operational_area varchar(20),document_number varchar(40) UNIQUE,qr_token nvarchar(200) UNIQUE,
           delivered_by_name nvarchar(160),received_by_name nvarchar(160),destination_name nvarchar(200),occurred_at datetime2);
        INSERT dbo.agencies VALUES('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','123','Agencia QA','Grupo QA');
        INSERT dbo.maintenance_movements(id,agency_id,department,movement_type,equipment_type,serial_number,quantity,
           created_by_user_id,created_by_name,operational_area,document_number,qr_token,failure_cause)
           VALUES('11111111-1111-1111-1111-111111111111','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
              'TECHNOLOGY','ENTRY','Monitor','OPERATIVO-1',1,'qa','Taller QA','WORKSHOP','TAL-OPERATIVO','REAL-MNT|TAL-OPERATIVO','Retiro de agencia'),
              ('22222222-2222-2222-2222-222222222222',NULL,
              'TECHNOLOGY','ENTRY','Monitor interno','INTERNO-1',1,'qa','Taller QA','WORKSHOP','TAL-INTERNO','REAL-MNT|TAL-INTERNO','Ingreso interno');
        """);
    var assembly = args.Length == 1
        ? Assembly.LoadFrom(Path.GetFullPath(args[0]))
        : Assembly.Load("RegistroAgencias.SqlServer.V536");
    var type = assembly.GetType("Database", true)!;
    var settings = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
    {
        ["ConnectionStrings:DefaultConnection"] = connectionString + ";User Id=qa-placeholder"
    }).Build();
    var db = Activator.CreateInstance(type, settings)!;
    var links = (List<(string Value, string Mode)>)type.GetField("connections", BindingFlags.Instance | BindingFlags.NonPublic)!.GetValue(db)!;
    links.Clear();
    links.Add((connectionString, "local-workshop-qa"));
    object Record(string name, params object?[] args) => Activator.CreateInstance(assembly.GetType(name, true)!, args)!;
    var operatorActor = Record("WorkshopActor", "qa", "Technology", "WORKSHOP", "Taller QA", "qa@example.test", true);
    var warehouseActor = Record("WorkshopActor", "warehouse", "Warehouse", "WAREHOUSE", "Almacén QA", "warehouse@example.test", null);
    var id = Guid.Parse("11111111-1111-1111-1111-111111111111");
    var internalId = Guid.Parse("22222222-2222-2222-2222-222222222222");
    var ct = CancellationToken.None;
    async Task<bool> Change(string method, params object?[] args)
    {
        var task = (Task)type.GetMethod(method)!.Invoke(db, args)!;
        await task;
        var result = task.GetType().GetProperty("Result")!.GetValue(task)!;
        return (bool)result.GetType().GetProperty("Ok")!.GetValue(result)!;
    }
    Task<bool> Move(Guid source, string action, string status) =>
        Change("WorkshopTransition", source, Record("WorkshopAction", action, status, null, null), operatorActor, ct);
    async Task<JsonElement> Trace(object actor, string code = "TAL-OPERATIVO")
    {
        var json = await (Task<string>)type.GetMethod("WorkshopSnapshot")!.Invoke(db, [actor, code, ct])!;
        using var document = JsonDocument.Parse(json);
        return document.RootElement[0].Clone();
    }
    async Task<int> Count(string sql)
    {
        await using var command = new SqlCommand(sql, connection);
        return (int)(await command.ExecuteScalarAsync())!;
    }

    Check(!await Move(id, "DELIVER_AS_IS", "SENT"), "direct transfer requires Taller to receive the equipment");
    Check(await Move(id, "RECEIVE", "SENT"), "Taller receives an item withdrawn from an agency");
    Check(!await Move(id, "MARK_CONDITION", "RECEIVED"), "marking in condition requires starting the review");
    var reviews = await Task.WhenAll(Move(id, "START_REVIEW", "RECEIVED"), Move(id, "START_REVIEW", "RECEIVED"));
    Check(reviews.Count(ok => ok) == 1, "two review attempts create one event");
    Check(!await Move(id, "DELIVER_AS_IS", "RECEIVED"), "shipping requires marking the equipment in condition");
    var markings = await Task.WhenAll(Move(id, "MARK_CONDITION", "RECEIVED"), Move(id, "MARK_CONDITION", "RECEIVED"));
    Check(markings.Count(ok => ok) == 1, "two condition attempts create one event");
    var reviewed = await Trace(operatorActor);
    Check(reviewed.GetProperty("status").GetString() == "RECEIVED" && !reviewed.GetProperty("pendingWarehouse").GetBoolean(),
        "marking in condition leaves the equipment in Taller");
    Check((await Trace(operatorActor)).GetProperty("canDeliverAsIs").GetBoolean(), "received item with an agency and serial offers direct shipment");
    Check(await Move(internalId, "RECEIVE", "SENT"), "existing internal intake still works");
    Check(await Move(internalId, "START_REVIEW", "RECEIVED"), "internal equipment can be reviewed");
    Check(!await Move(internalId, "DELIVER_AS_IS", "RECEIVED"), "internal equipment must also be marked in condition before dispatch");
    var outcomes = await Task.WhenAll(Move(id, "DELIVER_AS_IS", "RECEIVED"), Move(id, "DELIVER_AS_IS", "RECEIVED"));
    Check(outcomes.Count(ok => ok) == 1, "two attempts create one direct shipment");
    Check((await Trace(warehouseActor)).GetProperty("canReceiveWarehouse").GetBoolean(), "Almacén can receive direct shipments using the original QR");
    Check((await Trace(warehouseActor)).GetProperty("pendingWarehouse").GetBoolean(), "the shipment stays pending in Almacén");
    Check(await Count("SELECT COUNT(*) FROM dbo.maintenance_workshop_events WHERE action='WAREHOUSE_RECEIVE'") == 0,
        "the review and shipment do not record any warehouse receipt");
    Check(!await Change("ReceiveWorkshopInWarehouse", id, operatorActor, ct), "Taller cannot confirm on behalf of Almacén");
    Check(await Count("SELECT COUNT(*) FROM dbo.maintenance_movements WHERE operational_area='WAREHOUSE'") == 0,
        "sending does not add a warehouse entry before physical receipt");
    var receipts = await Task.WhenAll(Change("ReceiveWorkshopInWarehouse", id, warehouseActor, ct),
        Change("ReceiveWorkshopInWarehouse", id, warehouseActor, ct));
    Check(receipts.Count(ok => ok) == 1, "two confirmations create one warehouse receipt");
    Check(await Count("SELECT COUNT(*) FROM dbo.maintenance_movements WHERE operational_area='WAREHOUSE' AND movement_type='ENTRY' AND serial_number='OPERATIVO-1' AND agency_id='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'") == 1,
        "warehouse entry retains the serial and agency");
    Check(await Count("SELECT COUNT(*) FROM dbo.warehouse_repaired_receipts") == 0, "direct receipt is not marked as repaired");
    Check(!(await Trace(warehouseActor)).GetProperty("pendingWarehouse").GetBoolean(), "receipt closes the warehouse handoff");
    Check((await Trace(operatorActor, "TAL-INTERNO")).GetProperty("canDeliverAsIs").GetBoolean(),
        "a serialized internal item can be marked in condition");
    Check(await Move(internalId, "MARK_CONDITION", "RECEIVED"), "mark a serialized item without an agency in condition");
    Check(await Move(internalId, "DELIVER_AS_IS", "RECEIVED"), "send the internal equipment separately");
    Check((await Trace(warehouseActor, "TAL-INTERNO")).GetProperty("pendingWarehouse").GetBoolean(),
        "internal equipment stays pending until the warehouse receives it");
    Check(await Change("ReceiveWorkshopInWarehouse", internalId, warehouseActor, ct), "warehouse can receive the internal shipment");
    Check(await Count("SELECT COUNT(*) FROM dbo.maintenance_movements WHERE operational_area='WAREHOUSE' AND movement_type='ENTRY' AND serial_number='INTERNO-1' AND agency_id IS NULL") == 1,
        "warehouse receipt preserves the internal origin and serial");
}
finally
{
    SqlConnection.ClearAllPools();
    await Execute(root, $"ALTER DATABASE [{database}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [{database}]");
}
