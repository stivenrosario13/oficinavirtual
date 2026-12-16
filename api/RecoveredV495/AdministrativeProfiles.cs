using System;
using System.Globalization;
using System.Linq;
using System.Text;
using System.Text.Json;

internal static class AdministrativeProfiles
{
	public static bool ApiAllowed(string path)
	{
		if (!path.StartsWith("/api/", StringComparison.OrdinalIgnoreCase))
		{
			return true;
		}
		if (new[] { "/api/admin/login", "/api/admin/logout", "/api/admin/session", "/api/admin/session/restore", "/api/admin/presence", "/api/operational-errors", "/api/version", "/api/health", "/api/license/status", "/api/live/stream" }.Contains(path, StringComparer.OrdinalIgnoreCase))
		{
			return true;
		}
		return new string[8] { "/api/account", "/api/institutional-documents", "/api/administrative-files", "/api/administrative-assets", "/api/warehouse/fulfillment", "/api/incident-ticket-report", "/api/reception-register", "/api/service-turns" }.Any((string prefix) => path.Equals(prefix, StringComparison.OrdinalIgnoreCase) || path.StartsWith(prefix + "/", StringComparison.OrdinalIgnoreCase));
	}

	public static string Login(string login)
	{
		string text = login.Trim().ToLowerInvariant();
		int num = Math.Max(text.LastIndexOf('\\'), text.LastIndexOf('/'));
		if (num >= 0) text = text.Substring(num + 1);
		int num2 = text.IndexOf('@');
		return num2 >= 0 ? text.Substring(0, num2) : text;
	}

	private static string IdentityName(string value)
	{
		string text = value.Trim().ToLowerInvariant().Normalize(NormalizationForm.FormD);
		StringBuilder stringBuilder = new StringBuilder();
		foreach (char c in text) if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark && char.IsLetterOrDigit(c)) stringBuilder.Append(c);
		return stringBuilder.ToString();
	}

	public static bool IsIncidentOperator(string login, string? displayName = null)
	{
		string text = Login(login);
		string text2 = IdentityName(displayName ?? "");
		return text is "yesica.mercedes" or "yessica.mercedes" or "lucianny.gonzalez" or "lucianny.gonzales" || text2 is "yesicamercedes" or "yessicamercedes" or "luciannygonzalez" or "luciannygonzales";
	}

	public static bool CanManageIncidentReports(DocumentActor actor)
	{
		return actor.Role.Equals("Administrator", StringComparison.OrdinalIgnoreCase) ||
			IsIncidentOperator(actor.Login, actor.Name) || HasIncidentOnlyGrant(actor.Login);
	}

	public static bool HasIncidentOnlyGrant(string login) => login.Trim().ToLowerInvariant() is
		"eddi.bono@grupotejeda.local" or "joel.vizcaino@grupotejeda.local";

	public static int IncidentDecisionStage(DocumentActor actor)
	{
		if (actor.Role is "GroupAdministrator" or "GROUP_ADMINISTRATOR" || actor.WarehouseRequestOnly) return 0;
		if (HasIncidentOnlyGrant(actor.Login)) return 2;
		return actor.Login.Trim().ToLowerInvariant() is
			"yessica.mercedes@grupotejeda.local" or "yesica.mercedes@grupotejeda.local" or
			"lucianny.gonzalez@grupotejeda.local" or "lucianny.gonzales@grupotejeda.local" ? 1 : 0;
	}

	public static string? IncidentGrantAction(string path, string method, string login)
	{
		if (method != "POST" || !HasIncidentOnlyGrant(login)) return null;
		string[] segments = path.Trim('/').Split('/');
		if (segments.Length != 5 || segments[0] != "api" || segments[1] != "institutional-documents" ||
			!long.TryParse(segments[2], out long id) || id <= 0) return null;
		if (segments[3] == "incident-tickets" && segments[4] == "decision") return "decision";
		return null;
	}

	public static string[]? Forms(string login)
	{
		switch (Login(login))
		{
		case "gledys.tejeda":
			return new string[15]
			{
				"DEVICE", "PAYMENT", "FLEET", "MODEM", "CONTRACT_REQUEST", "CONTRACT_RENEWAL", "RENTAL_CONTRACT", "RENT_RECEIPT",
				"INCREASE_LETTER", "FUEL_LOG", "GAS_LOG", "GENERAL", "LABOR_BENEFITS_REQUEST", "BLANK_CHECKS_DELIVERY", "SIGNED_BENEFITS_CHECKS_DELIVERY"
			};
		case "emma.mendoza":
			return new string[6] { "SIM", "MARBETE", "DEVICE", "PAYMENT", "FLEET", "MODEM" };
		case "derihan.alisha":
			return new string[5] { "SIM", "MARBETE", "DEVICE", "FLEET", "MODEM" };
		case "whilmaly.sulay":
			return new string[10] { "CONTRACT_REQUEST", "CONTRACT_RENEWAL", "RENTAL_CONTRACT", "RENT_RECEIPT", "INCREASE_LETTER", "GAS_LOG", "GENERAL", "LABOR_BENEFITS_REQUEST", "BLANK_CHECKS_DELIVERY", "SIGNED_BENEFITS_CHECKS_DELIVERY" };
		case "sandra.ramirez":
			return new string[1] { "FUEL_LOG" };
		case "diana.ventura":
		case "emely.figueroa":
			return new string[1] { "CONTRACT_REQUEST" };
		case "yessica.mercedes":
		case "yesica.mercedes":
		case "lucianny.gonzalez":
		case "lucianny.gonzales":
			return new string[1] { "INCIDENT_REPORT" };
		default:
			return null;
		}
	}

	public static bool ChecksBlocked(string login) => Login(login) is "emma.mendoza" or "derihan.alisha";
	public static bool IsReceptionAccount(string login) =>
		Login(login) is "diana.ventura" or "emely.figueroa" or "anelsis.corporan" or "diana.marte";

	public static bool CanConsultAgencyContracts(DocumentActor actor) =>
		actor.Role == "Administrator" || (actor.Role is "Administrative" or "Department") && IsReceptionAccount(actor.Login);

	public static bool CanAuthorize(DocumentActor actor, AdministrativeRequestInfo request) =>
		!IsFleet(request) || Login(actor.Login) == "gledys.tejeda";

	private static bool IsFleet(AdministrativeRequestInfo request) =>
		request.FormType == "FLEET" || (request.FormType is null or "GENERAL") && request.AssetType == "FLOTA";

	public static (string? Serial, string? Line) DeliveryIdentifiers(AdministrativeRequestInfo request)
	{
		if (request.FormData is not JsonElement data || data.ValueKind != JsonValueKind.Object) return (null, null);
		string? Read(string field)
		{
			if (data.TryGetProperty(field, out JsonElement value) && value.ValueKind == JsonValueKind.String &&
				value.GetString()?.Trim() is { Length: > 0 and <= 100 } identifier) return identifier;
			return null;
		}
		return (Read("imei"), request.AssetType == "FLOTA" ? Read("chip") : null);
	}

	public static bool CanRead(DocumentActor actor, AdministrativeRequestInfo request)
	{
		string? form = request.FormType?.ToUpperInvariant();
		if (actor.Role == "GroupAdministrator") return form == "INCIDENT_REPORT";
		string login = Login(actor.Login);
		if (form == "CONTRACT_REQUEST" && actor.Role is ("Administrative" or "Department") && IsReceptionAccount(login))
			return true;
		if (actor.Role != "Administrator")
		{
			if (form is "SIM" or "MARBETE") return login is "emma.mendoza" or "derihan.alisha";
			if (form == "PAYMENT") return login is "emma.mendoza" or "gledys.tejeda";
		}
		if (request.FormType?.Equals("INCIDENT_REPORT", StringComparison.OrdinalIgnoreCase) == true && CanManageIncidentReports(actor)) return true;
		if (request.FormType == "LABOR_BENEFITS_REQUEST")
			return LaborBenefitsWorkflow.CanInspect(actor) || LaborBenefitsWorkflow.CanParticipate(actor);
		if (request.FormType is "BLANK_CHECKS_DELIVERY" or "SIGNED_BENEFITS_CHECKS_DELIVERY")
			return LaborBenefitsWorkflow.CanInspect(actor) || LaborBenefitsWorkflow.CanParticipate(actor);
		string[] array = Forms(actor.Login);
		if (array == null)
		{
			return actor.Role != "Administrative";
		}
		string text = form;
		if ((text == null || text == "GENERAL") ? true : false)
		{
			string assetType = request.AssetType;
			string text2;
			if (assetType == "FLOTA")
			{
				text2 = "FLEET";
			}
			else
			{
				text2 = ((!(assetType == "MODEM")) ? (text ?? "GENERAL") : "MODEM");
			}
			text = text2;
		}
		return Enumerable.Contains(array, text);
	}

	public static bool IsCommonForm(AdministrativeRequestInfo request) =>
		request.FormType is "FLEET" or "MODEM" ||
		((request.FormType is null or "GENERAL") && (request.AssetType is "FLOTA" or "MODEM"));

	public static bool IsContractForm(AdministrativeRequestInfo request) =>
		request.FormType is "CONTRACT_REQUEST" or "CONTRACT_RENEWAL" or "RENTAL_CONTRACT" or "RENT_RECEIPT" or "INCREASE_LETTER";

	public static bool CanReadIncidentReports(DocumentActor actor)
	{
		return CanManageIncidentReports(actor);
	}

	public static bool CanDecideIncidentTickets(DocumentActor actor)
	{
		return actor.Role != "GroupAdministrator" && actor.Role != "GROUP_ADMINISTRATOR" && CanManageIncidentReports(actor);
	}
}
