namespace BadmiBooking.Api.Domain.Entities;

/// <summary>Canonical participant row stored in dbo.THAM_GIA_GHEP_SAN.
/// Status values are constrained by the original SQL matchmaking script.
/// </summary>
public sealed class MatchParticipant
{
    public int MatchSessionId { get; set; }
    public int UserId { get; set; }
    public string Role { get; set; } = "THANH_VIEN";
    public string Status { get; set; } = "CHO_DUYET";
    public string? Message { get; set; }
    public DateTime JoinedAt { get; set; } = DateTime.Now;
    public DateTime? ApprovedAt { get; set; }

    public MatchSession? MatchSession { get; set; }
    public UserAccount? User { get; set; }
}
