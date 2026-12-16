using System.Text.Json;
using System.Text.Json.Nodes;

internal static class IncidentDecisionWorkflow
{
    private const string ReviewSeal = "incidentReviewSeal";
    private const string FinalSeal = "incidentFinalSeal";

    public static void RemoveDecisionData(JsonObject data)
    {
        data.Remove(ReviewSeal);
        data.Remove(FinalSeal);
        if (data["rows"] is not JsonArray rows) return;
        foreach (var row in rows.OfType<JsonObject>())
        {
            foreach (var key in new[] { "incidentReview", "decisionStatus", "decisionNote", "decisionBy", "decisionLogin", "decisionUtc", "approvedAmount" })
                row.Remove(key);
        }
    }

    public static bool HasDecisionData(JsonElement data) =>
        data.ValueKind == JsonValueKind.Object && data.TryGetProperty("rows", out var rows) &&
        rows.ValueKind == JsonValueKind.Array && rows.EnumerateArray().Any(row =>
            row.ValueKind == JsonValueKind.Object && (row.TryGetProperty("decisionStatus", out _) || row.TryGetProperty("incidentReview", out _)));

    private static string? StringValue(JsonNode? value) =>
        value is JsonValue node && node.TryGetValue<string>(out var text) ? text : null;

    private static bool Decided(JsonObject row) => StringValue(row["decisionStatus"]) is "APPROVED" or "REJECTED";

    private static JsonObject Seal(DocumentActor actor, DateTime now) =>
        new() { ["name"] = actor.Name, ["login"] = actor.Login, ["at"] = now };

    public static string? Apply(JsonObject data, DocumentActor actor, IncidentTicketDecisionInput input, DateTime now, out string? finalStatus)
    {
        finalStatus = null;
        int stage = AdministrativeProfiles.IncidentDecisionStage(actor);
        if (stage == 0 || stage != input.Stage) return "Tu cuenta no puede decidir en esta etapa del informe.";
        if (input.Status is not ("APPROVED" or "REJECTED")) return "Selecciona Aprobar o Rechazar.";
        string note = input.Note?.Trim() ?? "";
        if (note.Length > 2000) return "El motivo admite hasta 2,000 caracteres.";
        if (input.Status == "REJECTED" && note.Length < 5) return "Indica el motivo del rechazo (mínimo 5 caracteres).";
        if (data["rows"] is not JsonArray rows || input.TicketIndex < 0 || input.TicketIndex >= rows.Count ||
            rows[input.TicketIndex] is not JsonObject row || string.IsNullOrWhiteSpace(StringValue(row["ticketCode"])))
            return "El ticket seleccionado no existe o no tiene número.";
        if (Decided(row)) return "Este ticket ya tiene una decisión final.";
        var active = rows.OfType<JsonObject>().Where(ticket => !string.IsNullOrWhiteSpace(StringValue(ticket["ticketCode"]))).ToArray();

        if (stage == 1)
        {
            if (data[ReviewSeal] != null || row["incidentReview"] != null) return "La revisión de este ticket ya fue registrada.";
            if (input.Status == "APPROVED" && (input.Amount is null or <= 0 or > 1000000000m))
                return "Indica un monto de compensación mayor que cero.";
            var review = Seal(actor, now);
            review["status"] = input.Status;
            review["note"] = note;
            if (input.Status == "APPROVED") review["amount"] = input.Amount!.Value;
            row["incidentReview"] = review;
            if (active.All(ticket => Decided(ticket) || ticket["incidentReview"] is JsonObject))
                data[ReviewSeal] = Seal(actor, now);
            return null;
        }

        if (data[ReviewSeal] is not JsonObject || row["incidentReview"] is not JsonObject prior)
            return "La primera revisión debe quedar sellada antes de autorizar.";
        if (input.Status == "APPROVED" && (StringValue(prior["status"]) != "APPROVED" ||
            prior["amount"] is not JsonValue amountNode || !amountNode.TryGetValue<decimal>(out var amount) || amount <= 0 || amount > 1000000000m))
            return "Solo puedes autorizar la compensación aprobada en la primera revisión.";

        row["decisionStatus"] = input.Status;
        row["decisionNote"] = note;
        row["decisionBy"] = actor.Name;
        row["decisionLogin"] = actor.Login;
        row["decisionUtc"] = now;
        if (input.Status == "APPROVED") row["approvedAmount"] = prior["amount"]!.DeepClone();
        else row.Remove("approvedAmount");
        if (active.All(Decided))
        {
            data[FinalSeal] = Seal(actor, now);
            finalStatus = active.Any(ticket => StringValue(ticket["decisionStatus"]) == "APPROVED") ? "approved" : "rejected";
        }
        return null;
    }
}
