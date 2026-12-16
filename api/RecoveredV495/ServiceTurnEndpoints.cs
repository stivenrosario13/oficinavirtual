using System.Security.Claims;

internal record ServiceTurnIssue(Guid Id, int DepartmentId);
internal record ServiceTurnDept(string? Name, string? Prefix);
internal record ServiceTurnWindow(int DepartmentId, string? Name);
internal record ServiceTurnAction(Guid TurnId, int WindowId, string? Action);

internal static class ServiceTurnEndpoints
{
	public static void MapServiceTurnEndpoints(this WebApplication app)
	{
		app.MapGet("/api/service-turns/public", async (HttpContext context, Database db, CancellationToken ct) =>
		{
			context.Response.Headers.CacheControl = "no-store";
			return Json(await db.PublicServiceTurnBoard(ct));
		}).AllowAnonymous();

		var queue = app.MapGroup("/api/service-turns").RequireAuthorization("PortalUser", "ReceptionRegister");
		queue.AddEndpointFilter(async (context, next) =>
		{
			var http = context.HttpContext;
			http.Response.Headers.CacheControl = "private, no-store";
			return string.IsNullOrWhiteSpace(http.User.FindFirstValue(ClaimTypes.NameIdentifier))
				? Results.Forbid() : await next(context);
		});
		queue.MapGet("/board", async (Database db, CancellationToken ct) => Json(await db.ServiceTurnBoard(ct)));
		queue.MapPost("/departments", async (ServiceTurnDept input, Database db, CancellationToken ct) =>
		{
			var name = input.Name?.Trim() ?? "";
			var prefix = input.Prefix?.Trim().ToUpperInvariant() ?? "";
			if (name.Length is < 2 or > 80 || prefix.Length is < 2 or > 6 || !prefix.All(char.IsAsciiLetterOrDigit))
				return Results.BadRequest(new { error = "Escribe el nombre y un prefijo de 2 a 6 letras o números." });
			var data = await db.AddServiceTurnDepartment(name, prefix, ct);
			return Result(data, "Ya existe un departamento con ese nombre o prefijo.");
		});
		queue.MapPost("/windows", async (ServiceTurnWindow input, Database db, CancellationToken ct) =>
		{
			var name = input.Name?.Trim() ?? "";
			if (name.Length is < 1 or > 60 || input.DepartmentId <= 0)
				return Results.BadRequest(new { error = "Escribe el nombre de la ventanilla y selecciona un departamento." });
			var data = await db.AddServiceTurnWindow(input.DepartmentId, name, ct);
			return Result(data, "El departamento seleccionado ya no está disponible.");
		});
		queue.MapPost("/issue", async (ServiceTurnIssue input, Database db, CancellationToken ct) =>
		{
			if (input.Id == Guid.Empty || input.DepartmentId <= 0)
				return Results.BadRequest(new { error = "Selecciona un departamento para emitir el turno." });
			return Result(await db.IssueServiceTurn(input.Id, input.DepartmentId, ct), "No se pudo emitir el turno para este departamento.");
		});
		queue.MapPost("/actions", async (ServiceTurnAction input, Database db, CancellationToken ct) =>
		{
			if (input.TurnId == Guid.Empty || input.WindowId <= 0 || input.Action is not ("next" or "repeat" or "completed" or "absent"))
				return Results.BadRequest(new { error = "La acción del turno no es válida." });
			return Result(await db.UpdateServiceTurn(input.TurnId, input.WindowId, input.Action, ct),
				"La fila cambió o la ventanilla está ocupada. Revisa los turnos actualizados.");
		});
	}

	private static IResult Json(string json) => Results.Content(json, "application/json");
	private static IResult Result(string json, string error) => string.IsNullOrWhiteSpace(json) ? Results.Conflict(new { error }) : Json(json);
}
