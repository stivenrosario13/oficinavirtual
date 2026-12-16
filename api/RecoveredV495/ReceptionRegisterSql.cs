using System.Data;
using Microsoft.Data.SqlClient;

internal sealed record ReceptionFilters(DateTime? Start, DateTime? End, string? Search, int Page);
internal sealed record ReceptionPage<T>(IReadOnlyList<T> Items, bool HasMore);
internal sealed record ReceptionVisit(Guid Id, string Visitor, string? Organization, string Host, string Purpose,
	DateTime ArrivedAt, DateTime? DepartedAt, string ArrivedBy, string? DepartedBy, string? Department,
	string? Cedula, string Badge, bool HasPhoto);
internal sealed record ReceptionEvent(Guid Id, string Kind, string Title, string? Location,
	DateTime StartsAt, DateTime? EndsAt, string? Notes, DateTime RecordedAt, string RecordedBy,
	int? Expected, int? Attended, DateTime? AttendanceRecordedAt, string? AttendanceRecordedBy, DateTime? ConcludedAt);
internal sealed record ReceptionAttendee(Guid Id, string Cedula, string Name, DateTime RegisteredAt, string RegisteredBy, bool HasPhoto,
	DateTime? DepartedAt, string? DepartedBy);

internal sealed partial class Database
{
	private const int ReceptionPageSize = 25;
	private readonly SemaphoreSlim receptionSchemaLock = new(1, 1);
	private volatile bool receptionSchemaReady;

	private async Task EnsureReceptionSchema(SqlConnection connection, CancellationToken ct)
	{
		if (receptionSchemaReady) return;
		await receptionSchemaLock.WaitAsync(ct);
		try
		{
			if (receptionSchemaReady) return;
			await using var command = new SqlCommand("""
				SET XACT_ABORT ON;
				BEGIN TRANSACTION;
				DECLARE @lock int;
				EXEC @lock = sys.sp_getapplock @Resource=N'oficina-reception-register',@LockMode=N'Exclusive',@LockOwner=N'Transaction',@LockTimeout=8000;
				IF @lock<0 THROW 50001, 'No se pudo preparar el registro de recepción.', 1;
				IF OBJECT_ID(N'dbo.reception_visits',N'U') IS NULL
				BEGIN
					CREATE TABLE dbo.reception_visits(
						id uniqueidentifier NOT NULL PRIMARY KEY, visitor nvarchar(150) NOT NULL, organization nvarchar(150) NULL,
						host nvarchar(150) NOT NULL, purpose nvarchar(300) NOT NULL,
						arrived_at datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(), arrived_by_id nvarchar(80) NOT NULL, arrived_by nvarchar(200) NOT NULL,
						departed_at datetime2(3) NULL, departed_by_id nvarchar(80) NULL, departed_by nvarchar(200) NULL,
						CONSTRAINT CK_reception_visit_times CHECK(departed_at IS NULL OR departed_at>=arrived_at));
					CREATE INDEX IX_reception_visits_arrival ON dbo.reception_visits(arrived_at DESC,id DESC);
					CREATE INDEX IX_reception_visits_departure ON dbo.reception_visits(departed_at,arrived_at DESC,id DESC);
				END;
				IF COL_LENGTH(N'dbo.reception_visits', N'department') IS NULL
					ALTER TABLE dbo.reception_visits ADD department nvarchar(150) NULL;
				IF COL_LENGTH(N'dbo.reception_visits', N'cedula') IS NULL
					ALTER TABLE dbo.reception_visits ADD cedula varchar(11) NULL;
				IF COL_LENGTH(N'dbo.reception_visits', N'badge') IS NULL
					ALTER TABLE dbo.reception_visits ADD badge varchar(20) NULL;
				IF COL_LENGTH(N'dbo.reception_visits', N'photo') IS NULL
					ALTER TABLE dbo.reception_visits ADD photo varbinary(max) NULL;
				IF OBJECT_ID(N'dbo.reception_events',N'U') IS NULL
				BEGIN
					CREATE TABLE dbo.reception_events(
						id uniqueidentifier NOT NULL PRIMARY KEY, kind varchar(10) NOT NULL, title nvarchar(150) NOT NULL,
						location nvarchar(150) NULL, starts_at datetime2(3) NOT NULL, ends_at datetime2(3) NULL, notes nvarchar(1000) NULL,
						recorded_at datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(), recorded_by_id nvarchar(80) NOT NULL, recorded_by nvarchar(200) NOT NULL,
						CONSTRAINT CK_reception_event_kind CHECK(kind IN('event','activity')),
						CONSTRAINT CK_reception_event_times CHECK(ends_at IS NULL OR ends_at>starts_at));
					CREATE INDEX IX_reception_events_start ON dbo.reception_events(starts_at DESC,id DESC);
				END;
				IF COL_LENGTH(N'dbo.reception_events', N'expected') IS NULL
					ALTER TABLE dbo.reception_events ADD expected int NULL, attended int NULL, attendance_recorded_at datetime2(3) NULL,
						attendance_recorded_by_id nvarchar(80) NULL, attendance_recorded_by nvarchar(200) NULL;
				IF OBJECT_ID(N'dbo.reception_event_attendees',N'U') IS NULL
				BEGIN
					CREATE TABLE dbo.reception_event_attendees(
						event_id uniqueidentifier NOT NULL REFERENCES dbo.reception_events(id), cedula varchar(11) NOT NULL,
						name nvarchar(150) NOT NULL, registered_at datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
						registered_by nvarchar(200) NOT NULL, registered_by_id nvarchar(80) NOT NULL,
						PRIMARY KEY(event_id,cedula));
					CREATE INDEX IX_reception_attendees_recent ON dbo.reception_event_attendees(event_id,registered_at DESC,cedula);
				END;
				IF COL_LENGTH(N'dbo.reception_event_attendees', N'attendance_id') IS NULL
					ALTER TABLE dbo.reception_event_attendees ADD attendance_id uniqueidentifier NOT NULL
						CONSTRAINT DF_reception_attendance_id DEFAULT NEWID() WITH VALUES;
				IF COL_LENGTH(N'dbo.reception_event_attendees', N'photo') IS NULL
					ALTER TABLE dbo.reception_event_attendees ADD photo varbinary(max) NULL;
				IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.reception_event_attendees') AND name=N'UX_reception_attendance_id')
					EXEC(N'CREATE UNIQUE INDEX UX_reception_attendance_id ON dbo.reception_event_attendees(attendance_id)');
				IF COL_LENGTH(N'dbo.reception_events', N'concluded_at') IS NULL
					ALTER TABLE dbo.reception_events ADD concluded_at datetime2(3) NULL, concluded_by_id nvarchar(80) NULL, concluded_by nvarchar(200) NULL;
				IF COL_LENGTH(N'dbo.reception_event_attendees', N'departed_at') IS NULL
					ALTER TABLE dbo.reception_event_attendees ADD departed_at datetime2(3) NULL, departed_by_id nvarchar(80) NULL, departed_by nvarchar(200) NULL;
				COMMIT;
				""", connection);
			await command.ExecuteNonQueryAsync(ct);
			receptionSchemaReady = true;
		}
		finally { receptionSchemaLock.Release(); }
	}

	public async Task<ReceptionPage<ReceptionVisit>> ReceptionVisits(string? status, ReceptionFilters filters, CancellationToken ct)
	{
		await using var connection = await Open(ct);
		await EnsureReceptionSchema(connection, ct);
		await using var command = new SqlCommand("""
			SELECT id,visitor,organization,host,purpose,arrived_at,departed_at,arrived_by,departed_by,department,cedula,
				COALESCE(badge,'visitor'),CAST(CASE WHEN photo IS NULL THEN 0 ELSE 1 END AS bit)
			FROM dbo.reception_visits
			WHERE (@status='' OR (@status='present' AND departed_at IS NULL) OR (@status='departed' AND departed_at IS NOT NULL))
				AND (@start IS NULL OR (arrived_at>=@start AND arrived_at<@end) OR (departed_at>=@start AND departed_at<@end))
				AND (@recordId IS NOT NULL AND id=@recordId OR @recordId IS NULL AND
					(@search IS NULL OR CHARINDEX(@search,CONCAT(visitor,N' ',organization,N' ',department,N' ',host,N' ',purpose,N' ',cedula))>0))
			ORDER BY arrived_at DESC,id DESC OFFSET @skip ROWS FETCH NEXT @take ROWS ONLY;
			""", connection);
		command.Parameters.Add("@status", SqlDbType.VarChar, 10).Value = status ?? "";
		AddReceptionQrFilter(command, filters, "REALVISITA");
		AddReceptionFilters(command, filters);
		return await ReadReceptionPage(command, ReadReceptionVisit, ct);
	}

	public async Task<bool> AddReceptionVisit(ReceptionVisitInput visit, ReceptionActor actor, CancellationToken ct, byte[]? photo = null)
	{
		await using var connection = await Open(ct);
		await EnsureReceptionSchema(connection, ct);
		await using var command = new SqlCommand("""
			SET XACT_ABORT ON;
			BEGIN TRANSACTION;
			IF NOT EXISTS(SELECT 1 FROM dbo.reception_visits WITH(UPDLOCK,HOLDLOCK) WHERE id=@id)
				INSERT INTO dbo.reception_visits(id,visitor,organization,host,purpose,arrived_by_id,arrived_by,department,cedula,badge,photo)
				VALUES(@id,@visitor,@organization,@host,@purpose,@actorId,@actorName,@department,@cedula,@badge,@photo);
			SELECT COUNT(*) FROM dbo.reception_visits WHERE id=@id AND arrived_by_id=@actorId
				AND visitor=@visitor AND ISNULL(organization,N'')=ISNULL(@organization,N'') AND host=@host AND purpose=@purpose
				AND ISNULL(department,N'')=ISNULL(@department,N'') AND ISNULL(cedula,'')=ISNULL(@cedula,'')
				AND COALESCE(badge,'visitor')=@badge AND ((photo IS NULL AND @photo IS NULL) OR (DATALENGTH(photo)=DATALENGTH(@photo) AND photo=@photo));
			COMMIT;
			""", connection);
		AddReceptionActor(command, visit.Id, actor);
		ReceptionText(command, "@visitor", visit.Visitor, 150);
		ReceptionText(command, "@organization", visit.Organization, 150);
		ReceptionText(command, "@host", visit.Host, 150);
		ReceptionText(command, "@purpose", visit.Purpose, 300);
		ReceptionText(command, "@department", visit.Department, 150);
		command.Parameters.Add("@cedula", SqlDbType.VarChar, 11).Value = (object?)visit.Cedula ?? DBNull.Value;
		command.Parameters.Add("@badge", SqlDbType.VarChar, 20).Value = visit.Badge ?? "visitor";
		command.Parameters.Add("@photo", SqlDbType.VarBinary, -1).Value = (object?)photo ?? DBNull.Value;
		return (int)(await command.ExecuteScalarAsync(ct))! == 1;
	}

	public async Task<ReceptionVisit?> RegisterReceptionExit(Guid id, ReceptionActor actor, CancellationToken ct)
	{
		await using var connection = await Open(ct);
		await EnsureReceptionSchema(connection, ct);
		await using var command = new SqlCommand("""
			UPDATE dbo.reception_visits SET departed_at=SYSUTCDATETIME(),departed_by_id=@actorId,departed_by=@actorName
			WHERE id=@id AND departed_at IS NULL;
			SELECT id,visitor,organization,host,purpose,arrived_at,departed_at,arrived_by,departed_by,department,cedula,
				COALESCE(badge,'visitor'),CAST(CASE WHEN photo IS NULL THEN 0 ELSE 1 END AS bit) FROM dbo.reception_visits WHERE id=@id;
			""", connection);
		AddReceptionActor(command, id, actor);
		await using var reader = await command.ExecuteReaderAsync(ct);
		return await reader.ReadAsync(ct) ? ReadReceptionVisit(reader) : null;
	}

	public async Task DeleteReceptionVisit(Guid id, CancellationToken ct)
	{
		await using var connection = await Open(ct);
		await EnsureReceptionSchema(connection, ct);
		await using var command = new SqlCommand("DELETE FROM dbo.reception_visits WHERE id=@id;", connection);
		command.Parameters.Add("@id", SqlDbType.UniqueIdentifier).Value = id;
		await command.ExecuteNonQueryAsync(ct);
	}

	public async Task<byte[]?> ReceptionVisitPhoto(Guid id, CancellationToken ct)
	{
		await using var connection = await Open(ct);
		await EnsureReceptionSchema(connection, ct);
		await using var command = new SqlCommand("SELECT photo FROM dbo.reception_visits WHERE id=@id;", connection);
		command.Parameters.Add("@id", SqlDbType.UniqueIdentifier).Value = id;
		return await command.ExecuteScalarAsync(ct) as byte[];
	}

	public async Task<ReceptionPage<ReceptionEvent>> ReceptionEvents(ReceptionFilters filters, CancellationToken ct)
	{
		await using var connection = await Open(ct);
		await EnsureReceptionSchema(connection, ct);
		await using var command = new SqlCommand("""
			SELECT id,kind,title,location,starts_at,ends_at,notes,recorded_at,recorded_by,expected,attended,attendance_recorded_at,attendance_recorded_by,concluded_at
			FROM dbo.reception_events
			WHERE (@start IS NULL OR (starts_at<@end AND COALESCE(ends_at,starts_at)>=@start))
				AND (@search IS NULL OR CHARINDEX(@search,CONCAT(title,N' ',location,N' ',notes))>0)
			ORDER BY starts_at DESC,id DESC OFFSET @skip ROWS FETCH NEXT @take ROWS ONLY;
			""", connection);
		AddReceptionFilters(command, filters);
		return await ReadReceptionPage(command, ReadReceptionEvent, ct);
	}

	public async Task<bool> AddReceptionEvent(ReceptionEventInput entry, ReceptionActor actor, CancellationToken ct)
	{
		await using var connection = await Open(ct);
		await EnsureReceptionSchema(connection, ct);
		await using var command = new SqlCommand("""
			SET XACT_ABORT ON;
			BEGIN TRANSACTION;
			IF NOT EXISTS(SELECT 1 FROM dbo.reception_events WITH(UPDLOCK,HOLDLOCK) WHERE id=@id)
				INSERT INTO dbo.reception_events(id,kind,title,location,starts_at,ends_at,notes,recorded_by_id,recorded_by,expected)
				VALUES(@id,@kind,@title,@location,@starts,@ends,@notes,@actorId,@actorName,@expected);
			SELECT COUNT(*) FROM dbo.reception_events WHERE id=@id AND recorded_by_id=@actorId AND kind=@kind
				AND title=@title AND ISNULL(location,N'')=ISNULL(@location,N'') AND starts_at=@starts
				AND ((ends_at IS NULL AND @ends IS NULL) OR ends_at=@ends) AND ISNULL(notes,N'')=ISNULL(@notes,N'')
				AND (expected=@expected OR (expected IS NULL AND @expected IS NULL));
			COMMIT;
			""", connection);
		AddReceptionActor(command, entry.Id, actor);
		command.Parameters.Add("@kind", SqlDbType.VarChar, 10).Value = entry.Kind!;
		ReceptionText(command, "@title", entry.Title, 150);
		ReceptionText(command, "@location", entry.Location, 150);
		ReceptionText(command, "@notes", entry.Notes, 1000);
		ReceptionDate(command, "@starts", entry.StartsAt?.UtcDateTime);
		ReceptionDate(command, "@ends", entry.EndsAt?.UtcDateTime);
		command.Parameters.Add("@expected", SqlDbType.Int).Value = (object?)entry.Expected ?? DBNull.Value;
		return (int)(await command.ExecuteScalarAsync(ct))! == 1;
	}

	public async Task<(ReceptionEvent? Entry, bool Updated)> UpdateReceptionAttendance(Guid id, ReceptionAttendanceInput input, ReceptionActor actor, CancellationToken ct)
	{
		await using var connection = await Open(ct);
		await EnsureReceptionSchema(connection, ct);
		await using var command = new SqlCommand("""
			SET XACT_ABORT ON;
			BEGIN TRANSACTION;
			DECLARE @now datetime2(3)=SYSUTCDATETIME();
			UPDATE dbo.reception_events SET expected=@expected,attended=@attended,
				attendance_recorded_at=CASE WHEN attendance_recorded_at>=@now THEN DATEADD(millisecond,1,attendance_recorded_at) ELSE @now END,
				attendance_recorded_by_id=@actorId,attendance_recorded_by=@actorName
			WHERE id=@id AND (attendance_recorded_at=@previous OR (attendance_recorded_at IS NULL AND @previous IS NULL))
				AND @attended >= (SELECT COUNT(*) FROM dbo.reception_event_attendees WHERE event_id=@id);
			DECLARE @updated bit=CAST(@@ROWCOUNT AS bit);
			SELECT id,kind,title,location,starts_at,ends_at,notes,recorded_at,recorded_by,expected,attended,attendance_recorded_at,attendance_recorded_by,concluded_at,@updated
			FROM dbo.reception_events WHERE id=@id;
			COMMIT;
			""", connection);
		AddReceptionActor(command, id, actor);
		command.Parameters.Add("@expected", SqlDbType.Int).Value = input.Expected!.Value;
		command.Parameters.Add("@attended", SqlDbType.Int).Value = input.Attended!.Value;
		ReceptionDate(command, "@previous", input.AttendanceRecordedAt);
		await using var reader = await command.ExecuteReaderAsync(ct);
		if (!await reader.ReadAsync(ct)) return (null, false);
		var result = (ReadReceptionEvent(reader), reader.GetBoolean(14));
		await reader.NextResultAsync(ct);
		return result;
	}

	public async Task<ReceptionPage<ReceptionAttendee>> ReceptionAttendees(Guid id, ReceptionFilters filters, CancellationToken ct)
	{
		await using var connection = await Open(ct);
		await EnsureReceptionSchema(connection, ct);
		await using var command = new SqlCommand("""
			SELECT attendance_id,cedula,name,registered_at,registered_by,CAST(CASE WHEN photo IS NULL THEN 0 ELSE 1 END AS bit),departed_at,departed_by
			FROM dbo.reception_event_attendees WHERE event_id=@id
				AND (@recordId IS NOT NULL AND attendance_id=@recordId OR @recordId IS NULL AND
					(@search IS NULL OR CHARINDEX(@search,CONCAT(name,N' ',cedula))>0))
			ORDER BY registered_at DESC,cedula OFFSET @skip ROWS FETCH NEXT @take ROWS ONLY;
			""", connection);
		command.Parameters.Add("@id", SqlDbType.UniqueIdentifier).Value = id;
		AddReceptionQrFilter(command, filters, "REALASISTENTE");
		AddReceptionFilters(command, filters);
		return await ReadReceptionPage(command, reader => new ReceptionAttendee(reader.GetGuid(0), reader.GetString(1), reader.GetString(2),
			ReceptionTime(reader, 3), reader.GetString(4), reader.GetBoolean(5), ReceptionTimeOrNull(reader, 6), ReceptionText(reader, 7)), ct);
	}

	public async Task<byte[]?> ReceptionAttendeePhoto(Guid eventId, Guid attendeeId, CancellationToken ct)
	{
		await using var connection = await Open(ct);
		await EnsureReceptionSchema(connection, ct);
		await using var command = new SqlCommand("SELECT photo FROM dbo.reception_event_attendees WHERE event_id=@id AND attendance_id=@attendeeId;", connection);
		command.Parameters.Add("@id", SqlDbType.UniqueIdentifier).Value = eventId;
		command.Parameters.Add("@attendeeId", SqlDbType.UniqueIdentifier).Value = attendeeId;
		return await command.ExecuteScalarAsync(ct) as byte[];
	}

	public async Task<(ReceptionEvent? Entry, bool Added)> AddReceptionAttendee(Guid id, string cedula, string name, ReceptionActor actor, CancellationToken ct, byte[]? photo = null)
	{
		await using var connection = await Open(ct);
		await EnsureReceptionSchema(connection, ct);
		await using var command = new SqlCommand("""
			SET XACT_ABORT ON;
			BEGIN TRANSACTION;
			DECLARE @added bit=0, @now datetime2(3)=SYSUTCDATETIME();
			IF EXISTS(SELECT 1 FROM dbo.reception_events WITH(UPDLOCK,HOLDLOCK) WHERE id=@id AND concluded_at IS NULL)
				AND NOT EXISTS(SELECT 1 FROM dbo.reception_event_attendees WHERE event_id=@id AND cedula=@cedula)
			BEGIN
				INSERT INTO dbo.reception_event_attendees(event_id,cedula,name,registered_by,registered_by_id,photo)
				VALUES(@id,@cedula,@name,@actorName,@actorId,@photo);
				DECLARE @identified int=(SELECT COUNT(*) FROM dbo.reception_event_attendees WHERE event_id=@id);
				UPDATE dbo.reception_events SET attended=CASE WHEN attended>=@identified THEN attended ELSE @identified END,
					attendance_recorded_at=CASE WHEN attendance_recorded_at>=@now THEN DATEADD(millisecond,1,attendance_recorded_at) ELSE @now END,
					attendance_recorded_by_id=@actorId,attendance_recorded_by=@actorName WHERE id=@id;
				SET @added=1;
			END;
			SELECT id,kind,title,location,starts_at,ends_at,notes,recorded_at,recorded_by,expected,attended,attendance_recorded_at,attendance_recorded_by,concluded_at,@added
			FROM dbo.reception_events WHERE id=@id;
			COMMIT;
			""", connection);
		AddReceptionActor(command, id, actor);
		command.Parameters.Add("@cedula", SqlDbType.VarChar, 11).Value = cedula;
		command.Parameters.Add("@photo", SqlDbType.VarBinary, -1).Value = (object?)photo ?? DBNull.Value;
		ReceptionText(command, "@name", name, 150);
		await using var reader = await command.ExecuteReaderAsync(ct);
		if (!await reader.ReadAsync(ct)) return (null, false);
		var result = (ReadReceptionEvent(reader), reader.GetBoolean(14));
		await reader.NextResultAsync(ct);
		return result;
	}

	public async Task<(ReceptionEvent? Entry, string Outcome)> ChangeReceptionAttendees(Guid id, Guid? attendeeId, string action,
		ReceptionActor actor, string? cedula, string? name, CancellationToken ct)
	{
		await using var connection = await Open(ct);
		await EnsureReceptionSchema(connection, ct);
		await using var command = new SqlCommand("""
			SET XACT_ABORT ON;
			BEGIN TRANSACTION;
			DECLARE @now datetime2(3)=SYSUTCDATETIME(), @outcome varchar(12)='ok';
			IF EXISTS(SELECT 1 FROM dbo.reception_events WITH(UPDLOCK,HOLDLOCK) WHERE id=@id)
			BEGIN
				IF @attendeeId IS NOT NULL AND NOT EXISTS(SELECT 1 FROM dbo.reception_event_attendees WHERE event_id=@id AND attendance_id=@attendeeId)
					SET @outcome='missing';
				ELSE IF @action='edit'
				BEGIN
					IF EXISTS(SELECT 1 FROM dbo.reception_event_attendees WHERE event_id=@id AND cedula=@cedula AND attendance_id<>@attendeeId)
						SET @outcome='duplicate';
					ELSE
						UPDATE dbo.reception_event_attendees SET name=@name,photo=CASE WHEN cedula=@cedula THEN photo ELSE NULL END,cedula=@cedula
						WHERE event_id=@id AND attendance_id=@attendeeId;
				END
				ELSE IF @action='delete'
				BEGIN
					DELETE FROM dbo.reception_event_attendees WHERE event_id=@id AND attendance_id=@attendeeId;
					DECLARE @identified int=(SELECT COUNT(*) FROM dbo.reception_event_attendees WHERE event_id=@id);
					UPDATE dbo.reception_events SET attended=CASE WHEN attended>@identified THEN attended-1 ELSE @identified END,
						attendance_recorded_at=CASE WHEN attendance_recorded_at>=@now THEN DATEADD(millisecond,1,attendance_recorded_at) ELSE @now END,
						attendance_recorded_by_id=@actorId,attendance_recorded_by=@actorName WHERE id=@id;
				END
				ELSE IF @action IN ('exit','exit-all','conclude')
				BEGIN
					UPDATE dbo.reception_event_attendees
					SET departed_at=CASE WHEN registered_at>@now THEN registered_at ELSE @now END, departed_by_id=@actorId, departed_by=@actorName
					WHERE event_id=@id AND departed_at IS NULL AND (@attendeeId IS NULL OR attendance_id=@attendeeId);
					IF @action='conclude'
						UPDATE dbo.reception_events SET concluded_at=@now,concluded_by_id=@actorId,concluded_by=@actorName WHERE id=@id AND concluded_at IS NULL;
				END
			END;
			COMMIT;
			SELECT id,kind,title,location,starts_at,ends_at,notes,recorded_at,recorded_by,expected,attended,attendance_recorded_at,attendance_recorded_by,concluded_at,@outcome
			FROM dbo.reception_events WHERE id=@id;
			""", connection);
		AddReceptionActor(command, id, actor);
		command.Parameters.Add("@attendeeId", SqlDbType.UniqueIdentifier).Value = (object?)attendeeId ?? DBNull.Value;
		command.Parameters.Add("@action", SqlDbType.VarChar, 12).Value = action;
		command.Parameters.Add("@cedula", SqlDbType.VarChar, 11).Value = (object?)cedula ?? DBNull.Value;
		ReceptionText(command, "@name", name, 150);
		await using var reader = await command.ExecuteReaderAsync(ct);
		return await reader.ReadAsync(ct) ? (ReadReceptionEvent(reader), reader.GetString(14)) : (null, "missing");
	}

	private static void AddReceptionActor(SqlCommand command, Guid id, ReceptionActor actor)
	{
		command.Parameters.Add("@id", SqlDbType.UniqueIdentifier).Value = id;
		ReceptionText(command, "@actorId", actor.Id, 80);
		ReceptionText(command, "@actorName", actor.Name, 200);
	}

	private static void AddReceptionQrFilter(SqlCommand command, ReceptionFilters filters, string prefix)
	{
		var search = filters.Search ?? "";
		var recordId = search.StartsWith(prefix, StringComparison.OrdinalIgnoreCase) &&
			Guid.TryParseExact(search.AsSpan(prefix.Length), "N", out var id) ? (object)id : DBNull.Value;
		command.Parameters.Add("@recordId", SqlDbType.UniqueIdentifier).Value = recordId;
	}

	private static void AddReceptionFilters(SqlCommand command, ReceptionFilters filters)
	{
		ReceptionDate(command, "@start", filters.Start);
		ReceptionDate(command, "@end", filters.End);
		ReceptionText(command, "@search", filters.Search, 150);
		command.Parameters.Add("@skip", SqlDbType.Int).Value = filters.Page * ReceptionPageSize;
		command.Parameters.Add("@take", SqlDbType.Int).Value = ReceptionPageSize + 1;
	}

	private static async Task<ReceptionPage<T>> ReadReceptionPage<T>(SqlCommand command, Func<SqlDataReader, T> read, CancellationToken ct)
	{
		var items = new List<T>(ReceptionPageSize);
		await using var reader = await command.ExecuteReaderAsync(ct);
		while (items.Count < ReceptionPageSize && await reader.ReadAsync(ct)) items.Add(read(reader));
		return new(items, items.Count == ReceptionPageSize && await reader.ReadAsync(ct));
	}

	private static ReceptionVisit ReadReceptionVisit(SqlDataReader reader) => new(reader.GetGuid(0), reader.GetString(1),
		ReceptionText(reader, 2), reader.GetString(3), reader.GetString(4), ReceptionTime(reader, 5),
		ReceptionTimeOrNull(reader, 6), reader.GetString(7), ReceptionText(reader, 8), ReceptionText(reader, 9),
		ReceptionText(reader, 10), reader.GetString(11), reader.GetBoolean(12));

	private static ReceptionEvent ReadReceptionEvent(SqlDataReader reader) => new(reader.GetGuid(0), reader.GetString(1),
		reader.GetString(2), ReceptionText(reader, 3), ReceptionTime(reader, 4), ReceptionTimeOrNull(reader, 5),
		ReceptionText(reader, 6), ReceptionTime(reader, 7), reader.GetString(8),
		reader.IsDBNull(9) ? null : reader.GetInt32(9), reader.IsDBNull(10) ? null : reader.GetInt32(10),
		ReceptionTimeOrNull(reader, 11), ReceptionText(reader, 12), ReceptionTimeOrNull(reader, 13));

	private static DateTime ReceptionTime(SqlDataReader reader, int index) => DateTime.SpecifyKind(reader.GetDateTime(index), DateTimeKind.Utc);
	private static DateTime? ReceptionTimeOrNull(SqlDataReader reader, int index) => reader.IsDBNull(index) ? null : ReceptionTime(reader, index);
	private static string? ReceptionText(SqlDataReader reader, int index) => reader.IsDBNull(index) ? null : reader.GetString(index);
	private static void ReceptionText(SqlCommand command, string name, string? value, int length) =>
		command.Parameters.Add(name, SqlDbType.NVarChar, length).Value = (object?)value ?? DBNull.Value;
	private static void ReceptionDate(SqlCommand command, string name, DateTime? value)
	{
		var parameter = command.Parameters.Add(name, SqlDbType.DateTime2);
		parameter.Scale = 3;
		parameter.Value = (object?)value ?? DBNull.Value;
	}
}
