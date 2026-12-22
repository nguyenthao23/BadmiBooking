using System.Globalization;
using BadmiBooking.Api.Dtos;
using BadmiBooking.Api.Exceptions;
using BadmiBooking.Api.Infrastructure;
using BadmiBooking.Api.Repositories.Interfaces;
using BadmiBooking.Api.Services.Interfaces;
using Microsoft.Extensions.Caching.Memory;

namespace BadmiBooking.Api.Services;

public sealed class PublicDataService(
    IPublicDataRepository repository,
    ICurrentUser currentUser,
    IMemoryCache? cache = null) : IPublicDataService
{
    public Task<IReadOnlyList<ReviewableBookingResponse>> GetReviewableBookingsAsync(int venueId, CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId) throw new UnauthorizedException();
        return repository.GetReviewableBookingsAsync(venueId, userId, ct);
    }

    public async Task<IReadOnlyList<IReadOnlyDictionary<string, object?>>> GetAreasAsync(CancellationToken ct)
    {
        if (cache is null) return await repository.GetAreasAsync(ct);
        return await cache.GetOrCreateAsync("public_areas", async entry =>
        {
            entry.AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(30);
            return await repository.GetAreasAsync(ct);
        }) ?? [];
    }

    public async Task<PagedVenuesResponse> GetVenuesAsync(int? areaId, string? keyword, int page, int pageSize, CancellationToken ct)
    {
        if (page < 1 || pageSize is < 1 or > 100)
            throw new ValidationException("page phải >= 1, pageSize từ 1 đến 100.");

        var trimmedKeyword = keyword?.Trim();
        if (trimmedKeyword is { Length: > 200 })
            throw new ValidationException("Từ khóa tìm kiếm không được vượt quá 200 ký tự.");
        if (trimmedKeyword is not null && trimmedKeyword.Any(char.IsControl))
            throw new ValidationException("Từ khóa tìm kiếm chứa ký tự không hợp lệ.");

        if (cache is null)
        {
            var (items, total) = await repository.GetVenuesAsync(areaId, keyword, page, pageSize, ct);
            var totalPages = (int)Math.Ceiling(total / (double)pageSize);
            if (totalPages == 0) totalPages = 1;
            return new PagedVenuesResponse(page, pageSize, items, total, totalPages);
        }

        var cacheKey = $"public_venues_{areaId}_{keyword?.Trim().ToLowerInvariant()}_{page}_{pageSize}";
        return await cache.GetOrCreateAsync(cacheKey, async entry =>
        {
            entry.AbsoluteExpirationRelativeToNow = TimeSpan.FromSeconds(60);
            var (items, total) = await repository.GetVenuesAsync(areaId, keyword, page, pageSize, ct);
            var totalPages = (int)Math.Ceiling(total / (double)pageSize);
            if (totalPages == 0) totalPages = 1;
            return new PagedVenuesResponse(page, pageSize, items, total, totalPages);
        }) ?? new PagedVenuesResponse(page, pageSize, [], 0, 1);
    }

    public async Task<IReadOnlyDictionary<string, object?>> GetVenueByIdAsync(int id, CancellationToken ct)
    {
        if (cache is null)
        {
            var venue = await repository.GetVenueByIdAsync(id, ct);
            if (venue is null)
                throw new NotFoundException("Không tìm thấy cơ sở hoặc cơ sở chưa công khai.");
            return venue;
        }

        var cacheKey = $"public_venue_{id}";
        var cached = await cache.GetOrCreateAsync(cacheKey, async entry =>
        {
            entry.AbsoluteExpirationRelativeToNow = TimeSpan.FromSeconds(60);
            return await repository.GetVenueByIdAsync(id, ct);
        });

        if (cached is null)
            throw new NotFoundException("Không tìm thấy cơ sở hoặc cơ sở chưa công khai.");

        return cached;
    }

    public async Task<IReadOnlyList<IReadOnlyDictionary<string, object?>>> GetCourtsByVenueAsync(int id, CancellationToken ct)
    {
        if (cache is null) return await repository.GetCourtsByVenueAsync(id, ct);
        return await cache.GetOrCreateAsync($"public_venue_{id}_courts", async entry =>
        {
            entry.AbsoluteExpirationRelativeToNow = TimeSpan.FromSeconds(60);
            return await repository.GetCourtsByVenueAsync(id, ct);
        }) ?? [];
    }

    public Task<IReadOnlyList<IReadOnlyDictionary<string, object?>>> GetAllCourtsAsync(CancellationToken ct)
        => repository.GetAllCourtsAsync(ct);

    public async Task<CourtAvailabilityResponse> GetCourtAvailabilityAsync(int id, DateOnly date, CancellationToken ct)
    {
        var slots = await repository.GetCourtAvailabilityAsync(id, date, ct);
        return new CourtAvailabilityResponse(id, date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), slots);
    }

    public Task<IReadOnlyList<IReadOnlyDictionary<string, object?>>> GetVenueReviewsAsync(int id, CancellationToken ct)
        => repository.GetVenueReviewsAsync(id, ct);

    public async Task<ReviewResponse> CreateReviewAsync(int id, CreateReviewRequest request, CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId)
            throw new UnauthorizedException("Vui lòng đăng nhập để gửi đánh giá.");

        if (request is null || id <= 0)
            throw new ValidationException("Dữ liệu đánh giá không hợp lệ.");

        var trimmedComment = request.Comment?.Trim();
        if (trimmedComment is { Length: > 1500 })
            throw new ValidationException("Nội dung đánh giá không được vượt quá 1500 ký tự.");
        if (trimmedComment is not null && trimmedComment.Any(c => char.IsControl(c) && c is not ('\r' or '\n' or '\t')))
            throw new ValidationException("Nội dung đánh giá chứa ký tự điều khiển không hợp lệ.");

        var res = await repository.CreateReviewAsync(id, userId, request.Rating, trimmedComment, request.BookingId, ct);
        if (cache is not null)
        {
            cache.Remove($"public_venue_{id}");
            cache.Remove($"public_venue_{id}_reviews");
        }
        return res;
    }
}
