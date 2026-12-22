using BadmiBooking.Api.Domain.Common;

namespace BadmiBooking.Api.Domain.Entities;

public sealed class Court : Entity
{
    public int FacilityId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string CourtType { get; set; } = "TIEU_CHUAN";
    public decimal DayPrice { get; set; }
    public decimal NightPrice { get; set; }
    public string Status { get; set; } = "HOAT_DONG";
    public int DisplayOrder { get; set; } = 1;
    public string? Note { get; set; }

    public Facility? Facility { get; set; }
    public ICollection<Booking> Bookings { get; set; } = new List<Booking>();
    public ICollection<LockedSlot> LockedSlots { get; set; } = new List<LockedSlot>();
}
