using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Routing;
using Microsoft.Data.SqlClient;

internal static class OperationalActionAudit
{
    private static readonly HashSet<string> ExcludedRoutes = new(StringComparer.OrdinalIgnoreCase)
    {
        "/api/admin/login", "/api/admin/logout", "/api/admin/session/restore", "/api/admin/presence",
        "/api/admin/session", "/api/version", "/api/health", "/api/license/status", "/api/live/stream",
        "/api/manager-team-members", "/api/department-audit", "/api/department-audit/daily-access",
        "/api/operational-errors", "/api/notifications/state", "/api/push/test", "/api/push/subscriptions",
    };

    public static string? RouteToAudit(HttpContext context)
    {
        return IsWrite(context.Request.Method) ? OperationalRoute(context) : null;
    }

    private static bool IsWrite(string method) => method is "POST" or "PUT" or "PATCH" or "DELETE";

    public static string? FailureRoute(HttpContext context, int status) =>
        status >= 500 || (IsWrite(context.Request.Method) && status is 400 or 403 or 404 or 409 or 413 or 415 or 422 or 429)
            ? OperationalRoute(context)
            : null;

    private static string? OperationalRoute(HttpContext context)
    {
        if (context.User.Identity?.IsAuthenticated != true ||
            context.GetEndpoint() is not RouteEndpoint endpoint ||
            endpoint.RoutePattern.RawText is not { Length: > 0 and <= 240 } route ||
            !route.StartsWith("/api/", StringComparison.OrdinalIgnoreCase) || ExcludedRoutes.Contains(route))
            return null;

        // Keep the server's route template, never request data or parameter values.
        return route;
    }
}

internal sealed partial class Database
{
    public async Task RecordOperationalAction(ClaimsPrincipal user, string method, string route, int status, CancellationToken ct)
    {
        var actor = user.Identity?.Name;
        if (string.IsNullOrWhiteSpace(actor)) return;
        var department = OperationalErrorScope.Department(user);
        var data = JsonSerializer.Serialize(new { department, reference = route, detail = $"Respuesta HTTP {status}." });
        await using var connection = await Open(ct);
        await using var command = new SqlCommand("""
            INSERT dbo.audit_log(entity_type,entity_id,action,after_data,actor_email)
            VALUES('operational_action',CONVERT(nvarchar(36),NEWID()),@action,@data,@actor);
            """, connection);
        command.Parameters.AddWithValue("@action", "API_" + method);
        command.Parameters.AddWithValue("@data", data);
        command.Parameters.AddWithValue("@actor", actor);
        await command.ExecuteNonQueryAsync(ct);
    }

    public Task RecordFailedOperationalAction(ClaimsPrincipal user, string method, string route, int status, Exception? exception, CancellationToken ct)
    {
        var reason = exception switch
        {
            SqlException sql => $"Error de base de datos · SQL {sql.Number}",
            StorageServiceException => "Error de almacenamiento",
            _ => status switch
            {
                400 or 413 or 415 or 422 => "El servidor rechazó los datos de la operación",
                403 => "La cuenta no tiene acceso a la operación",
                404 => "El registro o la operación solicitada no está disponible",
                409 => "La operación entró en conflicto con el estado del registro",
                429 => "Se alcanzó el límite temporal de solicitudes",
                503 => "Servicio no disponible",
                _ => "No se pudo completar la operación",
            },
        };
        return RecordOperationalError(new("API_FAILURE", $"{reason} (HTTP {status}).", $"{method} {route}"), user, ct);
    }
}
