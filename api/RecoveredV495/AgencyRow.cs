using System;

internal record AgencyRow(Guid Id, string Codigo, string Terminal, double? ExpectedLatitude, double? ExpectedLongitude, int AuditCount = 0, DateTime? LastAuditedAt = null, string Status = "PENDING", string? Direccion = null, string? Sector = null, string? Municipio = null, string? Provincia = null);
