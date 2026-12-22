using BadmiBooking.Api.Domain.Common;

namespace BadmiBooking.Api.Domain.Entities;

public sealed class Booking : Entity
{
    public string? Code { get; set; }
    public int CourtId { get; set; }
    public int? UserId { get; set; }
    public DateOnly UseDate { get; set; }
    public TimeSpan StartTime { get; set; }
    public TimeSpan EndTime { get; set; }
    public decimal TotalAmount { get; set; }
    public string? PriceBreakdownJson { get; set; }
    public string BookingType { get; set; } = "ONLINE";
    public string? OfflineCustomerName { get; set; }
    public string? OfflineCustomerPhone { get; set; }
    public string? Note { get; set; }
    public string Status { get; set; } = "CHO_XAC_NHAN";
    public string PaymentStatus { get; set; } = "CHUA_THANH_TOAN";
    public DateTime BookingTime { get; set; } = DateTime.UtcNow;
    public int CreatedBy { get; set; }
    public DateTime? HoldExpiresAt { get; set; }
    public DateTime? OwnerConfirmationExpiresAt { get; set; }
    public DateTime? CheckInAt { get; set; }
    public int? CheckInBy { get; set; }
    public string? IdempotencyKey { get; set; }
    public string? CancellationReason { get; set; }

    public Court? Court { get; set; }
    public UserAccount? User { get; set; }
    public Review? Review { get; set; }
    public MatchSession? MatchSession { get; set; }
    public ICollection<BookingStatusHistory> StatusHistories { get; set; } = new List<BookingStatusHistory>();
    public ICollection<Payment> Payments { get; set; } = new List<Payment>();
}
