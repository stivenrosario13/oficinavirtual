using Microsoft.Data.SqlClient;

internal sealed partial class Database
{
	private readonly SemaphoreSlim serviceTurnSchemaLock = new(1, 1);
	private volatile bool serviceTurnSchemaReady;
	private const string ServiceTurnLock = """
		SET NOCOUNT ON;
		SET XACT_ABORT ON;
		BEGIN TRANSACTION;
		DECLARE @lock int;
		EXEC @lock = sys.sp_getapplock @Resource=N'oficina-service-turns', @LockMode=N'Exclusive', @LockOwner=N'Transaction', @LockTimeout=8000;
		IF @lock<0 THROW 50001, 'No se pudo actualizar la fila de turnos.', 1;
		""";

	private const string TurnFields = """
		t.id, t.department_id departmentId, d.name department,
		CONCAT(d.prefix, '-', CASE WHEN t.number<1000 THEN RIGHT(CONCAT('000',t.number),3) ELSE CONVERT(varchar(20),t.number) END) code,
		t.status, t.issued_at issuedAt, t.window_id windowId, w.name windowName, t.called_at calledAt
		""";
	private const string TurnTables = """
		FROM dbo.service_turns t
		JOIN dbo.service_turn_departments d ON d.id=t.department_id
		LEFT JOIN dbo.service_turn_windows w ON w.id=t.window_id
		""";

	private async Task EnsureServiceTurnSchema(SqlConnection connection, CancellationToken ct)
	{
		if (serviceTurnSchemaReady) return;
		await serviceTurnSchemaLock.WaitAsync(ct);
		try
		{
			if (serviceTurnSchemaReady) return;
			await using var command = new SqlCommand(ServiceTurnLock + """
				
				IF OBJECT_ID(N'dbo.service_turn_departments',N'U') IS NULL
				BEGIN
					CREATE TABLE dbo.service_turn_departments(
						id int IDENTITY PRIMARY KEY, name nvarchar(80) NOT NULL UNIQUE, prefix varchar(6) NOT NULL UNIQUE);
					CREATE TABLE dbo.service_turn_windows(
						id int IDENTITY PRIMARY KEY, department_id int NOT NULL REFERENCES dbo.service_turn_departments(id), name nvarchar(60) NOT NULL,
						CONSTRAINT UQ_service_turn_windows UNIQUE(department_id,name));
					CREATE TABLE dbo.service_turns(
						id uniqueidentifier PRIMARY KEY, department_id int NOT NULL REFERENCES dbo.service_turn_departments(id),
						number bigint NOT NULL, issued_at datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
						window_id int NULL REFERENCES dbo.service_turn_windows(id), called_at datetime2(3) NULL,
						status varchar(12) NOT NULL DEFAULT 'waiting',
						CONSTRAINT CK_service_turn_status CHECK(status IN('waiting','called','completed','absent')),
						CONSTRAINT UQ_service_turn_number UNIQUE(department_id,number));
					CREATE INDEX IX_service_turn_waiting ON dbo.service_turns(department_id,status,number);
					CREATE UNIQUE INDEX UX_service_turn_called_window ON dbo.service_turns(window_id) WHERE status='called';
					INSERT dbo.service_turn_departments(name,prefix) VALUES(N'Recursos Humanos','RH'),(N'Caja','CA');
					INSERT dbo.service_turn_windows(department_id,name)
						SELECT id,N'Ventanilla 1' FROM dbo.service_turn_departments;
				END;
				COMMIT;
				""", connection);
			await command.ExecuteNonQueryAsync(ct);
			serviceTurnSchemaReady = true;
		}
		finally { serviceTurnSchemaLock.Release(); }
	}

	private async Task<string> ServiceTurnJson(string sql, CancellationToken ct, params (string Name, object Value)[] parameters)
	{
		await using var connection = await Open(ct);
		await EnsureServiceTurnSchema(connection, ct);
		await using var command = new SqlCommand(sql, connection);
		foreach (var (name, value) in parameters) command.Parameters.AddWithValue(name, value);
		await using var reader = await command.ExecuteReaderAsync(ct);
		var json = new System.Text.StringBuilder();
		while (await reader.ReadAsync(ct)) if (!reader.IsDBNull(0)) json.Append(reader.GetString(0));
		return json.ToString();
	}

	public Task<string> ServiceTurnBoard(CancellationToken ct) => ServiceTurnJson($"""
		SELECT
			JSON_QUERY((SELECT id,name,prefix FROM dbo.service_turn_departments ORDER BY name FOR JSON PATH)) departments,
			JSON_QUERY((SELECT id,name,department_id departmentId FROM dbo.service_turn_windows ORDER BY name,id FOR JSON PATH)) windows,
			JSON_QUERY((SELECT {TurnFields} {TurnTables} WHERE t.status IN('waiting','called') ORDER BY t.issued_at,t.number FOR JSON PATH)) turns
		FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
		""", ct);

	public async Task<string> PublicServiceTurnBoard(CancellationToken ct)
	{
		var json = await ServiceTurnJson("""
		SELECT CONCAT(d.prefix, '-', CASE WHEN t.number<1000 THEN RIGHT(CONCAT('000',t.number),3) ELSE CONVERT(varchar(20),t.number) END) code,
			d.name department, w.name windowName, t.called_at calledAt
		FROM dbo.service_turns t JOIN dbo.service_turn_departments d ON d.id=t.department_id
		JOIN dbo.service_turn_windows w ON w.id=t.window_id
		WHERE t.status='called' ORDER BY t.called_at DESC,t.id FOR JSON PATH;
		""", ct);
		return string.IsNullOrEmpty(json) ? "[]" : json;
	}

	public Task<string> AddServiceTurnDepartment(string name, string prefix, CancellationToken ct) => ServiceTurnJson(ServiceTurnLock + """
		
		DECLARE @id int=(SELECT id FROM dbo.service_turn_departments WHERE name=@name AND prefix=@prefix);
		IF @id IS NULL AND NOT EXISTS(SELECT 1 FROM dbo.service_turn_departments WHERE name=@name OR prefix=@prefix)
		BEGIN
			INSERT dbo.service_turn_departments(name,prefix) VALUES(@name,@prefix);
			SET @id=CONVERT(int,SCOPE_IDENTITY());
		END;
		COMMIT;
		SELECT id,name,prefix FROM dbo.service_turn_departments WHERE id=@id FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
		""", ct, ("@name", name), ("@prefix", prefix));

	public Task<string> AddServiceTurnWindow(int departmentId, string name, CancellationToken ct) => ServiceTurnJson(ServiceTurnLock + """
		
		DECLARE @id int=(SELECT id FROM dbo.service_turn_windows WHERE department_id=@departmentId AND name=@name);
		IF @id IS NULL AND EXISTS(SELECT 1 FROM dbo.service_turn_departments WHERE id=@departmentId)
		BEGIN
			INSERT dbo.service_turn_windows(department_id,name) VALUES(@departmentId,@name);
			SET @id=CONVERT(int,SCOPE_IDENTITY());
		END;
		COMMIT;
		SELECT id,name,department_id departmentId FROM dbo.service_turn_windows WHERE id=@id FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
		""", ct, ("@departmentId", departmentId), ("@name", name));

	public Task<string> IssueServiceTurn(Guid id, int departmentId, CancellationToken ct) => ServiceTurnJson(ServiceTurnLock + $"""
		
		IF NOT EXISTS(SELECT 1 FROM dbo.service_turns WHERE id=@id) AND EXISTS(SELECT 1 FROM dbo.service_turn_windows WHERE department_id=@departmentId)
		BEGIN
			DECLARE @number bigint=(SELECT COALESCE(MAX(number),0)+1 FROM dbo.service_turns WHERE department_id=@departmentId);
			INSERT dbo.service_turns(id,department_id,number) VALUES(@id,@departmentId,@number);
		END;
		COMMIT;
		SELECT {TurnFields} {TurnTables} WHERE t.id=@id AND t.department_id=@departmentId FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
		""", ct, ("@id", id), ("@departmentId", departmentId));

	public Task<string> UpdateServiceTurn(Guid id, int windowId, string action, CancellationToken ct) => ServiceTurnJson(ServiceTurnLock + $"""
		
		DECLARE @changed bit=0;
		IF @action='next'
		BEGIN
			DECLARE @departmentId int=(SELECT department_id FROM dbo.service_turn_windows WHERE id=@windowId);
			DECLARE @first uniqueidentifier=(SELECT TOP(1) id FROM dbo.service_turns WHERE department_id=@departmentId AND status='waiting' ORDER BY number);
			IF EXISTS(SELECT 1 FROM dbo.service_turns WHERE id=@id AND window_id=@windowId AND status='called')
				SET @changed=1;
			ELSE IF @first=@id AND NOT EXISTS(SELECT 1 FROM dbo.service_turns WHERE window_id=@windowId AND status='called')
			BEGIN
				UPDATE dbo.service_turns SET status='called', window_id=@windowId, called_at=SYSUTCDATETIME() WHERE id=@id;
				SET @changed=1;
			END;
		END
		ELSE
		BEGIN
			UPDATE dbo.service_turns
			SET status=CASE WHEN @action='repeat' THEN status ELSE @action END,
				called_at=CASE WHEN @action='repeat' THEN SYSUTCDATETIME() ELSE called_at END
			WHERE id=@id AND window_id=@windowId AND status='called';
			IF @@ROWCOUNT=1 OR EXISTS(SELECT 1 FROM dbo.service_turns WHERE id=@id AND window_id=@windowId AND status=@action)
				SET @changed=1;
		END;
		COMMIT;
		SELECT {TurnFields} {TurnTables} WHERE t.id=@id AND @changed=1 FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;
		""", ct, ("@id", id), ("@windowId", windowId), ("@action", action));
}
