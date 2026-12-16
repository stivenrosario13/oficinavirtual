internal static class WarehouseRequestEditing
{
	private static bool PrincipalAdministrator(DocumentActor actor) =>
		actor.Role == "Administrator" && string.Equals(actor.Login.Trim(), "admin@local.com", StringComparison.OrdinalIgnoreCase);

	public static bool Editor(DocumentActor actor) =>
		!actor.WarehouseRequestOnly &&
		(PrincipalAdministrator(actor) || AdministrativeProfiles.Login(actor.Login) is "diorly.abreu" or "ana.rodriguez");

	public static bool CanEdit(InstitutionalFile document, DocumentActor actor) =>
		Editor(actor) && (!PrincipalAdministrator(actor) || InstitutionalFile.SameUser(document.OwnerUserName, actor.Id)) &&
		!document.Trashed && document.WarehouseRequest is not null && document.RecipientDepartment == "Almacén" &&
		document.WarehouseDelivery is null && document.WarehouseAssigned.Count == 0 &&
		document.Status is "pending" or "received" or "correction_requested" or "rejected" or "approved";
}
