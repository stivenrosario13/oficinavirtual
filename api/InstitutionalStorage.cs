using System.Text.Json;

partial class Database
{
    // Hydrate only after the existing department/folder/recipient checks succeeded.
    static async Task<InstitutionalFile> HydrateInstitutionalFile(InstitutionalFile document, CancellationToken ct)
    {
        document.ReceiptSignature = await ReadDataUrlOrKeepReference(document.ReceiptSignature, ct);
        for (var i = 0; i < document.History.Count; i++)
            document.History[i] = document.History[i] with { PreviousReceiptSignature = await ReadDataUrlOrKeepReference(document.History[i].PreviousReceiptSignature, ct) };
        // FormData may include a signature/image supplied by an administrative form.
        if (document.AdministrativeRequest?.FormData is JsonElement form)
        {
            var original = form.GetRawText();
            string? json;
            try { json = await StorageFiles.TransformJson(original, false, ct); }
            catch (StorageServiceException error) when (error.Status >= 500) { json = original; }
            document.AdministrativeRequest = document.AdministrativeRequest with { FormData = JsonSerializer.Deserialize<JsonElement>(json!) };
        }
        return document;
    }

    static async Task<string?> ReadDataUrlOrKeepReference(string? value, CancellationToken ct)
    {
        try { return await StorageFiles.ReadDataUrl(value, ct); }
        catch (StorageServiceException error) when (error.Status >= 500) { return value; }
    }
}
