using BadmiBooking.Api.Domain.Common;

namespace BadmiBooking.Api.Domain.Entities;

public sealed class Payment : Entity
{
    public int BookingId { get; set; }
    public decimal Amount { get; set; }
    public string Method { get; set; } = "CHUYEN_KHOAN";
    public string? ExternalTransactionId { get; set; }
    public string Status { get; set; } = "CHO_XAC_NHAN";
    public string Provider { get; set; } = "MANUAL";
    public string? MerchantReference { get; set; }
    public string? ProviderTransactionId { get; set; }
    public string? BankCode { get; set; }
    public string? ProviderResponseCode { get; set; }
    public string? ProviderTransactionStatus { get; set; }
    public DateTime? ExpiresAt { get; set; }
    public string? IdempotencyKey { get; set; }
    public string? Note { get; set; }
    public int? CreatedBy { get; set; }
    public int? MatchPaymentAllocationId { get; set; }
    public MatchPaymentAllocation? MatchPaymentAllocation { get; set; }
    public DateTime? UpdatedAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? PaidAt { get; set; }

    public Booking? Booking { get; set; }
}
