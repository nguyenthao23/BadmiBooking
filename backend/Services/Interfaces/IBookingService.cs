using BadmiBooking.Api.Dtos;

namespace BadmiBooking.Api.Services.Interfaces;

public interface IBookingService
{
    Task<IReadOnlyDictionary<string, object?>> CreateBookingAsync(CreateBookingRequest request, CancellationToken ct);
    Task<IReadOnlyList<IReadOnlyDictionary<string, object?>>> GetMyBookingsAsync(CancellationToken ct);
    Task<IReadOnlyDictionary<string, object?>> GetBookingByIdAsync(int id, CancellationToken ct);
    Task CancelBookingAsync(int id, string? reason, CancellationToken ct);
}
