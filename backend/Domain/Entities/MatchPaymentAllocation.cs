using BadmiBooking.Api.Domain.Common;

namespace BadmiBooking.Api.Domain.Entities;

/// <summary>Khoản tiền được phân bổ riêng cho từng thành viên khi chốt phiên ghép.</summary>
public sealed class MatchPaymentAllocation : Entity
{
    public int MatchSessionId { get; set; }
    public int BookingId { get; set; }
    public int UserId { get; set; }
    public decimal Amount { get; set; }
    public string Status { get; set; } = "CHUA_THANH_TOAN";
    public DateTime PaymentDeadline { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.Now;
    public DateTime? PaidAt { get; set; }
    public MatchSession? MatchSession { get; set; }
    public Booking? Booking { get; set; }
    public UserAccount? User { get; set; }
}
