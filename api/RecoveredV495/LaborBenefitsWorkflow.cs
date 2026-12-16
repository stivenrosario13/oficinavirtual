internal record BenefitsAction(string Action, string Label, bool RequiresNote = false);
internal record BenefitsWorkflowView(string StatusLabel, string CurrentDepartment, BenefitsAction[] Actions);

internal static class LaborBenefitsWorkflow
{
    public static bool Applies(InstitutionalFile d) => d.Area == "communications" && d.Channel == "requirements"
        && d.AdministrativeRequest?.FormType == "LABOR_BENEFITS_REQUEST";

    public static bool CanParticipate(DocumentActor actor) =>
        actor.Allowed && !actor.WarehouseRequestOnly && !AdministrativeProfiles.ChecksBlocked(actor.Login) &&
        (actor.Role is "Department" or "HumanResources" or "Administrative" ||
         actor.Role == "Administrator" && actor.AssignedDepartment is not null) &&
        actor.Department is "Recursos Humanos" or "Contabilidad" or "Administración" or "Caja";

    public static bool CanCreate(DocumentActor actor) =>
        CanInspect(actor) || CanParticipate(actor) && actor.Department is "Recursos Humanos" or "Administración";

    public static bool CanInspect(DocumentActor actor) =>
        actor.Role == "Administrator" && actor.Allowed && !actor.WarehouseRequestOnly && !AdministrativeProfiles.ChecksBlocked(actor.Login);

    public static bool CanAccess(InstitutionalFile document, DocumentActor actor) =>
        !document.Trashed && (CanInspect(actor) || CanParticipate(actor)) &&
        (InstitutionalFile.SameUser(document.OwnerUserName, actor.Id) ||
         InstitutionalFile.SameUser(document.RecipientUserName, actor.Id) ||
         document.SharedWith.Any(share => share.RecipientUserName is not null && InstitutionalFile.SameUser(share.RecipientUserName, actor.Id)) ||
         CanParticipate(actor) && (document.Recipient(actor) || document.Shared(actor)));

    public static string State(InstitutionalFile d) => d.Status switch
    {
        "received" or "approved" when d.RecipientDepartment == "Contabilidad" => "accounting_review",
        "received" or "approved" when d.RecipientDepartment == "Administración" => "preparing_checks",
        "received" or "approved" when d.RecipientDepartment == "Caja" => "cashier_received",
        "pending" when d.RecipientDepartment == "Administración" => "pending_administration",
        "pending" when d.RecipientDepartment == "Caja" => "pending_cashier",
        _ => d.Status
    };

    public static string Label(string state) => state switch
    {
        "pending" => "Enviada a Contabilidad",
        "accounting_review" => "En revisión de Contabilidad",
        "pending_administration" => "Pendiente de Administrativo",
        "preparing_checks" => "Cheques en preparación",
        "checks_ready" => "Cheques listos para entrega",
        "checks_authorized" => "Cheques autorizados para Caja",
        "pending_cashier" => "Cheques enviados a Caja",
        "cashier_received" => "Recibidos en Caja · pendiente de pago",
        "paid" => "Pago completado",
        "correction_requested" => "Devuelta para corrección",
        "cancelled" => "Solicitud anulada",
        _ => "Pendiente de revisión"
    };

    private static bool Operator(InstitutionalFile d, DocumentActor a, string department) =>
        a.Department == department && d.RecipientDepartment == department && d.Recipient(a);

    public static BenefitsWorkflowView View(InstitutionalFile d, DocumentActor a)
    {
        var state = State(d);
        BenefitsAction[] actions = [];
        if (CanParticipate(a) && CanAccess(d, a))
        {
            if (Operator(d, a, "Contabilidad")) actions = state switch
            {
                "pending" => [new("benefits-receive", "Iniciar revisión contable")],
                "accounting_review" => [new("benefits-send-administration", "Validar y enviar a Administrativo"),
                    new("benefits-return", "Devolver para corrección", true)],
                _ => []
            };
            if (Operator(d, a, "Administración")) actions = state switch
            {
                "pending_administration" => [new("benefits-receive", "Recibir e iniciar preparación")],
                "preparing_checks" => [new("benefits-ready", "Registrar cheques preparados", true)],
                "checks_ready" => [new("benefits-authorize-checks", "Autorizar cheques para Caja")],
                "checks_authorized" => [new("benefits-send-cashier", "Enviar cheques autorizados a Caja", true)],
                _ => actions
            };
            if (Operator(d, a, "Caja")) actions = state switch
            {
                "pending_cashier" => [new("benefits-receive", "Confirmar recepción de cheques")],
                "cashier_received" => [new("benefits-paid", "Registrar pago completado", true)],
                _ => actions
            };
            if (state == "correction_requested" && InstitutionalFile.SameUser(a.Id, d.OwnerUserName))
                actions = [new("benefits-resubmit", "Reenviar solicitud corregida", true)];
        }
        return new(Label(state), d.RecipientDepartment ?? "Contabilidad", actions);
    }

    private static void KeepReadAccess(InstitutionalFile d, string department)
    {
        if (!d.SharedWith.Any(s => s.RecipientUserName == null && s.RecipientDepartment == department))
            d.SharedWith.Add(new DocumentAccess(Math.Max(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                d.SharedWith.Select(s => s.Id).DefaultIfEmpty().Max() + 1), null, department, false, DateTime.UtcNow));
    }

    public static void Initialize(InstitutionalFile d)
    {
        if (Applies(d) && d.Department is "Recursos Humanos" or "Administración") KeepReadAccess(d, d.Department);
    }

    public static string? Apply(InstitutionalFile d, DocumentActor a, string action, InstitutionalAction input)
    {
        if (!Applies(d)) return "El documento no es una solicitud de prestaciones.";
        if (!d.Accessible(a)) return "No tienes acceso a esta solicitud.";
        if (action == "receive") action = "benefits-receive";
        BenefitsAction? choice = View(d, a).Actions.SingleOrDefault(c => c.Action == action);
        if (choice == null) return "Esta acción no corresponde al estado actual o a tu departamento. Actualiza la solicitud.";
        string note = input.Note?.Trim() ?? "";
        if (note.Length > 2000 || (choice.RequiresNote && note.Length < 5))
            return "Indica el detalle, los números de cheques o la referencia del pago (5 a 2,000 caracteres).";
        string previous = State(d), destination = d.RecipientDepartment!;
        if (action == "benefits-receive" && previous == "pending_cashier" &&
            !string.Equals(input.SealQr?.Trim(), $"REAL-CHEQUES|{d.Id}|{d.AdministrativeRequest!.Number}", StringComparison.Ordinal))
            return "Escanea el QR del sello AUTORIZADO de esta solicitud para confirmar la recepción en Caja.";
        string next = action switch
        {
            "benefits-receive" => previous switch { "pending" => "accounting_review", "pending_administration" => "preparing_checks", _ => "cashier_received" },
            "benefits-send-administration" => "pending_administration",
            "benefits-ready" => "checks_ready",
            "benefits-authorize-checks" => "checks_authorized",
            "benefits-send-cashier" => "pending_cashier",
            "benefits-paid" => "paid",
            "benefits-return" => "correction_requested",
            _ => "pending"
        };
        if (action == "benefits-send-administration") destination = "Administración";
        if (action == "benefits-send-cashier") destination = "Caja";
        if (action == "benefits-return") destination = d.Department;
        if (action == "benefits-resubmit") destination = "Contabilidad";
        var now = DateTime.UtcNow;
        d.History.Add(new InstitutionalEvent(action, a.Name, a.Login, now, previous, d.ReceiptCode,
            d.ReceiverLogin, d.ReceivedUtc, d.ReceiptSignature, Note: $"{choice.Label}. {note}".Trim()));
        KeepReadAccess(d, d.Department);
        KeepReadAccess(d, d.RecipientDepartment!);
        if (destination != d.RecipientDepartment || action == "benefits-resubmit")
        {
            d.RecipientDepartment = destination;
            d.RecipientUserName = action == "benefits-return" ? d.OwnerUserName : null;
            d.SentUtc = now;
            d.ReceivedUtc = null; d.ReceivedByUserName = null; d.ReceiverDisplayName = null;
            d.ReceiverLogin = null; d.ReceiptSignature = null; d.ReceiptCode = null; d.VerificationToken = null;
        }
        if (action == "benefits-receive")
        {
            d.ReceivedUtc = now; d.ReceivedByUserName = a.Id;
            d.ReceiverDisplayName = a.Name; d.ReceiverLogin = a.Login;
            d.ReceiptSignature = input.SignatureData;
            d.ReceiptCode = $"REAL-REC-{now:yyyyMMdd}-{d.Id:D6}";
            d.VerificationToken = Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(24)).ToLowerInvariant();
        }
        d.Status = next;
        d.CorrectionNote = note;
        d.DecisionBy = a.Name + " · " + a.Login;
        d.DecisionUtc = now;
        return null;
    }
}
