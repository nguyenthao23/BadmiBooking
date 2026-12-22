using BadmiBooking.Api.Domain.Common;

namespace BadmiBooking.Api.Domain.Entities;

public sealed class MatchSession : Entity
{
    public int BookingId { get; set; }
    public int HostUserId { get; set; }
    public byte TotalSlots { get; set; } = 4;
    public byte MinimumSlots { get; set; } = 2;
    public byte CurrentSlots { get; set; } = 1;
    public string? RequiredSkill { get; set; }
    public decimal? EstimatedFeePerPerson { get; set; }
    public string? Description { get; set; }
    public string Status { get; set; } = "MO";
    public DateTime CreatedAt { get; set; } = DateTime.Now;

    public Booking? Booking { get; set; }
    public UserAccount? HostUser { get; set; }
    public ICollection<MatchParticipant> Participants { get; set; } = new List<MatchParticipant>();
}
