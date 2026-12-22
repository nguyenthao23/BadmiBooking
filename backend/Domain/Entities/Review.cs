using BadmiBooking.Api.Domain.Common;

namespace BadmiBooking.Api.Domain.Entities;

public sealed class Review : AuditableEntity
{
    public int BookingId { get; set; }
    public int UserId { get; set; }
    public byte Rating { get; set; }
    public string? Comment { get; set; }
    public bool IsVisible { get; set; } = true;
    public string Status { get; set; } = "HIEN_THI";

    public Booking? Booking { get; set; }
    public UserAccount? User { get; set; }
}
