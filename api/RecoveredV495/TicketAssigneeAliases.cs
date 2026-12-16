using Microsoft.Data.SqlClient;

internal sealed partial class Database
{
    private static readonly SemaphoreSlim TicketAssigneeAliasLock = new(1, 1);
    private static bool ticketAssigneeAliasesNormalized;

    private static async Task NormalizeTicketAssigneeAliases(SqlConnection connection, CancellationToken ct)
    {
        if (ticketAssigneeAliasesNormalized) return;
        await TicketAssigneeAliasLock.WaitAsync(ct);
        try
        {
            if (ticketAssigneeAliasesNormalized) return;
            const string sql = """
                ;WITH matches AS (
                    SELECT t.id,
                           MIN(CONVERT(nvarchar(80),u.id)) canonical_id,
                           COUNT_BIG(*) match_count
                    FROM dbo.support_tickets t
                    INNER JOIN dbo.admin_users u ON
                        LOWER(LTRIM(RTRIM(t.assigned_technician_id))) IN (
                            LOWER(LTRIM(RTRIM(u.email))),
                            LOWER(LEFT(LTRIM(RTRIM(u.email)),CHARINDEX('@',LTRIM(RTRIM(u.email))+'@')-1)),
                            LOWER(LTRIM(RTRIM(u.display_name))))
                    WHERE NULLIF(LTRIM(RTRIM(t.assigned_technician_id)),'') IS NOT NULL
                      AND LTRIM(RTRIM(t.assigned_technician_id))<>LTRIM(RTRIM(CONVERT(nvarchar(80),u.id)))
                    GROUP BY t.id
                )
                UPDATE ticket
                   SET assigned_technician_id=matches.canonical_id,
                       updated_at=CASE WHEN ticket.updated_at IS NULL THEN SYSUTCDATETIME() ELSE ticket.updated_at END
                FROM dbo.support_tickets ticket
                INNER JOIN matches ON matches.id=ticket.id AND matches.match_count=1;
                """;
            await using var command = new SqlCommand(sql, connection);
            await command.ExecuteNonQueryAsync(ct);
            ticketAssigneeAliasesNormalized = true;
        }
        finally
        {
            TicketAssigneeAliasLock.Release();
        }
    }
}
