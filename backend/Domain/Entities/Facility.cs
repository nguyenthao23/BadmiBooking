using BadmiBooking.Api.Domain.Common;

namespace BadmiBooking.Api.Domain.Entities;

public class Facility : AuditableEntity
{
    public string Name { get; set; } = string.Empty;
    public string Address { get; set; } = string.Empty;
    public string? PhoneNumber { get; set; }
    public string? Description { get; set; }
    public string? ImageUrl { get; set; }
    public TimeSpan PriceCutoffTime { get; set; } = new(17, 0, 0);
    public string? BankName { get; set; }
    public string? BankAccountNumber { get; set; }
    public string? BankAccountHolder { get; set; }
    public int AreaId { get; set; }
    public int OwnerId { get; set; }
    public string ApprovalStatus { get; set; } = "CHO_DUYET";
    public string OperatingStatus { get; set; } = "HOAT_DONG";

    public Area? Area { get; set; }
    public UserAccount? Owner { get; set; }
    public ICollection<Court> Courts { get; set; } = new List<Court>();
    public ICollection<OperatingHour> OperatingHours { get; set; } = new List<OperatingHour>();
    public ICollection<FavoriteFacility> FavoritedByUsers { get; set; } = new List<FavoriteFacility>();
}
