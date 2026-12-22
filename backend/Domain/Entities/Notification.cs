using BadmiBooking.Api.Domain.Common;

namespace BadmiBooking.Api.Domain.Entities;

public sealed class Notification : Entity<long>
{
    public int UserId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Content { get; set; } = string.Empty;
    public string Type { get; set; } = "DAT_SAN";
    public string? ActionUrl { get; set; }
    public bool IsRead { get; set; } = false;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public UserAccount? User { get; set; }
}
