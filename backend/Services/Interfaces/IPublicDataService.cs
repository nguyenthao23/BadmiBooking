using BadmiBooking.Api.Dtos;

namespace BadmiBooking.Api.Services.Interfaces;

public interface IPublicDataService
{
    Task<IReadOnlyList<ReviewableBookingResponse>> GetReviewableBookingsAsync(int venueId, CancellationToken ct);
    Task<IReadOnlyList<IReadOnlyDictionary<string, object?>>> GetAreasAsync(CancellationToken ct);
    Task<PagedVenuesResponse> GetVenuesAsync(int? areaId, string? keyword, int page, int pageSize, CancellationToken ct);
    Task<IReadOnlyDictionary<string, object?>> GetVenueByIdAsync(int id, CancellationToken ct);
    Task<IReadOnlyList<IReadOnlyDictionary<string, object?>>> GetCourtsByVenueAsync(int id, CancellationToken ct);
    Task<IReadOnlyList<IReadOnlyDictionary<string, object?>>> GetAllCourtsAsync(CancellationToken ct);
    Task<CourtAvailabilityResponse> GetCourtAvailabilityAsync(int id, DateOnly date, CancellationToken ct);
    Task<IReadOnlyList<IReadOnlyDictionary<string, object?>>> GetVenueReviewsAsync(int id, CancellationToken ct);
    Task<ReviewResponse> CreateReviewAsync(int id, CreateReviewRequest request, CancellationToken ct);
}
