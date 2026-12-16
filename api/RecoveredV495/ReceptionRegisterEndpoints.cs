using System.Globalization;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.WebUtilities;

internal record ReceptionActor(string Id, string Name);
internal record ReceptionVisitInput(Guid Id, string? Visitor, string? Organization, string? Host, string? Purpose, string? Department,
	string? Cedula = null, string? Photo = null, string? Badge = null);
internal record ReceptionEventInput(Guid Id, string? Kind, string? Title, string? Location, DateTimeOffset? StartsAt, DateTimeOffset? EndsAt,
	string? Notes, int? Expected = null);
internal record ReceptionAttendanceInput(int? Expected, int? Attended, DateTime? AttendanceRecordedAt);
internal record ReceptionAttendeeInput(string? Cedula, string? Name, string? Photo = null);
internal record ReceptionPadronInput(string? Cedula);

internal static class ReceptionRegisterEndpoints
{
	private const string JuntaWisePadronUrl = "https://api.cgindustry.com/consulta/padron";
	private const int MaxPhotoBytes = 512 * 1024;
	private static readonly HashSet<string> Badges = new(StringComparer.Ordinal)
		{ "visitor", "vip", "lead", "manager", "assistant", "secretary", "technology", "general-services" };

	public static bool CanUseReception(ClaimsPrincipal user) =>
		(user.IsInRole("Administrative") || user.IsInRole("Department")) &&
		user.FindFirstValue("must_change_password") != "true" &&
		AdministrativeProfiles.IsReceptionAccount(user.Identity?.Name ?? "");

	public static bool CanViewReception(ClaimsPrincipal user) =>
		CanUseReception(user) || user.IsInRole("Administrator") && user.FindFirstValue("must_change_password") != "true";

	public static void MapReceptionRegisterEndpoints(this WebApplication app)
	{
		var reception = app.MapGroup("/api/reception-register").RequireAuthorization("PortalUser", "ReceptionRegister");
		reception.AddEndpointFilter(async (context, next) =>
		{
			var http = context.HttpContext;
			http.Response.Headers.CacheControl = "private, no-store";
			if (string.IsNullOrWhiteSpace(http.User.FindFirstValue(ClaimTypes.NameIdentifier)))
				return Results.Forbid();
			return await next(context);
		});
		reception.MapGet("/visits", async (string? status, string? date, string? search, int? page, Database db, CancellationToken ct) =>
		{
			if (!TryFilters(date, search, page, out var filters) || status is not (null or "" or "present" or "departed"))
				return Results.BadRequest(new { error = "Revisa los filtros de visitas." });
			return Results.Ok(await db.ReceptionVisits(status, filters, ct));
		});
		reception.MapPost("/padron", LookupPadron).RequireRateLimiting("reception-padron");
		reception.MapPost("/visits", async (ReceptionVisitInput input, HttpContext context, Database db, CancellationToken ct) =>
		{
			var rawCedula = Clean(input.Cedula);
			var visit = input with { Visitor = Clean(input.Visitor), Organization = Clean(input.Organization), Host = Clean(input.Host),
				Purpose = Clean(input.Purpose), Department = Clean(input.Department), Cedula = NormalizeCedula(rawCedula), Badge = Clean(input.Badge) ?? "visitor" };
			if (visit.Id == Guid.Empty || !Valid(visit.Visitor, 150, true) || !Valid(visit.Organization, 150) ||
				!Valid(visit.Host, 150, true) || !Valid(visit.Purpose, 300, true) || !Valid(visit.Department, 150))
				return Results.UnprocessableEntity(new { error = "Completa el nombre del visitante, a quién visita y el motivo." });
			if (rawCedula != null && visit.Cedula == null)
				return Results.UnprocessableEntity(new { error = "Escribe los 11 dígitos de la cédula." });
			if (!Badges.Contains(visit.Badge))
				return Results.UnprocessableEntity(new { error = "Selecciona un tipo de etiqueta válido." });
			var photo = DecodePhoto(input.Photo);
			if (Clean(input.Photo) != null && photo == null)
				return Results.UnprocessableEntity(new { error = "La foto debe ser JPG o PNG y pesar hasta 512 KB." });
			return await db.AddReceptionVisit(visit, Actor(context), ct, photo)
				? Results.Ok(new { id = visit.Id })
				: Results.Conflict(new { error = "Esta entrada ya se registró con otros datos. Actualiza la lista." });
		});
		reception.MapGet("/visits/{id:guid}/photo", async (Guid id, Database db, CancellationToken ct) =>
		{
			var photo = await db.ReceptionVisitPhoto(id, ct);
			return photo != null && PhotoType(photo) is { } mime ? Results.File(photo, mime) : Results.NotFound();
		});
		reception.MapPut("/visits/{id:guid}/exit", async (Guid id, HttpContext context, Database db, CancellationToken ct) =>
		{
			var visit = await db.RegisterReceptionExit(id, Actor(context), ct);
			return visit is null ? Results.NotFound(new { error = "No se encontró la visita." }) : Results.Ok(visit);
		});
		reception.MapDelete("/visits/{id:guid}", async (Guid id, Database db, CancellationToken ct) =>
		{
			await db.DeleteReceptionVisit(id, ct);
			return Results.Ok(new { id });
		}).RequireRateLimiting("sensitive-write");
		reception.MapGet("/events", async (string? date, string? search, int? page, Database db, CancellationToken ct) =>
		{
			if (!TryFilters(date, search, page, out var filters))
				return Results.BadRequest(new { error = "Revisa los filtros de eventos y actividades." });
			return Results.Ok(await db.ReceptionEvents(filters, ct));
		});
		reception.MapPost("/events", async (ReceptionEventInput input, HttpContext context, Database db, CancellationToken ct) =>
		{
			var entry = input with { Title = Clean(input.Title), Location = Clean(input.Location), Notes = Clean(input.Notes) };
			if (entry.Id == Guid.Empty || entry.Kind is not ("event" or "activity") || !Valid(entry.Title, 150, true) ||
				!Valid(entry.Location, 150) || !Valid(entry.Notes, 1000) || entry.StartsAt is not { } starts ||
				starts.Year is < 2000 or > 9998 || entry.EndsAt is { } ends && (ends.Year is < 2000 or > 9998 ||
					ends.UtcTicks / TimeSpan.TicksPerMillisecond <= starts.UtcTicks / TimeSpan.TicksPerMillisecond))
				return Results.UnprocessableEntity(new { error = "Indica el tipo, el título y la fecha de inicio. Si agregas una hora de fin, debe ser posterior al inicio." });
			if (entry.Expected is < 0 or > 1000000)
				return Results.UnprocessableEntity(new { error = "La cantidad prevista debe estar entre 0 y 1,000,000." });
			return await db.AddReceptionEvent(entry, Actor(context), ct)
				? Results.Ok(new { id = entry.Id })
				: Results.Conflict(new { error = "Este registro ya existe con otros datos. Actualiza la lista." });
		});
		reception.MapPut("/events/{id:guid}/attendance", async (Guid id, ReceptionAttendanceInput input, HttpContext context, Database db, CancellationToken ct) =>
		{
			if (input.Expected is null or < 0 or > 1000000 || input.Attended is null or < 0 or > 1000000)
				return Results.UnprocessableEntity(new { error = "Indica la cantidad prevista y la cantidad de asistentes." });
			var result = await db.UpdateReceptionAttendance(id, input, Actor(context), ct);
			if (result.Entry == null) return Results.NotFound(new { error = "No se encontró el evento o actividad." });
			if (!result.Updated) return Results.Conflict(new { error = "Otra persona actualizó la asistencia. Actualiza la lista antes de guardar." });
			return Results.Ok(result.Entry);
		});
		reception.MapGet("/events/{id:guid}/attendees", async (Guid id, string? search, int? page, Database db, CancellationToken ct) =>
		{
			if (!TryFilters(null, search, page, out var filters)) return Results.BadRequest(new { error = "Revisa los filtros de asistentes." });
			return Results.Ok(await db.ReceptionAttendees(id, filters, ct));
		});
		reception.MapGet("/events/{id:guid}/attendees/{attendeeId:guid}/photo", async (Guid id, Guid attendeeId, Database db, CancellationToken ct) =>
		{
			var photo = await db.ReceptionAttendeePhoto(id, attendeeId, ct);
			return photo != null && PhotoType(photo) is { } mime ? Results.File(photo, mime) : Results.NotFound();
		});
		reception.MapPost("/events/{id:guid}/attendees", async (Guid id, ReceptionAttendeeInput input, HttpContext context, Database db, CancellationToken ct) =>
		{
			var cedula = NormalizeCedula(input.Cedula);
			var name = Clean(input.Name);
			if (cedula == null || !Valid(name, 150, true))
				return Results.UnprocessableEntity(new { error = "Indica la cédula de 11 dígitos y el nombre de la persona." });
			var photo = DecodePhoto(input.Photo);
			if (Clean(input.Photo) != null && photo == null)
				return Results.UnprocessableEntity(new { error = "La foto debe ser JPG o PNG y pesar hasta 512 KB." });
			var result = await db.AddReceptionAttendee(id, cedula, name!, Actor(context), ct, photo);
			if (result.Entry == null) return Results.NotFound(new { error = "No se encontró el evento o actividad." });
			if (result.Entry.ConcludedAt.HasValue) return Results.Conflict(new { error = "El evento ya está concluido." });
			if (!result.Added) return Results.Conflict(new { error = "Esta cédula ya tiene asistencia registrada en este evento." });
			return Results.Ok(result.Entry);
		}).RequireRateLimiting("sensitive-write");
		reception.MapPut("/events/{id:guid}/attendees/{attendeeId:guid}", async (Guid id, Guid attendeeId, ReceptionAttendeeInput input, HttpContext context, Database db, CancellationToken ct) =>
		{
			var cedula = NormalizeCedula(input.Cedula);
			var name = Clean(input.Name);
			if (cedula == null || !Valid(name, 150, true))
				return Results.UnprocessableEntity(new { error = "Indica la cédula de 11 dígitos y el nombre de la persona." });
			return await ChangeAttendees(db, context, id, attendeeId, "edit", ct, cedula, name);
		}).RequireRateLimiting("sensitive-write");
		reception.MapDelete("/events/{id:guid}/attendees/{attendeeId:guid}", (Guid id, Guid attendeeId, HttpContext context, Database db, CancellationToken ct) =>
			ChangeAttendees(db, context, id, attendeeId, "delete", ct)).RequireRateLimiting("sensitive-write");
		reception.MapPut("/events/{id:guid}/attendees/{attendeeId:guid}/exit", (Guid id, Guid attendeeId, HttpContext context, Database db, CancellationToken ct) =>
			ChangeAttendees(db, context, id, attendeeId, "exit", ct)).RequireRateLimiting("sensitive-write");
		reception.MapPut("/events/{id:guid}/attendees/exit-all", (Guid id, HttpContext context, Database db, CancellationToken ct) =>
			ChangeAttendees(db, context, id, null, "exit-all", ct)).RequireRateLimiting("sensitive-write");
		reception.MapPut("/events/{id:guid}/conclude", (Guid id, HttpContext context, Database db, CancellationToken ct) =>
			ChangeAttendees(db, context, id, null, "conclude", ct)).RequireRateLimiting("sensitive-write");
	}

	private static async Task<IResult> ChangeAttendees(Database db, HttpContext context, Guid id, Guid? attendeeId, string action,
		CancellationToken ct, string? cedula = null, string? name = null)
	{
		var result = await db.ChangeReceptionAttendees(id, attendeeId, action, Actor(context), cedula, name, ct);
		if (result.Entry == null) return Results.NotFound(new { error = "No se encontró el evento o actividad." });
		return result.Outcome switch
		{
			"missing" => Results.NotFound(new { error = "No se encontró el asistente en este evento." }),
			"duplicate" => Results.Conflict(new { error = "Esta cédula ya tiene asistencia registrada en este evento." }),
			_ => Results.Ok(result.Entry)
		};
	}

	private static async Task<IResult> LookupPadron(ReceptionPadronInput input, IConfiguration config, IHttpClientFactory clients, CancellationToken ct)
	{
		var cedula = NormalizeCedula(input.Cedula);
		if (cedula == null)
			return Results.UnprocessableEntity(new { error = "Escribe los 11 dígitos de la cédula." });
		// Keep the provider server-side and allow deployment-specific overrides.
		if (!Uri.TryCreate(config["Reception:PadronUrl"] ?? JuntaWisePadronUrl, UriKind.Absolute, out var provider) ||
			provider.Scheme != Uri.UriSchemeHttps || provider.UserInfo.Length != 0)
			return Results.Json(new { error = "El padrón aún no está configurado. Puedes registrar el nombre manualmente." }, statusCode: 503);
		try
		{
			using var client = clients.CreateClient("reception-padron");
			using var response = await client.GetAsync(QueryHelpers.AddQueryString(provider.AbsoluteUri, "cedula", cedula), ct);
			if (response.StatusCode == System.Net.HttpStatusCode.NotFound) return PadronNotFound();
			response.EnsureSuccessStatusCode();
			await using var content = await response.Content.ReadAsStreamAsync(ct);
			using var json = await JsonDocument.ParseAsync(content, cancellationToken: ct);
			if (json.RootElement.ValueKind != JsonValueKind.Object || !json.RootElement.TryGetProperty("data", out var rows) ||
				rows.ValueKind != JsonValueKind.Array) return PadronUnavailable();
			foreach (var row in rows.EnumerateArray())
			{
				if (row.ValueKind != JsonValueKind.Object) continue;
				var returnedId = PadronField(row, "Cedula", "cedula");
				if (returnedId != null && string.Concat(returnedId.Where(char.IsAsciiDigit)) != cedula) continue;
				var name = string.Join(' ', new[] { PadronField(row, "Nombres", "nombres"), PadronField(row, "Apellido1", "apellido1"),
					PadronField(row, "Apellido2", "apellido2") }.OfType<string>());
				if (name.Length is > 0 and <= 150)
				{
					var photo = PadronPhoto(row);
					return Results.Ok(new { name, photo = photo == null ? null : $"data:{PhotoType(photo)};base64,{Convert.ToBase64String(photo)}" });
				}
			}
			return PadronNotFound();
		}
		catch (Exception ex) when (ex is HttpRequestException or JsonException || ex is OperationCanceledException && !ct.IsCancellationRequested)
		{
			return PadronUnavailable();
		}
	}

	private static string? NormalizeCedula(string? input)
	{
		var raw = input?.Trim();
		if (raw is null || raw.Length is < 11 or > 16 || raw.Any(c => !char.IsAsciiDigit(c) && c is not ('-' or ' '))) return null;
		var digits = string.Concat(raw.Where(char.IsAsciiDigit));
		return digits.Length == 11 ? digits : null;
	}

	private static byte[]? PadronPhoto(JsonElement row)
	{
		if (!row.TryGetProperty("FOTO", out var value) && !row.TryGetProperty("foto", out value) &&
			!row.TryGetProperty("Foto", out value)) return null;
		if (value.ValueKind == JsonValueKind.String) return DecodePhoto(value.GetString());
		if (value.ValueKind != JsonValueKind.Object ||
			(!value.TryGetProperty("data", out var array) && !value.TryGetProperty("Data", out array)) ||
			array.ValueKind != JsonValueKind.Array || array.GetArrayLength() is < 4 or > MaxPhotoBytes) return null;
		var bytes = new byte[array.GetArrayLength()];
		var index = 0;
		foreach (var element in array.EnumerateArray())
		{
			if (element.ValueKind != JsonValueKind.Number || !element.TryGetByte(out bytes[index++])) return null;
		}
		return PhotoType(bytes) == null ? null : bytes;
	}

	private static byte[]? DecodePhoto(string? value)
	{
		if (string.IsNullOrWhiteSpace(value)) return null;
		var data = value.AsSpan().Trim();
		if (data.StartsWith("data:", StringComparison.OrdinalIgnoreCase))
		{
			var comma = data.IndexOf(',');
			if (comma < 0 || !data[..comma].EndsWith(";base64", StringComparison.OrdinalIgnoreCase)) return null;
			data = data[(comma + 1)..];
		}
		if (data.Length > ((MaxPhotoBytes + 2) / 3) * 4) return null;
		var bytes = new byte[Math.Min(MaxPhotoBytes, data.Length * 3 / 4)];
		if (!Convert.TryFromBase64Chars(data, bytes, out var count) || PhotoType(bytes.AsSpan(0, count)) == null) return null;
		return bytes.AsSpan(0, count).ToArray();
	}

	private static string? PhotoType(ReadOnlySpan<byte> bytes)
	{
		if (bytes.Length >= 4 && bytes[0] == 0xff && bytes[1] == 0xd8 && bytes[2] == 0xff) return "image/jpeg";
		if (bytes.StartsWith(new byte[] { 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a })) return "image/png";
		return null;
	}

	private static string? PadronField(JsonElement row, string name, string alternate) =>
		(row.TryGetProperty(name, out var value) || row.TryGetProperty(alternate, out value)) && value.ValueKind == JsonValueKind.String
			? Clean(value.GetString()) : null;

	private static IResult PadronNotFound() =>
		Results.NotFound(new { error = "No se encontró la cédula. Puedes registrar el nombre manualmente." });

	private static IResult PadronUnavailable() =>
		Results.Json(new { error = "El padrón no está disponible en este momento. Puedes registrar el nombre manualmente." }, statusCode: 503);

	private static ReceptionActor Actor(HttpContext http) => new(http.User.FindFirstValue(ClaimTypes.NameIdentifier)!,
		http.User.FindFirstValue("display_name") ?? http.User.Identity!.Name!);

	private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
	private static bool Valid(string? value, int length, bool required = false) => value == null ? !required : value.Length <= length;

	private static bool TryFilters(string? date, string? search, int? page, out ReceptionFilters filters)
	{
		filters = new(null, null, Clean(search), page ?? 0);
		if (filters.Page is < 0 or > int.MaxValue / 25 || !Valid(filters.Search, 150)) return false;
		if (string.IsNullOrEmpty(date)) return true;
		if (!DateOnly.TryParseExact(date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var day) ||
			day.Year is < 2000 or > 9998) return false;
		var start = new DateTimeOffset(day.ToDateTime(TimeOnly.MinValue), TimeSpan.FromHours(-4)).UtcDateTime;
		filters = filters with { Start = start, End = start.AddDays(1) };
		return true;
	}
}
