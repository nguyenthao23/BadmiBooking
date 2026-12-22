namespace BadmiBooking.Api.Dtos;

public sealed record InitializePaymentRequest(
    int? BookingId = null,
    int? AllocationId = null,
    int? MatchSessionId = null,
    string? IdempotencyKey = null,
    string? BankCode = null,
    string? FrontendReturnUrl = null);
