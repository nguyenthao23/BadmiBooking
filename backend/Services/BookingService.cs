using BadmiBooking.Api.Infrastructure;
using BadmiBooking.Api.Dtos;
using BadmiBooking.Api.Exceptions;
using BadmiBooking.Api.Repositories.Interfaces;
using BadmiBooking.Api.Services.Interfaces;

namespace BadmiBooking.Api.Services;

public sealed class BookingService(
    IBookingRepository bookingRepository,
    ICurrentUser currentUser) : IBookingService
{
    public async Task<IReadOnlyDictionary<string, object?>> CreateBookingAsync(CreateBookingRequest request, CancellationToken ct)
    {
        if (request is null || request.CourtId <= 0 || request.StartTime >= request.EndTime)
            throw new ValidationException("Sân hoặc khoảng giờ không hợp lệ.");

        if (currentUser.UserId is not { } userId)
            throw new UnauthorizedException();
        if (!currentUser.Roles.Contains("KHACH_HANG"))
            throw new ForbiddenException("Chỉ khách hàng mới được tự đặt sân bằng chức năng này.");

        return await bookingRepository.CreateBookingAsync(
            userId,
            request.CourtId,
            request.UseDate,
            request.StartTime,
            request.EndTime,
            request.IdempotencyKey,
            ct);
    }

    public async Task<IReadOnlyList<IReadOnlyDictionary<string, object?>>> GetMyBookingsAsync(CancellationToken ct)
    {
        if (!currentUser.Roles.Contains("KHACH_HANG"))
            throw new ForbiddenException("Chức năng này chỉ dành cho khách hàng.");

        if (currentUser.UserId is not { } userId)
            throw new UnauthorizedException();

        return await bookingRepository.GetMyBookingsAsync(userId, ct);
    }

    public async Task<IReadOnlyDictionary<string, object?>> GetBookingByIdAsync(int id, CancellationToken ct)
    {
        if (id <= 0)
            throw new ValidationException("Mã đơn đặt sân không hợp lệ.");

        if (!currentUser.Roles.Contains("KHACH_HANG"))
            throw new ForbiddenException("Chức năng này chỉ dành cho khách hàng.");

        if (currentUser.UserId is not { } userId)
            throw new UnauthorizedException();

        var role = currentUser.PrimaryRole ?? "KHACH_HANG";
        var result = await bookingRepository.GetBookingByIdAsync(id, userId, role, ct);
        if (result is null)
            throw new NotFoundException("Không tìm thấy đơn đặt sân.");

        return result;
    }

    public async Task CancelBookingAsync(int id, string? reason, CancellationToken ct)
    {
        if (id <= 0)
            throw new ValidationException("Mã đơn đặt sân không hợp lệ.");

        var trimmedReason = reason?.Trim();
        if (trimmedReason is { Length: > 500 })
            throw new ValidationException("Lý do hủy không được vượt quá 500 ký tự.");
        if (trimmedReason is not null && trimmedReason.Any(c => char.IsControl(c) && c is not ('\r' or '\n' or '\t')))
            throw new ValidationException("Lý do hủy chứa ký tự không hợp lệ.");

        if (!currentUser.Roles.Contains("KHACH_HANG"))
            throw new ForbiddenException("Chức năng này chỉ dành cho khách hàng.");

        if (currentUser.UserId is not { } userId)
            throw new UnauthorizedException();

        await bookingRepository.CancelBookingAsync(id, userId, trimmedReason, ct);
    }
}
