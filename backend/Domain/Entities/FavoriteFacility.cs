namespace BadmiBooking.Api.Domain.Entities;

public sealed class FavoriteFacility
{
    public int UserId { get; set; }
    public int FacilityId { get; set; }
    public DateTime SavedAt { get; set; } = DateTime.UtcNow;

    public UserAccount? User { get; set; }
    public Facility? Facility { get; set; }
}
