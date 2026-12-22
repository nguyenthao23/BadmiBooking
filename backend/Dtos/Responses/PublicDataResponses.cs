namespace BadmiBooking.Api.Dtos;

public sealed record PagedVenuesResponse(
    int Page,
    int PageSize,
    IReadOnlyList<IReadOnlyDictionary<string, object?>> Items,
    int Total = 0,
    int TotalPages = 1);

public sealed record CourtAvailabilityResponse(
    int CourtId,
    string Date,
    IReadOnlyList<IReadOnlyDictionary<string, object?>> Slots);

public sealed record CreateReviewRequest(
    int Rating,
    string? Comment,
    int? BookingId = null);

public sealed record ReviewResponse(
    int Id,
    int Rating,
    string? Comment,
    string? UserName,
    DateTime CreatedAt);

public sealed record ReviewableBookingResponse(int BookingId, string BookingCode, string UseDate, string StartTime, string EndTime, string CourtName);
