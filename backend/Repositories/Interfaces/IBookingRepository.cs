namespace BadmiBooking.Api.Repositories.Interfaces;

public interface IBookingRepository
{
    Task<IReadOnlyDictionary<string, object?>> CreateBookingAsync(
        int userId,
        int courtId,
        DateOnly useDate,
        TimeOnly startTime,
        TimeOnly endTime,
        string? idempotencyKey,
        CancellationToken ct);

    Task<IReadOnlyList<IReadOnlyDictionary<string, object?>>> GetMyBookingsAsync(int userId, CancellationToken ct);

    Task<IReadOnlyDictionary<string, object?>?> GetBookingByIdAsync(int bookingId, int userId, string userRole, CancellationToken ct);

    Task<bool> CancelBookingAsync(int bookingId, int userId, string? reason, CancellationToken ct);
}
