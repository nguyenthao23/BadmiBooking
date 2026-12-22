using BadmiBooking.Api.Domain.Common;

namespace BadmiBooking.Api.Domain.Entities;

public sealed class AdminAuditLog : Entity
{
    public int AdminId { get; set; }
    public string Action { get; set; } = string.Empty;
    public string TargetTable { get; set; } = string.Empty;
    public int TargetId { get; set; }
    public string? PreviousValue { get; set; }
    public string? NewValue { get; set; }
    public DateTime Timestamp { get; set; } = DateTime.UtcNow;

    public UserAccount? Admin { get; set; }
}
