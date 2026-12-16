using System;
using System.Collections.Generic;

internal record AdminUserUpdate(string? Email, string? DisplayName, string? Role, bool IsActive, string? Password, string? Region, string? Contact, List<string>? Groups, Dictionary<string, bool>? Permissions, string? SupportTeam)
{
    public List<Guid>? AgencyIds { get; init; }
    public List<Guid>? SportAgencyIds { get; init; }
}
