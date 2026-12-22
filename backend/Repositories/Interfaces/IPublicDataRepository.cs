using BadmiBooking.Api.Dtos;

namespace BadmiBooking.Api.Repositories.Interfaces;

public interface IPublicDataRepository
{
    Task<IReadOnlyList<ReviewableBookingResponse>> GetReviewableBookingsAsync(int venueId, int userId, CancellationToken ct);
    Task<IReadOnlyList<IReadOnlyDictionary<string, object?>>> GetAreasAsync(CancellationToken ct);

    Task<(IReadOnlyList<IReadOnlyDictionary<string, object?>> Items, int Total)> GetVenuesAsync(
        int? areaId,
        string? keyword,
        int page,
        int pageSize,
        CancellationToken ct);

    Task<IReadOnlyDictionary<string, object?>?> GetVenueByIdAsync(int venueId, CancellationToken ct);

    Task<IReadOnlyList<IReadOnlyDictionary<string, object?>>> GetCourtsByVenueAsync(int venueId, CancellationToken ct);
    Task<IReadOnlyList<IReadOnlyDictionary<string, object?>>> GetAllCourtsAsync(CancellationToken ct);

    Task<IReadOnlyList<IReadOnlyDictionary<string, object?>>> GetCourtAvailabilityAsync(
        int courtId,
        DateOnly date,
        CancellationToken ct);

    Task<IReadOnlyList<IReadOnlyDictionary<string, object?>>> GetVenueReviewsAsync(int venueId, CancellationToken ct);

    Task<ReviewResponse> CreateReviewAsync(int venueId, int userId, int rating, string? comment, int? bookingId, CancellationToken ct);
}
