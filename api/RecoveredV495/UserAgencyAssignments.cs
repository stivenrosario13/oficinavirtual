using System.Data;
using System.Text.Json;
using Microsoft.Data.SqlClient;

internal sealed partial class Database
{
    internal record AssignableAgency(Guid Id, string Codigo, string Terminal, string Grupo, bool IsActive);

    private static async Task EnsureUserAgencyAssignments(SqlConnection connection, CancellationToken ct)
    {
        const string sql = """
            IF OBJECT_ID(N'dbo.admin_user_agencies',N'U') IS NULL
            BEGIN TRY
                CREATE TABLE dbo.admin_user_agencies(
                    user_id char(36) NOT NULL,
                    agency_id char(36) NOT NULL,
                    CONSTRAINT PK_admin_user_agencies PRIMARY KEY(user_id,agency_id)
                );
            END TRY
            BEGIN CATCH
                IF ERROR_NUMBER() <> 2714 THROW;
            END CATCH;
            IF OBJECT_ID(N'dbo.admin_user_sport_agencies',N'U') IS NULL
            BEGIN TRY
                CREATE TABLE dbo.admin_user_sport_agencies(
                    user_id char(36) NOT NULL,
                    agency_id char(36) NOT NULL,
                    CONSTRAINT PK_admin_user_sport_agencies PRIMARY KEY(user_id,agency_id)
                );
            END TRY
            BEGIN CATCH
                IF ERROR_NUMBER() <> 2714 THROW;
            END CATCH;
            """;
        await using var command = new SqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync(ct);
    }

    public async Task<List<AssignableAgency>> AdminAgencyCatalog(CancellationToken ct)
    {
        await using var connection = await Open(ct);
        await using var command = new SqlCommand("""
            SELECT TRY_CONVERT(uniqueidentifier,id),codigo,terminal,COALESCE(grupo,N''),is_active
            FROM dbo.agencies WHERE TRY_CONVERT(uniqueidentifier,id) IS NOT NULL
            ORDER BY grupo,terminal,codigo;
            """, connection);
        await using var reader = await command.ExecuteReaderAsync(ct);
        var agencies = new List<AssignableAgency>();
        while (await reader.ReadAsync(ct))
            agencies.Add(new(reader.GetGuid(0), reader.GetString(1), reader.GetString(2), reader.GetString(3), reader.GetBoolean(4)));
        return agencies;
    }

    private const string SportAgencyNameMatch = "UPPER(COALESCE(a.terminal,N'')) LIKE N'%SPORT%'";

    private static string AgencyAssignmentTable(bool sportOnly) =>
        sportOnly ? "dbo.admin_user_sport_agencies" : "dbo.admin_user_agencies";

    private static async Task<Dictionary<Guid,List<Guid>>> ReadIndividualAgencies(SqlConnection connection, Guid? userId, CancellationToken ct, bool sportOnly = false)
    {
        string select = "SELECT user_id,agency_id FROM " + AgencyAssignmentTable(sportOnly);
        await using var command = new SqlCommand(userId.HasValue ? select + " WHERE user_id=@user" : select, connection);
        if (userId.HasValue) command.Parameters.Add("@user", SqlDbType.Char, 36).Value = userId.Value.ToString();
        await using var reader = await command.ExecuteReaderAsync(ct);
        var assignments = new Dictionary<Guid,List<Guid>>();
        while (await reader.ReadAsync(ct))
        {
            var id = Guid.Parse(reader.GetString(0));
            if (!assignments.TryGetValue(id, out var agencies)) assignments[id] = agencies = new();
            agencies.Add(Guid.Parse(reader.GetString(1)));
        }
        return assignments;
    }

    private static async Task ReplaceIndividualAgencies(SqlConnection connection, SqlTransaction transaction, Guid userId, List<Guid>? requested, CancellationToken ct, bool sportOnly = false)
    {
        if (requested is null) return;
        string table = AgencyAssignmentTable(sportOnly);
        string eligibility = sportOnly ? $"OR NOT ({SportAgencyNameMatch})" : "";
        string sql = $"""
            DECLARE @selected TABLE (id char(36) PRIMARY KEY);
            INSERT INTO @selected SELECT DISTINCT CONVERT(char(36),[value]) FROM OPENJSON(@selection);
            IF EXISTS(
                SELECT 1 FROM @selected s LEFT JOIN dbo.agencies a ON a.id=s.id
                WHERE (a.id IS NULL OR ISNULL(a.is_active,0)=0 {eligibility}) AND NOT EXISTS(
                    SELECT 1 FROM {table} old WHERE old.user_id=@user AND old.agency_id=s.id
                )
            ) THROW 51058, 'Una agencia seleccionada no está disponible.', 1;
            DELETE FROM {table} WHERE user_id=@user;
            INSERT INTO {table}(user_id,agency_id) SELECT @user,id FROM @selected;
            """;
        await using var command = new SqlCommand(sql, connection, transaction);
        command.Parameters.Add("@user", SqlDbType.Char, 36).Value = userId.ToString();
        command.Parameters.Add("@selection", SqlDbType.NVarChar, -1).Value = JsonSerializer.Serialize(requested);
        await command.ExecuteNonQueryAsync(ct);
    }

    // Catalog and creation use the same union of complete groups and individual agencies.
    private static string AgencySelectionScope(string user, string supervisor) => $"""
        (({supervisor}=0
          AND NOT EXISTS(SELECT 1 FROM dbo.admin_user_groups assigned WHERE assigned.user_id={user})
          AND NOT EXISTS(SELECT 1 FROM dbo.admin_user_agencies assigned WHERE assigned.user_id={user})
          AND NOT EXISTS(SELECT 1 FROM dbo.admin_user_sport_agencies assigned WHERE assigned.user_id={user}))
         OR EXISTS(SELECT 1 FROM dbo.admin_user_groups ug WHERE ug.user_id={user} AND ug.group_name=a.grupo)
         OR {IndividualAgencyMatch(user)})
        """;

    private static string IndividualAgencyMatch(string user) =>
        $"""
        (EXISTS(SELECT 1 FROM dbo.admin_user_agencies ua WHERE ua.user_id={user} AND ua.agency_id=a.id)
         OR ({SportAgencyNameMatch} AND EXISTS(
             SELECT 1 FROM dbo.admin_user_sport_agencies sport WHERE sport.user_id={user} AND sport.agency_id=a.id
         )))
        """;
}
