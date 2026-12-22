namespace BadmiBooking.Api.Dtos;

public sealed record CreateBookingRequest(
    int CourtId,
    DateOnly UseDate,
    TimeOnly StartTime,
    TimeOnly EndTime,
    string? IdempotencyKey);

public sealed record CancelBookingRequest(
    string? Reason);
