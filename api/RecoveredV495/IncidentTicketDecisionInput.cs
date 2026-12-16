internal record IncidentTicketDecisionInput(int TicketIndex, string Status, string? Note = null, decimal? Amount = null, int Stage = 0);
