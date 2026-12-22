using System.Globalization;
using BadmiBooking.Api.Data;
using BadmiBooking.Api.Domain.Entities;
using BadmiBooking.Api.Exceptions;
using BadmiBooking.Api.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BadmiBooking.Api.Controllers;

public sealed class CreateCourtRequest
{
    public string Name { get; set; } = string.Empty;
    public decimal? DayPrice { get; set; }
    public decimal? NightPrice { get; set; }
    public string? Note { get; set; }
    public string? CarpetType { get; set; } = "Thảm tiêu chuẩn BWF";
    public string? LightingType { get; set; } = "Hệ thống đèn LED chống lóa";
    public string? CourtType { get; set; } = "TIEU_CHUAN";
    public string? Status { get; set; } = "HOAT_DONG";

    public CreateCourtRequest() { }

    public CreateCourtRequest(
        string name,
        decimal? dayPrice = null,
        decimal? nightPrice = null,
        string? note = null,
        string? carpetType = "Thảm tiêu chuẩn BWF",
        string? lightingType = "Hệ thống đèn LED chống lóa",
        string? courtType = "TIEU_CHUAN",
        string? status = "HOAT_DONG")
    {
        Name = name;
        DayPrice = dayPrice;
        NightPrice = nightPrice;
        Note = note;
        CarpetType = carpetType;
        LightingType = lightingType;
        CourtType = courtType;
        Status = status;
    }
}

public sealed record UpdateCourtRequest(
    string? Name,
    decimal? DayPrice,
    decimal? NightPrice,
    string? Note,
    string? Status,
    string? CourtType = null);

public sealed record EmergencyLockRequest(
    List<int> CourtIds,
    string Action, // "LOCK" or "UNLOCK"
    string? Reason,
    DateTime? StartTime = null,
    DateTime? EndTime = null,
    string? NoticeText = null,
    bool? AutoRefund = true);

public sealed record ManualBookingRequest(
    int CourtId,
    string CustomerName,
    string CustomerPhone,
    DateOnly UseDate,
    TimeOnly StartTime,
    TimeOnly EndTime,
    decimal TotalAmount,
    string? PaymentStatus = "DA_THANH_TOAN",
    string? Note = null);

public sealed class UpdatePricePolicyRequest
{
    public decimal? DayPriceDefault { get; set; }
    public decimal? NightPriceDefault { get; set; }
    public decimal? WeekendSurcharge { get; set; }
    public decimal? HolidaySurcharge { get; set; }
    public string? PeakHourStart { get; set; }
    public string? PeakHourEnd { get; set; }
    public decimal? VipDayPrice { get; set; }
    public decimal? VipNightPrice { get; set; }
    public decimal? StandardDayPrice { get; set; }
    public decimal? StandardNightPrice { get; set; }

    public UpdatePricePolicyRequest() { }

    public UpdatePricePolicyRequest(
        decimal? dayPriceDefault,
        decimal? nightPriceDefault,
        decimal? weekendSurcharge,
        decimal? holidaySurcharge,
        string? peakHourStart,
        string? peakHourEnd,
        decimal? vipDayPrice = null,
        decimal? vipNightPrice = null,
        decimal? standardDayPrice = null,
        decimal? standardNightPrice = null)
    {
        DayPriceDefault = dayPriceDefault;
        NightPriceDefault = nightPriceDefault;
        WeekendSurcharge = weekendSurcharge;
        HolidaySurcharge = holidaySurcharge;
        PeakHourStart = peakHourStart;
        PeakHourEnd = peakHourEnd;
        VipDayPrice = vipDayPrice;
        VipNightPrice = vipNightPrice;
        StandardDayPrice = standardDayPrice;
        StandardNightPrice = standardNightPrice;
    }
}

public sealed record UpdateVenueSettingsRequest(
    string? PhoneNumber,
    string? Description,
    List<string>? Amenities,
    string? OpenTime,
    string? CloseTime,
    string? PeakHourStart = null,
    string? BankName = null,
    string? BankAccount = null,
    string? BankAccountNumber = null,
    string? BankHolder = null,
    string? BankAccountHolder = null,
    string? ImageUrl = null,
    string? HinhAnh = null,
    string? Name = null);

public sealed record UpdateOwnerVenueStatusRequest(string? OperatingStatus, string? Status, string? Reason);

[ApiController, Route("api/owner"), Authorize(Roles = "CHU_SAN,ADMIN")]
public sealed class OwnerController(AppDbContext context, ICurrentUser currentUser) : ControllerBase
{
    // 36. GET /api/owner/venues/my-venue & GET /api/owner/venues
    [HttpGet("venues")]
    [HttpGet("venues/my-venue")]
    public async Task<IActionResult> GetMyVenue(CancellationToken ct, [FromQuery] int? venueId = null)
    {
        var userId = currentUser.UserId ?? throw new UnauthorizedException();
        if (Request.Path.Value?.EndsWith("/venues", StringComparison.OrdinalIgnoreCase) == true)
            return Ok(await context.Facilities.AsNoTracking().Where(f => f.OwnerId == userId).OrderBy(f => f.Id)
                .Select(f => new { f.Id, venueId = f.Id, f.Name, f.Address, f.ApprovalStatus, f.OperatingStatus }).ToListAsync(ct));
        var venue = await context.Facilities
            .AsNoTracking()
            .Include(f => f.Area)
            .Include(f => f.Courts)
            .Include(f => f.OperatingHours)
            .Include(f => f.Owner)
            .OrderBy(f => f.Id).FirstOrDefaultAsync(f => f.OwnerId == userId && (!venueId.HasValue || f.Id == venueId), ct);

        if (venue is null)
            throw new NotFoundException("Chưa tìm thấy cơ sở sân được gán cho tài khoản chủ sân.");

        var activeCourts = venue.Courts.Count(c => c.Status == "HOAT_DONG");
        var totalCourts = venue.Courts.Count;

        var firstOp = venue.OperatingHours?.FirstOrDefault(h => !h.IsClosed) ?? venue.OperatingHours?.FirstOrDefault();
        var openTime = firstOp != null ? firstOp.OpenTime.ToString(@"hh\:mm") : "05:00";
        var closeTime = firstOp != null ? firstOp.CloseTime.ToString(@"hh\:mm") : "22:00";

        var result = new
        {
            success = true,
            id = venue.Id,
            venueId = venue.Id,
            name = venue.Name,
            address = venue.Address,
            phoneNumber = venue.PhoneNumber,
            description = venue.Description ?? string.Empty,
            peakHourStart = venue.PriceCutoffTime.ToString(@"hh\:mm"),
            bankName = venue.BankName,
            bankAccount = venue.BankAccountNumber,
            bankAccountNumber = venue.BankAccountNumber,
            bankHolder = venue.BankAccountHolder,
            bankAccountHolder = venue.BankAccountHolder,
            imageUrl = venue.ImageUrl,
            areaId = venue.AreaId,
            areaName = venue.Area?.Name ?? "Đà Nẵng",
            operatingStatus = venue.OperatingStatus,
            approvalStatus = venue.ApprovalStatus,
            activeCourts,
            totalCourts,
            openTime,
            closeTime,
            ownerName = venue.Owner?.FullName ?? string.Empty,
            ownerEmail = venue.Owner?.Email ?? string.Empty,
            ratingAverage = await context.Reviews.Where(r => r.Booking != null && r.Booking.Court != null && r.Booking.Court.FacilityId == venue.Id && r.Status == "HIEN_THI").AverageAsync(r => (decimal?)r.Rating, ct),
            totalReviews = await context.Reviews.CountAsync(r => r.Booking != null && r.Booking.Court != null && r.Booking.Court.FacilityId == venue.Id && r.Status == "HIEN_THI", ct)
        };

        if (Request.Path.Value?.EndsWith("/venues", StringComparison.OrdinalIgnoreCase) == true)
        {
            return Ok(new[] { result });
        }

        return Ok(result);
    }

    // 37. GET /api/owner/venues/{venueId}/courts
    [HttpGet("venues/{venueId:int}/courts")]
    public async Task<IActionResult> GetVenueCourts(int venueId, CancellationToken ct)
    {
        await RequireVenueAccess(venueId, ct);
        var courts = await context.Courts
            .AsNoTracking()
            .Where(c => c.FacilityId == venueId && c.Status != "AN")
            .OrderBy(c => c.DisplayOrder).ThenBy(c => c.Id)
            .Select(c => new
            {
                id = c.Id,
                courtId = c.Id,
                venueId = c.FacilityId,
                name = c.Name,
                courtType = c.CourtType,
                dayPrice = c.DayPrice,
                nightPrice = c.NightPrice,
                status = c.Status,
                note = c.Note,
                carpetType = "Thảm tiêu chuẩn BWF",
                lightingType = "Hệ thống đèn LED chống lóa"
            })
            .ToListAsync(ct);

        return Ok(courts);
    }

    // 38. POST /api/owner/venues/{venueId}/courts
    [HttpPost("venues/{venueId:int}/courts")]
    public async Task<IActionResult> CreateCourt(int venueId, [FromBody] CreateCourtRequest request, CancellationToken ct)
    {
        await RequireVenueAccess(venueId, ct);
        if (string.IsNullOrWhiteSpace(request.Name))
            throw new ValidationException("Tên sân không được để trống.");

        var venueExists = await context.Facilities.AnyAsync(f => f.Id == venueId, ct);
        if (!venueExists)
            throw new NotFoundException("Cơ sở không tồn tại.");

        var courtType = !string.IsNullOrWhiteSpace(request.CourtType) ? request.CourtType.Trim() : "TIEU_CHUAN";
        var isVip = courtType.ToUpper().Contains("VIP");

        // Tự động kế thừa giá từ chính sách giá / sân cùng loại hiện có của cơ sở
        decimal dayPrice = request.DayPrice.GetValueOrDefault();
        decimal nightPrice = request.NightPrice.GetValueOrDefault();

        if (dayPrice <= 0 || nightPrice <= 0)
        {
            var existingSameType = await context.Courts
                .Where(c => c.FacilityId == venueId && c.Status != "AN" &&
                            (isVip ? c.CourtType.ToUpper().Contains("VIP") : !c.CourtType.ToUpper().Contains("VIP")))
                .FirstOrDefaultAsync(ct);

            if (existingSameType != null)
            {
                dayPrice = dayPrice > 0 ? dayPrice : existingSameType.DayPrice;
                nightPrice = nightPrice > 0 ? nightPrice : existingSameType.NightPrice;
            }
            else
            {
                // Mặc định: Tiêu chuẩn 80k/120k, VIP 120k/150k
                dayPrice = dayPrice > 0 ? dayPrice : (isVip ? 120000m : 80000m);
                nightPrice = nightPrice > 0 ? nightPrice : (isVip ? 150000m : 120000m);
            }
        }

        var court = new Court
        {
            FacilityId = venueId,
            Name = request.Name.Trim(),
            CourtType = courtType,
            DayPrice = dayPrice,
            NightPrice = nightPrice,
            Note = !string.IsNullOrWhiteSpace(request.Note) ? request.Note.Trim() : $"{request.CarpetType} • {request.LightingType}",
            DisplayOrder = (await context.Courts.Where(c => c.FacilityId == venueId).Select(c => (int?)c.DisplayOrder).MaxAsync(ct) ?? 0) + 1,
            Status = !string.IsNullOrWhiteSpace(request.Status) ? NormalizeCourtStatus(request.Status) : "HOAT_DONG"
        };

        context.Courts.Add(court);
        await context.SaveChangesAsync(ct);

        return Created($"/api/owner/courts/{court.Id}", new
        {
            success = true,
            message = "Thêm sân mới thành công!",
            data = new
            {
                id = court.Id,
                name = court.Name,
                dayPrice = court.DayPrice,
                nightPrice = court.NightPrice,
                status = court.Status == "AN" ? "NGUNG_HOAT_DONG" : court.Status,
                note = court.Note
            }
        });
    }

    // 39. PUT /api/owner/courts/{courtId}
    [HttpPut("courts/{courtId:int}")]
    public async Task<IActionResult> UpdateCourt(int courtId, [FromBody] UpdateCourtRequest request, CancellationToken ct)
    {
        await RequireCourtAccess(courtId, ct);
        var court = await context.Courts.FirstOrDefaultAsync(c => c.Id == courtId, ct);
        if (court is null)
            throw new NotFoundException("Sân không tồn tại.");

        if (!string.IsNullOrWhiteSpace(request.Name))
            court.Name = request.Name.Trim();

        if (request.DayPrice.HasValue && request.DayPrice.Value > 0)
            court.DayPrice = request.DayPrice.Value;

        if (request.NightPrice.HasValue && request.NightPrice.Value > 0)
            court.NightPrice = request.NightPrice.Value;

        if (request.Note is not null)
            court.Note = request.Note.Trim();

        if (!string.IsNullOrWhiteSpace(request.Status))
            court.Status = NormalizeCourtStatus(request.Status);

        if (!string.IsNullOrWhiteSpace(request.CourtType))
        {
            var newCourtType = request.CourtType.Trim();
            var wasVip = court.CourtType?.ToUpper().Contains("VIP") == true;
            var isVip = newCourtType.ToUpper().Contains("VIP");
            court.CourtType = newCourtType;

            // Nếu đổi loại sân (VIP <-> Tiêu chuẩn) và không truyền giá mới, tự động đồng bộ theo loại sân mới
            if (wasVip != isVip && (!request.DayPrice.HasValue || request.DayPrice.Value <= 0 || !request.NightPrice.HasValue || request.NightPrice.Value <= 0))
            {
                var existingSameType = await context.Courts
                    .Where(c => c.FacilityId == court.FacilityId && c.Id != court.Id && c.Status != "AN" &&
                                (isVip ? c.CourtType.ToUpper().Contains("VIP") : !c.CourtType.ToUpper().Contains("VIP")))
                    .FirstOrDefaultAsync(ct);

                if (existingSameType != null)
                {
                    court.DayPrice = existingSameType.DayPrice;
                    court.NightPrice = existingSameType.NightPrice;
                }
                else
                {
                    court.DayPrice = isVip ? 120000m : 80000m;
                    court.NightPrice = isVip ? 150000m : 120000m;
                }
            }
        }

        await context.SaveChangesAsync(ct);

        return Ok(new
        {
            success = true,
            message = "Cập nhật thông tin sân thành công!",
            data = new
            {
                id = court.Id,
                name = court.Name,
                dayPrice = court.DayPrice,
                nightPrice = court.NightPrice,
                status = court.Status == "AN" ? "NGUNG_HOAT_DONG" : court.Status,
                note = court.Note
            }
        });
    }

    // 40. DELETE /api/owner/courts/{courtId}
    [HttpDelete("courts/{courtId:int}")]
    public async Task<IActionResult> DeleteCourt(int courtId, CancellationToken ct)
    {
        await RequireCourtAccess(courtId, ct);
        var court = await context.Courts
            .Include(c => c.Bookings)
            .Include(c => c.LockedSlots)
            .FirstOrDefaultAsync(c => c.Id == courtId, ct);
        if (court is null)
            throw new NotFoundException("Sân không tồn tại.");

        var today = DateOnly.FromDateTime(DateTime.Today);
        var hasActiveBookings = court.Bookings.Any(b => (b.Status == "DA_XAC_NHAN" || b.Status == "CHO_XAC_NHAN") && b.UseDate >= today);
        if (hasActiveBookings)
            throw new ValidationException("Không thể xóa sân đang có đơn đặt lịch hoạt động hoặc chờ duyệt.");

        // Xóa hoàn toàn các slot khóa liên quan
        if (court.LockedSlots.Count > 0)
        {
            context.LockedSlots.RemoveRange(court.LockedSlots);
        }

        // Xóa các lịch đặt và thanh toán/đánh giá liên kết nếu có
        if (court.Bookings.Count > 0)
        {
            foreach (var b in court.Bookings.ToList())
            {
                var match = await context.MatchSessions
                    .Include(m => m.Participants)
                    .FirstOrDefaultAsync(m => m.BookingId == b.Id, ct);
                if (match != null)
                {
                    var allocations = await context.MatchPaymentAllocations.Where(a => a.MatchSessionId == match.Id).ToListAsync(ct);
                    context.MatchPaymentAllocations.RemoveRange(allocations);
                    context.MatchParticipants.RemoveRange(match.Participants);
                    context.MatchSessions.Remove(match);
                }

                var payments = await context.Payments.Where(p => p.BookingId == b.Id).ToListAsync(ct);
                context.Payments.RemoveRange(payments);

                var reviews = await context.Reviews.Where(r => r.BookingId == b.Id).ToListAsync(ct);
                context.Reviews.RemoveRange(reviews);

                var statusHistories = await context.BookingStatusHistories.Where(s => s.BookingId == b.Id).ToListAsync(ct);
                context.BookingStatusHistories.RemoveRange(statusHistories);
            }
            context.Bookings.RemoveRange(court.Bookings);
        }

        // Xóa hoàn toàn sân khỏi cơ sở dữ liệu
        context.Courts.Remove(court);
        await context.SaveChangesAsync(ct);

        return Ok(new
        {
            success = true,
            message = "Đã xóa hoàn toàn sân con khỏi hệ thống."
        });
    }

    // 41. PATCH /api/owner/courts/{courtId}/toggle-lock
    [HttpPatch("courts/{courtId:int}/toggle-lock")]
    public async Task<IActionResult> ToggleLockCourt(int courtId, CancellationToken ct)
    {
        await RequireCourtAccess(courtId, ct);
        var court = await context.Courts.FirstOrDefaultAsync(c => c.Id == courtId, ct);
        if (court is null)
            throw new NotFoundException("Sân không tồn tại.");

        var newStatus = court.Status == "BAO_TRI" ? "HOAT_DONG" : "BAO_TRI";
        court.Status = newStatus;
        await context.SaveChangesAsync(ct);

        return Ok(new
        {
            success = true,
            courtId = court.Id,
            status = court.Status,
            isLocked = court.Status == "BAO_TRI",
            message = court.Status == "BAO_TRI" ? "Đã khóa bảo trì sân." : "Đã mở lại sân hoạt động bình thường."
        });
    }

    // 42. POST /api/owner/courts/emergency-lock
    [HttpPost("courts/emergency-lock")]
    public async Task<IActionResult> EmergencyLock([FromBody] EmergencyLockRequest request, CancellationToken ct)
    {
        if (request.CourtIds is null || request.CourtIds.Count == 0)
            throw new ValidationException("Chưa chọn sân để thao tác khẩn cấp.");

        var action = request.Action?.Trim().ToUpperInvariant();
        if (action is not ("LOCK" or "UNLOCK"))
            throw new ValidationException("Thao tác phải là LOCK hoặc UNLOCK.");

        var actorId = currentUser.UserId ?? throw new UnauthorizedException();
        foreach (var courtId in request.CourtIds.Distinct()) await RequireCourtAccess(courtId, ct);
        var newStatus = action == "LOCK" ? "BAO_TRI" : "HOAT_DONG";

        var courts = await context.Courts
            .Where(c => request.CourtIds.Contains(c.Id) && c.Status != "AN")
            .ToListAsync(ct);

        foreach (var c in courts)
        {
            c.Status = newStatus;
        }

        var reason = !string.IsNullOrWhiteSpace(request.NoticeText)
            ? request.NoticeText.Trim()
            : (!string.IsNullOrWhiteSpace(request.Reason) ? request.Reason.Trim() : "Sự cố khẩn cấp");

        int affectedBookingsCount = 0;

        if (action == "LOCK")
        {
            if (request.StartTime.HasValue && request.EndTime.HasValue && request.EndTime.Value > request.StartTime.Value)
            {
                var startDt = request.StartTime.Value;
                var endDt = request.EndTime.Value;
                var startDate = DateOnly.FromDateTime(startDt);
                var endDate = DateOnly.FromDateTime(endDt);

                for (var d = startDate; d <= endDate; d = d.AddDays(1))
                {
                    var slotStart = (d == startDate) ? startDt.TimeOfDay : TimeSpan.Zero;
                    var slotEnd = (d == endDate) ? endDt.TimeOfDay : new TimeSpan(23, 59, 59);

                    foreach (var c in courts)
                    {
                        var exists = await context.LockedSlots.AnyAsync(k =>
                            k.CourtId == c.Id && k.Date == d && k.StartTime < slotEnd && k.EndTime > slotStart, ct);
                        if (!exists)
                        {
                            context.LockedSlots.Add(new LockedSlot
                            {
                                CourtId = c.Id,
                                Date = d,
                                StartTime = slotStart,
                                EndTime = slotEnd,
                                Reason = reason,
                                CreatedBy = actorId,
                                CreatedAt = DateTime.Now
                            });
                        }
                    }
                }

                // Xử lý hủy các lịch đặt bị trùng trong khoảng thời gian khẩn cấp
                var conflictBookings = await context.Bookings
                    .Where(b => request.CourtIds.Contains(b.CourtId) &&
                                (b.Status == "CHO_XAC_NHAN" || b.Status == "DA_XAC_NHAN") &&
                                b.UseDate >= startDate && b.UseDate <= endDate)
                    .ToListAsync(ct);

                foreach (var b in conflictBookings)
                {
                    var bStart = b.UseDate.ToDateTime(TimeOnly.FromTimeSpan(b.StartTime));
                    var bEnd = b.UseDate.ToDateTime(TimeOnly.FromTimeSpan(b.EndTime));
                    if (bStart < endDt && bEnd > startDt)
                    {
                        b.Status = "DA_HUY";
                        b.CancellationReason = $"Khóa sân khẩn cấp: {reason}";
                        b.HoldExpiresAt = null;
                        b.OwnerConfirmationExpiresAt = null;
                        affectedBookingsCount++;
                    }
                }
            }
        }
        else // UNLOCK
        {
            if (request.StartTime.HasValue && request.EndTime.HasValue)
            {
                var startDate = DateOnly.FromDateTime(request.StartTime.Value);
                var endDate = DateOnly.FromDateTime(request.EndTime.Value);
                var slotsToRemove = await context.LockedSlots
                    .Where(k => request.CourtIds.Contains(k.CourtId) && k.Date >= startDate && k.Date <= endDate)
                    .ToListAsync(ct);
                context.LockedSlots.RemoveRange(slotsToRemove);
            }
            else
            {
                var today = DateOnly.FromDateTime(DateTime.Today);
                var slotsToRemove = await context.LockedSlots
                    .Where(k => request.CourtIds.Contains(k.CourtId) && k.Date >= today)
                    .ToListAsync(ct);
                context.LockedSlots.RemoveRange(slotsToRemove);
            }
        }

        await context.SaveChangesAsync(ct);

        return Ok(new
        {
            success = true,
            message = action == "LOCK"
                ? $"Đã kích hoạt khóa khẩn cấp {courts.Count} sân đã chọn." + (affectedBookingsCount > 0 ? $" Đã hủy & hoàn tiền {affectedBookingsCount} lịch đặt bị ảnh hưởng." : "")
                : $"Đã mở khóa khẩn cấp {courts.Count} sân thành công.",
            updatedCount = courts.Count,
            affectedBookingsCount,
            status = newStatus
        });
    }

    // 43. GET /api/owner/venues/{venueId}/schedule
    [HttpGet("venues/{venueId:int}/schedule")]
    public async Task<IActionResult> GetVenueSchedule(int venueId, [FromQuery] DateOnly? date, CancellationToken ct)
    {
        await RequireVenueAccess(venueId, ct);
        var targetDate = date ?? DateOnly.FromDateTime(DateTime.Today);

        var weekday = (byte)(targetDate.DayOfWeek == DayOfWeek.Sunday ? 7 : (int)targetDate.DayOfWeek);
        var hours = await context.OperatingHours.AsNoTracking().FirstOrDefaultAsync(h => h.FacilityId == venueId && h.DayOfWeek == weekday, ct);
        var now = DateTime.Now;
        var courts = await context.Courts
            .AsNoTracking()
            .Where(c => c.FacilityId == venueId && c.Status != "AN")
            .OrderBy(c => c.DisplayOrder).ThenBy(c => c.Id)
            .ToListAsync(ct);

        var courtIds = courts.Select(c => c.Id).ToList();

        var bookings = await context.Bookings
            .AsNoTracking()
            .Include(b => b.User)
            .Where(b => courtIds.Contains(b.CourtId) && b.UseDate == targetDate &&
                (b.Status == "DA_XAC_NHAN" || (b.Status == "CHO_XAC_NHAN" &&
                 (b.PaymentStatus == "CHO_XAC_NHAN" || b.PaymentStatus == "DANG_THANH_TOAN" || b.PaymentStatus == "DA_THANH_TOAN" ||
                  b.PaymentStatus == "CHO_HOAN_TIEN" || b.HoldExpiresAt == null || b.HoldExpiresAt > now))))
            .ToListAsync(ct);

        var lockedSlots = await context.LockedSlots
            .AsNoTracking()
            .Where(k => courtIds.Contains(k.CourtId) && k.Date == targetDate)
            .ToListAsync(ct);

        var courtSchedules = courts.Select(c =>
        {
            var cBookings = bookings.Where(b => b.CourtId == c.Id).ToList();
            var cLocks = lockedSlots.Where(k => k.CourtId == c.Id).ToList();

            var slots = new List<object>();
            var openTime = hours is null || hours.IsClosed ? TimeSpan.Zero : hours.OpenTime;
            var closeTime = hours is null || hours.IsClosed ? TimeSpan.Zero : hours.CloseTime;
            var step = TimeSpan.FromMinutes(30);

            for (var t = openTime; t + step <= closeTime; t += step)
            {
                var next = t + step;
                var b = cBookings.FirstOrDefault(x => x.StartTime <= t && x.EndTime >= next);
                var isLocked = c.Status != "HOAT_DONG" || cLocks.Any(l => l.StartTime <= t && l.EndTime >= next);

                var status = isLocked ? "LOCKED" : (b != null ? "BOOKED" : "AVAILABLE");
                var tStr = $"{t.Hours:D2}:{t.Minutes:D2}";
                var nextStr = $"{next.Hours:D2}:{next.Minutes:D2}";

                slots.Add(new
                {
                    time = tStr,
                    startTime = tStr,
                    endTime = nextStr,
                    status,
                    bookingId = b?.Id,
                    customerName = b?.User?.FullName ?? b?.OfflineCustomerName,
                    customerPhone = b?.User?.PhoneNumber ?? b?.OfflineCustomerPhone,
                    totalPrice = b?.TotalAmount
                });
            }

            return new
            {
                courtId = c.Id,
                courtName = c.Name,
                status = c.Status,
                slots
            };
        }).ToList();

        return Ok(new
        {
            date = targetDate.ToString("yyyy-MM-dd"),
            venueId,
            courts = courtSchedules
        });
    }

    // 44. GET /api/owner/bookings
    [HttpGet("bookings")]
    public async Task<IActionResult> GetBookings(
        [FromQuery] string? status,
        [FromQuery] DateOnly? date,
        [FromQuery] int? venueId,
        CancellationToken ct)
    {
        var query = context.Bookings
            .AsNoTracking()
            .Include(b => b.Court)
                .ThenInclude(c => c!.Facility)
            .Include(b => b.User)
            .AsQueryable();

        var userId = currentUser.UserId ?? throw new UnauthorizedException();
        if (!currentUser.Roles.Contains("ADMIN"))
            query = query.Where(b => b.Court != null && b.Court.Facility != null && b.Court.Facility.OwnerId == userId);
        if (venueId.HasValue)
        {
            await RequireVenueAccess(venueId.Value, ct);
            query = query.Where(b => b.Court != null && b.Court.FacilityId == venueId.Value);
        }

        if (!string.IsNullOrWhiteSpace(status) && status.ToUpperInvariant() != "ALL")
        {
            var s = status.Trim().ToUpperInvariant();
            query = s switch
            {
                // Check-in is stored as a timestamp; persisted booking status remains schema-valid.
                "DA_CHECKIN" => query.Where(b => b.CheckInAt != null),
                "DA_THANH_TOAN" => query.Where(b => b.PaymentStatus == "DA_THANH_TOAN"),
                _ => query.Where(b => b.Status == s)
            };
        }

        if (date.HasValue)
        {
            query = query.Where(b => b.UseDate == date.Value);
        }

        var list = await query
            .OrderByDescending(b => b.UseDate)
            .ThenByDescending(b => b.StartTime)
            .Take(100)
            .Select(b => new
            {
                id = b.Id,
                bookingId = b.Id,
                code = b.Code ?? $"BB-{b.UseDate:yyyyMMdd}-{b.Id}",
                courtId = b.CourtId,
                courtName = b.Court != null ? b.Court.Name : "Sân",
                venueId = b.Court != null ? b.Court.FacilityId : 0,
                venueName = b.Court != null && b.Court.Facility != null ? b.Court.Facility.Name : "CLB",
                useDate = b.UseDate.ToString("yyyy-MM-dd"),
                startTime = b.StartTime.ToString(@"hh\:mm"),
                endTime = b.EndTime.ToString(@"hh\:mm"),
                totalAmount = b.TotalAmount,
                status = b.CheckInAt != null ? "DA_CHECKIN" : b.Status,
                paymentStatus = b.PaymentStatus,
                bookingType = b.BookingType == "OFFLINE" ? "TRUC_TIEP" : b.BookingType,
                customerName = b.User != null ? b.User.FullName : (b.OfflineCustomerName ?? "Khách vãng lai"),
                customerPhone = b.User != null ? b.User.PhoneNumber : (b.OfflineCustomerPhone ?? ""),
                bookingTime = b.BookingTime.ToString("O")
            })
            .ToListAsync(ct);

        return Ok(list);
    }

    [HttpPost("bookings/{id:int}/approve")]
    public async Task<IActionResult> ApproveBooking(int id, CancellationToken ct)
    {
        await RequireBookingAccess(id, ct, operational: true);
        await using var tx = await context.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var booking = await LockBooking(id, ct);
        if (booking.Status == "DA_XAC_NHAN")
            return Ok(new { success = true, bookingId = id, status = booking.Status, message = "Đơn đặt sân đã được xác nhận trước đó." });

        if (booking.Status != "CHO_XAC_NHAN")
            throw new ConflictException("Chỉ duyệt đơn đang trong trạng thái chờ xác nhận.");

        if (booking.PaymentStatus != "DA_THANH_TOAN" && booking.PaymentStatus != "CHO_XAC_NHAN")
            throw new ConflictException("Chỉ duyệt đơn đang chờ xác nhận đã được thanh toán hoặc xác minh.");

        var endDateTime = booking.UseDate.ToDateTime(TimeOnly.FromTimeSpan(booking.EndTime));
        if (endDateTime <= DateTime.Now)
            throw new ConflictException("Khung giờ chơi của đơn đặt đã kết thúc, không thể duyệt.");

        var paid = await context.Payments.Where(p => p.BookingId == id && p.Status == "DA_XAC_NHAN")
            .SumAsync(p => (decimal?)p.Amount, ct) ?? 0m;
        if (paid < booking.TotalAmount && booking.PaymentStatus != "DA_THANH_TOAN")
            throw new ConflictException("Chưa có đủ giao dịch đã xác minh cho đơn đặt.");

        var court = await context.Courts.FirstAsync(c => c.Id == booking.CourtId, ct);
        var weekday = (byte)(booking.UseDate.DayOfWeek == DayOfWeek.Sunday ? 7 : (int)booking.UseDate.DayOfWeek);
        var hours = await context.OperatingHours.FirstOrDefaultAsync(h => h.FacilityId == court.FacilityId && h.DayOfWeek == weekday, ct);
        if (court.Status != "HOAT_DONG" || hours is null || hours.IsClosed ||
            booking.StartTime < hours.OpenTime || booking.EndTime > hours.CloseTime)
            throw new ConflictException("Sân hoặc giờ hoạt động không còn cho phép xác nhận đơn.");

        if (await context.LockedSlots.AnyAsync(k => k.CourtId == court.Id && k.Date == booking.UseDate &&
            k.StartTime < booking.EndTime && k.EndTime > booking.StartTime, ct))
            throw new ConflictException("Khung giờ đã bị khóa.");

        var now = DateTime.Now;
        if (await context.Bookings.AnyAsync(b => b.Id != id && b.CourtId == court.Id && b.UseDate == booking.UseDate &&
            b.StartTime < booking.EndTime && b.EndTime > booking.StartTime &&
            (b.Status == "DA_XAC_NHAN" || (b.Status == "CHO_XAC_NHAN" &&
             (b.PaymentStatus == "CHO_XAC_NHAN" || b.PaymentStatus == "DANG_THANH_TOAN" || b.PaymentStatus == "DA_THANH_TOAN" ||
              b.PaymentStatus == "CHO_HOAN_TIEN" || b.HoldExpiresAt == null || b.HoldExpiresAt > now))), ct))
            throw new ConflictException("Phát sinh lịch trùng; chưa thể xác nhận.");

        booking.Status = "DA_XAC_NHAN";
        booking.PaymentStatus = "DA_THANH_TOAN";
        booking.HoldExpiresAt = null;
        booking.OwnerConfirmationExpiresAt = null;

        var pendingPayments = await context.Payments.Where(p => p.BookingId == id && p.Status != "DA_XAC_NHAN" && p.Status != "THAT_BAI").ToListAsync(ct);
        foreach (var p in pendingPayments)
        {
            p.Status = "DA_XAC_NHAN";
            p.PaidAt ??= now;
        }

        context.BookingStatusHistories.Add(new BookingStatusHistory
        {
            BookingId = id,
            PreviousStatus = "CHO_XAC_NHAN",
            NewStatus = "DA_XAC_NHAN",
            Reason = "Chủ sân đã xác nhận đơn đặt.",
            ChangedAt = now
        });

        if (booking.UserId.HasValue)
        {
            context.Notifications.Add(new Notification
            {
                UserId = booking.UserId.Value,
                Title = "Đơn đặt sân đã được duyệt",
                Content = $"Chủ sân đã xác nhận đơn đặt sân {booking.Code ?? $"#{id}"} tại sân {court.Name}.",
                Type = "DAT_SAN",
                CreatedAt = now
            });
        }

        var matchSessions = await context.MatchSessions
            .Include(m => m.Participants)
            .Where(m => m.BookingId == id && m.Status != "DA_HUY" && m.Status != "HET_HAN")
            .ToListAsync(ct);
        foreach (var ms in matchSessions)
        {
            ms.Status = "DA_XAC_NHAN";
            var participantUserIds = ms.Participants
                .Where(p => p.Status == "DA_DUYET")
                .Select(p => p.UserId)
                .Concat(new[] { ms.HostUserId })
                .Distinct()
                .ToList();
            foreach (var uid in participantUserIds)
            {
                context.Notifications.Add(new Notification
                {
                    UserId = uid,
                    Title = "Phiên ghép sân đã được duyệt!",
                    Content = $"Chủ sân đã xác nhận đơn đặt sân cho phiên ghép tại {court.Name}. Sẵn sàng thi đấu, chỉ đợi đến giờ ra sân!",
                    Type = "GHEP_SAN",
                    ActionUrl = "ghep_san.html?tab=my-sessions",
                    CreatedAt = now
                });
            }
        }

        await context.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Ok(new { success = true, bookingId = id, status = booking.Status });
    }

    [HttpPost("bookings/{id:int}/reject")]
    public async Task<IActionResult> RejectBooking(int id, CancellationToken ct)
    {
        await RequireBookingAccess(id, ct);
        await using var tx = await context.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var booking = await LockBooking(id, ct);
        if (booking.Status != "CHO_XAC_NHAN")
            throw new ConflictException("Chỉ được từ chối đơn đang chờ xác nhận.");
        if (await context.Payments.AnyAsync(p => p.BookingId == id && (p.Status == "DANG_THANH_TOAN" || p.Status == "CHO_XAC_NHAN"), ct))
            throw new ConflictException("Đang có giao dịch chưa đối soát; chưa thể giải phóng sân.");
        booking.Status = "TU_CHOI";
        booking.CancellationReason = "Chủ sân từ chối đơn đặt";
        booking.HoldExpiresAt = null;
        booking.OwnerConfirmationExpiresAt = null;
        if (booking.PaymentStatus == "DA_THANH_TOAN")
        {
            booking.PaymentStatus = "CHO_HOAN_TIEN";
            var paidPayments = await context.Payments.Where(p => p.BookingId == id && p.Status == "DA_THANH_TOAN").ToListAsync(ct);
            foreach (var p in paidPayments)
            {
                p.Status = "CHO_HOAN_TIEN";
                p.UpdatedAt = DateTime.Now;
            }
        }
        var sessions = await context.MatchSessions.Where(m => m.BookingId == id && m.Status != "DA_HUY" && m.Status != "HET_HAN").ToListAsync(ct);
        foreach (var session in sessions) session.Status = "DA_HUY";
        var allocations = await context.MatchPaymentAllocations.Where(a => a.BookingId == id).ToListAsync(ct);
        foreach (var allocation in allocations)
            allocation.Status = allocation.Status == "DA_THANH_TOAN" ? "CHO_HOAN_TIEN" :
                allocation.Status is "CHUA_THANH_TOAN" or "DANG_THANH_TOAN" ? "DA_HUY" : allocation.Status;
        await context.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Ok(new { success = true, bookingId = id, status = booking.Status,
            message = "Đã từ chối đơn đặt sân thành công." });
    }

    [HttpPost("bookings/{id:int}/check-in")]
    public async Task<IActionResult> CheckInBooking(int id, CancellationToken ct)
    {
        await RequireBookingAccess(id, ct, operational: true);
        await using var tx = await context.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var booking = await LockBooking(id, ct);
        if (booking.Status != "DA_XAC_NHAN") throw new ConflictException("Chỉ check-in đơn đã xác nhận.");
        var now = DateTime.Now;
        if (booking.UseDate != DateOnly.FromDateTime(now) || (booking.StartTime - TimeSpan.FromMinutes(30)) > now.TimeOfDay || booking.EndTime <= now.TimeOfDay)
            throw new ConflictException("Chỉ check-in trong ngày và khoảng giờ đã đặt (cho phép đến sớm 30 phút).");
        if (booking.CheckInAt is null)
        {
            booking.CheckInAt = now;
            booking.CheckInBy = currentUser.UserId;
            await context.SaveChangesAsync(ct);
        }
        await tx.CommitAsync(ct);
        return Ok(new { success = true, bookingId = id, status = "DA_CHECKIN", checkInAt = booking.CheckInAt });
    }

    [HttpPost("bookings/manual")]
    public async Task<IActionResult> CreateManualBooking([FromBody] ManualBookingRequest request, CancellationToken ct)
    {
        if (request is null || request.CourtId <= 0)
            throw new ValidationException("Thông tin đơn đặt tại quầy không hợp lệ.");
        await RequireCourtAccess(request.CourtId, ct, operational: true);
        if (string.IsNullOrWhiteSpace(request.CustomerName) || string.IsNullOrWhiteSpace(request.CustomerPhone) ||
            request.CustomerName.Trim().Length is < 2 or > 120 || request.CustomerName.Contains('<') || request.CustomerName.Contains('>') ||
            request.CustomerName.Any(char.IsControl))
            throw new ValidationException("Họ tên khách vãng lai phải từ 2 đến 120 ký tự và không chứa ký tự đặc biệt.");
        var cleanPhone = System.Text.RegularExpressions.Regex.Replace(request.CustomerPhone.Trim(), @"[\s().-]", string.Empty);
        if (cleanPhone.StartsWith("+84")) cleanPhone = "0" + cleanPhone[3..];
        else if (cleanPhone.StartsWith("84") && cleanPhone.Length == 11) cleanPhone = "0" + cleanPhone[2..];
        if (!System.Text.RegularExpressions.Regex.IsMatch(cleanPhone, @"^0(3|5|7|8|9)[0-9]{8}$"))
            throw new ValidationException("Số điện thoại khách vãng lai phải là số di động Việt Nam hợp lệ (10 chữ số).");
        if (request.Note is { Length: > 500 } || (request.Note is not null && request.Note.Any(c => char.IsControl(c) && c is not ('\r' or '\n' or '\t'))))
            throw new ValidationException("Ghi chú đơn đặt không được vượt quá 500 ký tự.");
        if (request.StartTime >= request.EndTime || !BadmiBooking.Api.Domain.CourtPricing.IsHalfHour(request.StartTime) ||
            !BadmiBooking.Api.Domain.CourtPricing.IsHalfHour(request.EndTime))
            throw new ValidationException("Khoảng giờ phải nằm trên mốc 30 phút.");
        if (request.UseDate.ToDateTime(request.StartTime) <= DateTime.Now)
            throw new ValidationException("Không thể tạo đơn trong quá khứ.");
        if (request.PaymentStatus is not ("CHUA_THANH_TOAN" or "DA_THANH_TOAN"))
            throw new ValidationException("Chỉ ghi nhận tiền mặt đã thu hoặc chưa thanh toán.");
        await using var tx = await context.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        await LockCourtDate(request.CourtId, request.UseDate, ct);
        var court = await context.Courts.FirstAsync(c => c.Id == request.CourtId, ct);
        if (court.Status != "HOAT_DONG" || court.DayPrice <= 0 || court.NightPrice <= 0)
            throw new ConflictException("Sân không hoạt động hoặc chưa có đơn giá hợp lệ.");
        var start = request.StartTime.ToTimeSpan();
        var end = request.EndTime.ToTimeSpan();
        var day = (byte)(request.UseDate.DayOfWeek == DayOfWeek.Sunday ? 7 : (int)request.UseDate.DayOfWeek);
        var hours = await context.OperatingHours.FirstOrDefaultAsync(h => h.FacilityId == court.FacilityId && h.DayOfWeek == day, ct);
        if (hours is null || hours.IsClosed || start < hours.OpenTime || end > hours.CloseTime)
            throw new ConflictException("Khoảng giờ nằm ngoài giờ hoạt động.");
        if (await context.LockedSlots.AnyAsync(k => k.CourtId == court.Id && k.Date == request.UseDate && k.StartTime < end && k.EndTime > start, ct))
            throw new ConflictException("Khoảng giờ đã bị khóa.");
        var now = DateTime.Now;
        if (await context.Bookings.AnyAsync(b => b.CourtId == court.Id && b.UseDate == request.UseDate && b.StartTime < end && b.EndTime > start &&
            (b.Status == "DA_XAC_NHAN" || (b.Status == "CHO_XAC_NHAN" &&
             (b.PaymentStatus == "CHO_XAC_NHAN" || b.PaymentStatus == "DANG_THANH_TOAN" || b.PaymentStatus == "DA_THANH_TOAN" ||
              b.PaymentStatus == "CHO_HOAN_TIEN" || b.HoldExpiresAt == null || b.HoldExpiresAt > now))), ct))
            throw new ConflictException("Khoảng giờ đã có lịch hoặc đang giữ chỗ.");
        var venue = await context.Courts.Where(c => c.Id == request.CourtId).Select(c => c.Facility).FirstOrDefaultAsync(ct);
        var cutoff = (venue?.PriceCutoffTime > TimeSpan.Zero) ? venue.PriceCutoffTime : TimeSpan.FromHours(17);
        var (total, snapshot) = BadmiBooking.Api.Domain.CourtPricing.Calculate(start, end, court.DayPrice, court.NightPrice, cutoff);
        var booking = new Booking { CourtId = court.Id, UseDate = request.UseDate, StartTime = start, EndTime = end,
            TotalAmount = total, PriceBreakdownJson = snapshot, BookingType = "OFFLINE",
            OfflineCustomerName = request.CustomerName.Trim(), OfflineCustomerPhone = cleanPhone,
            Status = "DA_XAC_NHAN", PaymentStatus = "CHUA_THANH_TOAN", BookingTime = now,
            CreatedBy = currentUser.UserId!.Value, Note = string.IsNullOrWhiteSpace(request.Note) ? null : request.Note.Trim() };
        context.Bookings.Add(booking);
        await context.SaveChangesAsync(ct);
        if (request.PaymentStatus == "DA_THANH_TOAN")
        {
            context.Payments.Add(new Payment { BookingId = booking.Id, Amount = total, Method = "TIEN_MAT", Provider = "MANUAL",
                Status = "DA_XAC_NHAN", CreatedBy = currentUser.UserId, CreatedAt = now, UpdatedAt = now, PaidAt = now,
                IdempotencyKey = $"offline-cash-{booking.Id}" });
            await context.SaveChangesAsync(ct);
            await context.Entry(booking).ReloadAsync(ct); // SQL payment trigger computes booking payment status.
        }
        await tx.CommitAsync(ct);
        return Created($"/api/owner/bookings/{booking.Id}", new { success = true,
            data = new { bookingId = booking.Id, totalAmount = total, status = booking.Status, paymentStatus = booking.PaymentStatus } });
    }

    // 49. GET /api/owner/bookings/{id}/bill
    [HttpGet("bookings/{id:int}/bill")]
    public async Task<IActionResult> GetBill(int id, CancellationToken ct)
    {
        await RequireBookingAccess(id, ct);
        var b = await context.Bookings
            .AsNoTracking()
            .Include(b => b.Court)
                .ThenInclude(c => c!.Facility)
            .Include(b => b.User)
            .FirstOrDefaultAsync(b => b.Id == id, ct);

        if (b is null)
            throw new NotFoundException("Đơn đặt sân không tồn tại.");

        var venueName = b.Court?.Facility?.Name ?? "CLB CẦU LÔNG";
        var venueAddress = b.Court?.Facility?.Address ?? "Đà Nẵng";
        var venuePhone = b.Court?.Facility?.PhoneNumber;

        return Ok(new
        {
            success = true,
            billNumber = $"HD-{b.UseDate:yyyyMMdd}-{b.Id:D5}",
            bookingCode = b.Code ?? $"BB-{b.UseDate:yyyyMMdd}-{b.Id}",
            venueName,
            venueAddress,
            venuePhone,
            customerName = b.User?.FullName ?? b.OfflineCustomerName ?? "Khách hàng",
            customerPhone = b.User?.PhoneNumber ?? b.OfflineCustomerPhone ?? "",
            courtName = b.Court?.Name ?? "Sân",
            useDate = b.UseDate.ToString("yyyy-MM-dd"),
            timeSlot = $"{b.StartTime:hh\\:mm} - {b.EndTime:hh\\:mm}",
            totalAmount = b.TotalAmount,
            paymentStatus = b.PaymentStatus,
            paymentMethod = await context.Payments.Where(p => p.BookingId == id && p.Status == "DA_XAC_NHAN").OrderByDescending(p => p.PaidAt).Select(p => p.Method).FirstOrDefaultAsync(ct),
            issuedAt = DateTime.UtcNow.ToString("O")
        });
    }

    // 50. GET /api/owner/venues/{venueId}/price-policy
    [HttpGet("venues/{venueId:int}/price-policy")]
    public async Task<IActionResult> GetPricePolicy(int venueId, CancellationToken ct)
    {
        await RequireVenueAccess(venueId, ct);
        var venue = await context.Facilities.AsNoTracking().FirstOrDefaultAsync(f => f.Id == venueId, ct);
        var peakHour = (venue != null && venue.PriceCutoffTime > TimeSpan.Zero) ? venue.PriceCutoffTime.ToString(@"hh\:mm") : "17:00";

        var courts = await context.Courts
            .AsNoTracking()
            .Where(c => c.FacilityId == venueId && c.Status != "AN")
            .ToListAsync(ct);

        var standardCourts = courts.Where(c => !((!string.IsNullOrWhiteSpace(c.CourtType) && c.CourtType.ToUpper().Contains("VIP")) || (!string.IsNullOrWhiteSpace(c.Name) && c.Name.ToUpper().Contains("VIP")))).ToList();
        var vipCourts = courts.Where(c => (!string.IsNullOrWhiteSpace(c.CourtType) && c.CourtType.ToUpper().Contains("VIP")) || (!string.IsNullOrWhiteSpace(c.Name) && c.Name.ToUpper().Contains("VIP"))).ToList();

        var standardDay = standardCourts.Count > 0 ? standardCourts.Average(c => c.DayPrice) : 80000m;
        var standardNight = standardCourts.Count > 0 ? standardCourts.Average(c => c.NightPrice) : 120000m;

        var vipDay = vipCourts.Count > 0 ? vipCourts.Average(c => c.DayPrice) : 120000m;
        var vipNight = vipCourts.Count > 0 ? vipCourts.Average(c => c.NightPrice) : 150000m;

        return Ok(new
        {
            success = true,
            venueId,
            dayPriceDefault = standardDay,
            nightPriceDefault = standardNight,
            standardDayPrice = standardDay,
            standardNightPrice = standardNight,
            vipDayPrice = vipDay,
            vipNightPrice = vipNight,
            weekendSurcharge = 0m,
            holidaySurcharge = 0m,
            peakHourStart = peakHour,
            peakHourEnd = (string?)null,
            notes = $"Áp dụng mốc giờ {peakHour}. Giá ban ngày trước {peakHour}, giá buổi tối từ {peakHour}."
        });
    }

    // 51. PUT /api/owner/venues/{venueId}/price-policy
    [HttpPut("venues/{venueId:int}/price-policy")]
    public async Task<IActionResult> UpdatePricePolicy(int venueId, [FromBody] UpdatePricePolicyRequest request, CancellationToken ct)
    {
        await RequireVenueAccess(venueId, ct);

        decimal stdDay = request.StandardDayPrice ?? request.DayPriceDefault ?? 0m;
        decimal stdNight = request.StandardNightPrice ?? request.NightPriceDefault ?? 0m;
        decimal vipDay = request.VipDayPrice ?? (stdDay > 0 ? stdDay * 1.25m : 0m);
        decimal vipNight = request.VipNightPrice ?? (stdNight > 0 ? stdNight * 1.25m : 0m);

        if (stdDay <= 0 && stdNight <= 0 && vipDay <= 0 && vipNight <= 0)
            throw new ValidationException("Đơn giá bảng giá phải lớn hơn 0.");

        var peakHour = !string.IsNullOrWhiteSpace(request.PeakHourStart) ? request.PeakHourStart.Trim() : "17:00";
        if (TimeSpan.TryParse(peakHour, out var parsedPeak))
        {
            peakHour = $"{parsedPeak.Hours:D2}:{parsedPeak.Minutes:D2}";
        }
        else
        {
            peakHour = "17:00";
            parsedPeak = new TimeSpan(17, 0, 0);
        }

        var venue = await context.Facilities.FirstOrDefaultAsync(f => f.Id == venueId, ct);
        if (venue != null)
        {
            venue.PriceCutoffTime = parsedPeak;
            if (!string.IsNullOrWhiteSpace(venue.Description))
            {
                venue.Description = System.Text.RegularExpressions.Regex.Replace(venue.Description, @"\s*\[PEAK_HOUR:[^\]]+\]", "").Trim();
            }
        }

        var courts = await context.Courts
            .Where(c => c.FacilityId == venueId && c.Status != "AN")
            .ToListAsync(ct);

        foreach (var c in courts)
        {
            bool isVip = (!string.IsNullOrWhiteSpace(c.CourtType) && c.CourtType.ToUpper().Contains("VIP"))
                         || (!string.IsNullOrWhiteSpace(c.Name) && c.Name.ToUpper().Contains("VIP"));
            if (isVip)
            {
                c.CourtType = "VIP";
                if (vipDay > 0) c.DayPrice = vipDay;
                if (vipNight > 0) c.NightPrice = vipNight;
            }
            else
            {
                c.CourtType = "TIEU_CHUAN";
                if (stdDay > 0) c.DayPrice = stdDay;
                if (stdNight > 0) c.NightPrice = stdNight;
            }
        }

        await context.SaveChangesAsync(ct);

        return Ok(new
        {
            success = true,
            message = "Cập nhật chính sách bảng giá thành công!",
            updatedCourts = courts.Count,
            standardDayPrice = stdDay,
            standardNightPrice = stdNight,
            vipDayPrice = vipDay,
            vipNightPrice = vipNight,
            peakHourStart = peakHour
        });
    }

    // 52. GET /api/owner/venues/{venueId}/reports/revenue & GET /api/owner/reports/revenue
    [HttpGet("reports/revenue")]
    [HttpGet("venues/{venueId:int}/reports/revenue")]
    public async Task<IActionResult> GetRevenueReport(
        int? venueId = null,
        CancellationToken ct = default,
        [FromQuery(Name = "venueId")] int? venueIdQuery = null,
        [FromQuery] string? period = null,
        [FromQuery] string? fromDate = null,
        [FromQuery] string? toDate = null,
        [FromQuery] string? from = null,
        [FromQuery] string? to = null)
    {
        var targetVenueId = venueId ?? venueIdQuery ?? await GetDefaultVenueIdAsync(ct);
        await RequireVenueAccess(targetVenueId, ct);

        var courtIds = await context.Courts
            .Where(c => c.FacilityId == targetVenueId && c.Status != "AN")
            .Select(c => c.Id)
            .ToListAsync(ct);

        var today = DateOnly.FromDateTime(DateTime.Today);

        DateOnly? filterStart = null;
        DateOnly? filterEnd = null;

        var effectiveFrom = fromDate ?? from;
        var effectiveTo = toDate ?? to;

        if (!string.IsNullOrWhiteSpace(effectiveFrom) && DateOnly.TryParse(effectiveFrom, out var parsedFrom))
            filterStart = parsedFrom;
        if (!string.IsNullOrWhiteSpace(effectiveTo) && DateOnly.TryParse(effectiveTo, out var parsedTo))
            filterEnd = parsedTo;

        var normalizedPeriod = period?.Trim().ToUpperInvariant();
        if (filterStart is null && filterEnd is null && !string.IsNullOrWhiteSpace(normalizedPeriod))
        {
            if (normalizedPeriod is "TODAY")
            {
                filterStart = today;
                filterEnd = today;
            }
            else if (normalizedPeriod is "7_DAYS" or "7DAYS" or "WEEK")
            {
                filterStart = today.AddDays(-6);
                filterEnd = today;
            }
            else if (normalizedPeriod is "30_DAYS" or "30DAYS" or "MONTH")
            {
                filterStart = today.AddDays(-29);
                filterEnd = today;
            }
        }

        // Push-down filtering directly to SQL
        var bookingsQuery = context.Bookings.AsNoTracking().Where(b => courtIds.Contains(b.CourtId));
        if (filterStart.HasValue)
            bookingsQuery = bookingsQuery.Where(b => b.UseDate >= filterStart.Value);
        if (filterEnd.HasValue)
            bookingsQuery = bookingsQuery.Where(b => b.UseDate <= filterEnd.Value);

        var totalBookings = await bookingsQuery.CountAsync(ct);
        var completedBookings = await bookingsQuery.CountAsync(b => b.Status == "DA_HOAN_THANH", ct);
        var cancelledBookings = await bookingsQuery.CountAsync(b => b.Status == "DA_HUY", ct);
        var walkInBookings = await bookingsQuery.CountAsync(b => b.BookingType == "OFFLINE", ct);
        var onlineBookings = await bookingsQuery.CountAsync(b => b.BookingType == "ONLINE", ct);

        var paymentsQuery = context.Payments.AsNoTracking()
            .Where(p => p.Booking != null && courtIds.Contains(p.Booking.CourtId) && p.Status == "DA_XAC_NHAN");
        if (filterStart.HasValue)
            paymentsQuery = paymentsQuery.Where(p => p.Booking!.UseDate >= filterStart.Value);
        if (filterEnd.HasValue)
            paymentsQuery = paymentsQuery.Where(p => p.Booking!.UseDate <= filterEnd.Value);

        var totalCollected = await paymentsQuery.SumAsync(p => (decimal?)p.Amount, ct) ?? 0m;
        var totalRefunded = 0m;
        var totalRevenue = totalCollected;

        // Daily chart breakdown window
        var chartStartDate = filterStart ?? today.AddDays(-6);
        var chartEndDate = filterEnd ?? today;
        if (chartStartDate > chartEndDate)
            chartStartDate = chartEndDate.AddDays(-6);
        if ((chartEndDate.DayNumber - chartStartDate.DayNumber) > 60)
            chartStartDate = chartEndDate.AddDays(-59);

        // Query only chart window bookings with projected fields
        var chartBookings = await context.Bookings.AsNoTracking()
            .Where(b => courtIds.Contains(b.CourtId) && b.UseDate >= chartStartDate && b.UseDate <= chartEndDate && b.Status != "DA_HUY" && b.Status != "TU_CHOI")
            .Select(b => new
            {
                b.Id,
                b.UseDate,
                b.StartTime,
                b.EndTime,
                b.TotalAmount,
                b.Status,
                b.PaymentStatus
            })
            .ToListAsync(ct);

        var chartBookingIds = chartBookings.Select(b => b.Id).ToList();

        var chartPayments = await context.Payments.AsNoTracking()
            .Where(p => chartBookingIds.Contains(p.BookingId) && p.Status == "DA_XAC_NHAN")
            .Select(p => new { p.BookingId, p.Amount })
            .ToListAsync(ct);

        var paymentsByBooking = chartPayments.GroupBy(p => p.BookingId).ToDictionary(g => g.Key, g => g.Sum(x => x.Amount));
        var refundsByBooking = new Dictionary<int, decimal>();

        decimal GetChartBookingNet(int bId, decimal totalAmt, string paymentStatus, string status)
        {
            var pAmt = paymentsByBooking.TryGetValue(bId, out var pa) ? pa : 0m;
            var rAmt = refundsByBooking.TryGetValue(bId, out var ra) ? ra : 0m;
            var net = pAmt - rAmt;
            if (net > 0) return net;
            if (status == "DA_HUY" || status == "TU_CHOI") return 0m;
            if (paymentStatus == "DA_THANH_TOAN" || status == "DA_HOAN_THANH") return totalAmt;
            return 0m;
        }

        var operatingHours = await context.OperatingHours.AsNoTracking()
            .Where(h => h.FacilityId == targetVenueId)
            .ToListAsync(ct);

        var venueEntity = await context.Facilities.AsNoTracking().FirstOrDefaultAsync(f => f.Id == targetVenueId, ct);
        var eveningCutoff = (venueEntity != null && venueEntity.PriceCutoffTime > TimeSpan.Zero) ? venueEntity.PriceCutoffTime : new TimeSpan(17, 0, 0);

        double totalCapacityHours = 0;
        var dailyList = new List<object>();

        for (var d = chartStartDate; d <= chartEndDate; d = d.AddDays(1))
        {
            var dayOfWeek = (byte)(d.DayOfWeek == DayOfWeek.Sunday ? 7 : (int)d.DayOfWeek);
            var op = operatingHours.FirstOrDefault(h => h.DayOfWeek == dayOfWeek);
            var openHours = (op != null && !op.IsClosed) ? (op.CloseTime - op.OpenTime).TotalHours : 17.0;
            if (openHours > 0) totalCapacityHours += courtIds.Count * openHours;

            var dayLabel = d.DayOfWeek switch
            {
                DayOfWeek.Monday => "T2",
                DayOfWeek.Tuesday => "T3",
                DayOfWeek.Wednesday => "T4",
                DayOfWeek.Thursday => "T5",
                DayOfWeek.Friday => "T6",
                DayOfWeek.Saturday => "T7",
                DayOfWeek.Sunday => "CN",
                _ => "T2"
            };

            var isToday = d == today;
            var dayBookings = chartBookings.Where(b => b.UseDate == d).ToList();

            decimal dayMorningRevenue = 0m;
            decimal dayEveningRevenue = 0m;

            foreach (var b in dayBookings)
            {
                var rev = GetChartBookingNet(b.Id, b.TotalAmount, b.PaymentStatus, b.Status);
                if (rev <= 0m) continue;

                var totalMinutes = (b.EndTime - b.StartTime).TotalMinutes;
                if (totalMinutes <= 0) continue;

                var morningMinutes = Math.Max(0.0, (Math.Min(b.EndTime.Ticks, eveningCutoff.Ticks) - Math.Min(b.StartTime.Ticks, eveningCutoff.Ticks)) / (double)TimeSpan.TicksPerMinute);
                var eveningMinutes = Math.Max(0.0, (Math.Max(b.EndTime.Ticks, eveningCutoff.Ticks) - Math.Max(b.StartTime.Ticks, eveningCutoff.Ticks)) / (double)TimeSpan.TicksPerMinute);

                var morningRatio = (decimal)(morningMinutes / totalMinutes);
                var eveningRatio = (decimal)(eveningMinutes / totalMinutes);

                dayMorningRevenue += Math.Round(rev * morningRatio, 0, MidpointRounding.AwayFromZero);
                dayEveningRevenue += Math.Round(rev * eveningRatio, 0, MidpointRounding.AwayFromZero);
            }

            dailyList.Add(new
            {
                date = d.ToString("yyyy-MM-dd"),
                dateLabel = d.ToString("dd/MM"),
                dayLabel,
                displayLabel = isToday ? "Hôm nay" : dayLabel,
                isToday,
                morningRevenue = dayMorningRevenue,
                eveningRevenue = dayEveningRevenue,
                totalRevenue = dayMorningRevenue + dayEveningRevenue,
                bookingCount = dayBookings.Count
            });
        }

        var totalBookedHoursPeriod = chartBookings.Sum(b => (b.EndTime - b.StartTime).TotalHours);

        decimal occupancyRate = totalCapacityHours > 0
            ? Math.Round((decimal)(totalBookedHoursPeriod / totalCapacityHours * 100.0), 1)
            : 0m;

        return Ok(new
        {
            success = true,
            venueId = targetVenueId,
            totalRevenue,
            totalCollected,
            totalRefunded,
            period = period ?? (filterStart.HasValue ? $"{chartStartDate:yyyy-MM-dd}..{chartEndDate:yyyy-MM-dd}" : "ALL_TIME"),
            totalBookings,
            occupancyRate,
            completedBookings,
            cancelledBookings,
            walkInBookings,
            onlineBookings,
            dailyRevenue = dailyList
        });
    }

    // 53. GET & PUT /api/owner/venues/{venueId}/settings & /api/owner/settings
    [HttpGet("settings")]
    [HttpGet("venues/{venueId:int}/settings")]
    public async Task<IActionResult> GetVenueSettings(
        int? venueId = null,
        CancellationToken ct = default,
        [FromQuery(Name = "venueId")] int? venueIdQuery = null)
    {
        var targetVenueId = venueId ?? venueIdQuery ?? await GetDefaultVenueIdAsync(ct);
        await RequireVenueAccess(targetVenueId, ct);

        var venue = await context.Facilities.AsNoTracking().Include(f => f.OperatingHours)
            .FirstOrDefaultAsync(f => f.Id == targetVenueId, ct);
        if (venue is null)
            throw new NotFoundException("Cơ sở không tồn tại.");

        var firstOp = venue.OperatingHours?.FirstOrDefault(h => !h.IsClosed) ?? venue.OperatingHours?.FirstOrDefault();
        var openTime = firstOp != null ? firstOp.OpenTime.ToString(@"hh\:mm") : "05:00";
        var closeTime = firstOp != null ? firstOp.CloseTime.ToString(@"hh\:mm") : "22:00";

        var data = new
        {
            id = venue.Id,
            venueId = venue.Id,
            name = venue.Name,
            phoneNumber = venue.PhoneNumber,
            description = venue.Description ?? string.Empty,
            openTime,
            closeTime,
            peakHourStart = venue.PriceCutoffTime.ToString(@"hh\:mm"),
            bankName = venue.BankName,
            bankAccount = venue.BankAccountNumber,
            bankAccountNumber = venue.BankAccountNumber,
            bankHolder = venue.BankAccountHolder,
            bankAccountHolder = venue.BankAccountHolder,
            imageUrl = venue.ImageUrl,
            hinhAnh = venue.ImageUrl
        };

        return Ok(new
        {
            success = true,
            data
        });
    }

    [HttpPut("settings")]
    [HttpPut("venues/{venueId:int}/settings")]
    public async Task<IActionResult> UpdateVenueSettings(
        int? venueId,
        [FromBody] UpdateVenueSettingsRequest request,
        CancellationToken ct = default,
        [FromQuery(Name = "venueId")] int? venueIdQuery = null)
    {
        var targetVenueId = venueId ?? venueIdQuery ?? await GetDefaultVenueIdAsync(ct);
        await RequireVenueAccess(targetVenueId, ct);

        if (request.Amenities is not null)
            throw new ValidationException("Chưa hỗ trợ cập nhật danh sách tiện ích tại endpoint này.");

        var venue = await context.Facilities.Include(f => f.OperatingHours).FirstOrDefaultAsync(f => f.Id == targetVenueId, ct);
        if (venue is null)
            throw new NotFoundException("Cơ sở không tồn tại.");

        if (!string.IsNullOrWhiteSpace(request.Name))
            venue.Name = request.Name.Trim();

        var newImg = request.ImageUrl ?? request.HinhAnh;
        if (newImg is not null)
        {
            venue.ImageUrl = string.IsNullOrWhiteSpace(newImg) ? null : newImg.Trim();
        }

        if (!string.IsNullOrWhiteSpace(request.PhoneNumber))
            venue.PhoneNumber = request.PhoneNumber.Trim();

        if (request.Description is not null)
        {
            var cleanDesc = System.Text.RegularExpressions.Regex.Replace(request.Description, @"\s*\[PEAK_HOUR:[^\]]+\]", "").Trim();
            venue.Description = cleanDesc;
        }

        if (!string.IsNullOrWhiteSpace(request.PeakHourStart) && TimeSpan.TryParse(request.PeakHourStart, out var ph))
            venue.PriceCutoffTime = ph;

        if (request.BankName is not null)
            venue.BankName = string.IsNullOrWhiteSpace(request.BankName) ? null : request.BankName.Trim();

        var bankAcc = request.BankAccount ?? request.BankAccountNumber;
        if (bankAcc is not null)
            venue.BankAccountNumber = string.IsNullOrWhiteSpace(bankAcc) ? null : bankAcc.Trim();

        var bankHolder = request.BankHolder ?? request.BankAccountHolder;
        if (bankHolder is not null)
            venue.BankAccountHolder = string.IsNullOrWhiteSpace(bankHolder) ? null : bankHolder.Trim();

        if (!string.IsNullOrWhiteSpace(request.OpenTime) || !string.IsNullOrWhiteSpace(request.CloseTime))
        {
            TimeSpan openTs = TimeSpan.Zero;
            TimeSpan closeTs = TimeSpan.Zero;
            bool hasOpen = !string.IsNullOrWhiteSpace(request.OpenTime) && TimeSpan.TryParse(request.OpenTime, out openTs);
            bool hasClose = !string.IsNullOrWhiteSpace(request.CloseTime) && TimeSpan.TryParse(request.CloseTime, out closeTs);

            if (hasOpen || hasClose)
            {
                if (venue.OperatingHours.Count == 0)
                {
                    for (byte day = 1; day <= 7; day++)
                    {
                        venue.OperatingHours.Add(new OperatingHour
                        {
                            FacilityId = venue.Id,
                            DayOfWeek = day,
                            OpenTime = hasOpen ? openTs : new TimeSpan(5, 0, 0),
                            CloseTime = hasClose ? closeTs : new TimeSpan(22, 0, 0),
                            IsClosed = false
                        });
                    }
                }
                else
                {
                    foreach (var op in venue.OperatingHours)
                    {
                        if (hasOpen) op.OpenTime = openTs;
                        if (hasClose) op.CloseTime = closeTs;
                    }
                }
            }
        }

        await context.SaveChangesAsync(ct);

        var firstOp = venue.OperatingHours?.FirstOrDefault(h => !h.IsClosed) ?? venue.OperatingHours?.FirstOrDefault();
        return Ok(new
        {
            success = true,
            message = "Cập nhật thông tin cài đặt CLB thành công!",
            data = new
            {
                id = venue.Id,
                venueId = venue.Id,
                name = venue.Name,
                phoneNumber = venue.PhoneNumber,
                description = venue.Description ?? string.Empty,
                openTime = firstOp != null ? firstOp.OpenTime.ToString(@"hh\:mm") : "05:00",
                closeTime = firstOp != null ? firstOp.CloseTime.ToString(@"hh\:mm") : "22:00",
                peakHourStart = venue.PriceCutoffTime.ToString(@"hh\:mm"),
                bankName = venue.BankName,
                bankAccount = venue.BankAccountNumber,
                bankAccountNumber = venue.BankAccountNumber,
                bankHolder = venue.BankAccountHolder,
                bankAccountHolder = venue.BankAccountHolder,
                imageUrl = venue.ImageUrl,
                hinhAnh = venue.ImageUrl
            }
        });
    }

    // 53b. POST /api/owner/venues/{venueId}/image & /api/owner/image
    [HttpPost("image")]
    [HttpPost("venues/{venueId:int}/image")]
    public async Task<IActionResult> UploadVenueImage(
        int? venueId,
        IFormFile? file,
        [FromServices] IWebHostEnvironment environment,
        CancellationToken ct = default,
        [FromQuery(Name = "venueId")] int? venueIdQuery = null)
    {
        var targetVenueId = venueId ?? venueIdQuery ?? await GetDefaultVenueIdAsync(ct);
        await RequireVenueAccess(targetVenueId, ct);

        if (file is null || file.Length == 0)
            throw new ValidationException("Vui lòng chọn hình ảnh để tải lên.");

        if (file.Length > 5 * 1024 * 1024)
            throw new ValidationException("Dung lượng hình ảnh không được vượt quá 5 MB.");

        var extension = Path.GetExtension(file.FileName).ToLowerInvariant();
        if (extension is not (".png" or ".jpg" or ".jpeg" or ".webp"))
            throw new ValidationException("Chỉ chấp nhận tệp định dạng .png, .jpg, .jpeg, .webp.");

        var venue = await context.Facilities.FirstOrDefaultAsync(f => f.Id == targetVenueId, ct);
        if (venue is null)
            throw new NotFoundException("Cơ sở không tồn tại.");

        var folder = Path.Combine(environment.WebRootPath ?? Path.Combine(environment.ContentRootPath, "wwwroot"), "uploads", "venues");
        Directory.CreateDirectory(folder);

        var fileName = $"venue_{targetVenueId}_{Guid.NewGuid():N}{extension}";
        var fullPath = Path.Combine(folder, fileName);

        await using (var output = System.IO.File.Create(fullPath))
        {
            await file.CopyToAsync(output, ct);
        }

        var imageUrl = $"/uploads/venues/{fileName}";
        venue.ImageUrl = imageUrl;
        await context.SaveChangesAsync(ct);

        return Ok(new
        {
            success = true,
            message = "Tải lên hình ảnh sân thành công!",
            imageUrl,
            hinhAnh = imageUrl
        });
    }

    // 54. PATCH /api/owner/venues/{venueId}/status
    [HttpPatch("venues/{venueId:int}/status")]
    [HttpPut("venues/{venueId:int}/status")]
    public async Task<IActionResult> UpdateVenueStatus(int venueId, [FromBody] UpdateOwnerVenueStatusRequest request, CancellationToken ct)
    {
        await RequireVenueAccess(venueId, ct);
        var venue = await context.Facilities.FirstOrDefaultAsync(f => f.Id == venueId, ct);
        if (venue is null)
            throw new NotFoundException("Cơ sở không tồn tại.");

        var newStatus = (request.OperatingStatus ?? request.Status ?? "").Trim().ToUpperInvariant();
        if (newStatus is "TẠM NGỪNG" or "TAM NGUNG" or "TẠM NGƯNG" or "NGUNG_HOAT_DONG" or "SUSPENDED" or "PAUSE" or "PAUSED")
            newStatus = "TAM_NGUNG";
        else if (newStatus is "HOẠT ĐỘNG" or "HOAT DONG" or "OPEN" or "ACTIVE")
            newStatus = "HOAT_DONG";

        if (newStatus is not ("HOAT_DONG" or "TAM_NGUNG" or "AN"))
            throw new ValidationException("Trạng thái cơ sở không hợp lệ. Chỉ chấp nhận HOAT_DONG, TAM_NGUNG hoặc AN.");

        if (newStatus == "HOAT_DONG" && venue.ApprovalStatus != "DA_DUYET")
            throw new ConflictException("Cơ sở chưa được duyệt.");

        venue.OperatingStatus = newStatus;
        await context.SaveChangesAsync(ct);

        return Ok(new
        {
            success = true,
            venueId = venue.Id,
            operatingStatus = venue.OperatingStatus,
            message = venue.OperatingStatus == "TAM_NGUNG"
                ? "Đã tạm ngừng hoạt động cơ sở sân."
                : "Đã mở lại hoạt động cơ sở sân."
        });
    }

    private async Task<int> GetDefaultVenueIdAsync(CancellationToken ct)
    {
        var userId = currentUser.UserId ?? throw new UnauthorizedException();
        var venue = await context.Facilities.AsNoTracking().OrderBy(f => f.Id).FirstOrDefaultAsync(f => f.OwnerId == userId, ct);
        if (venue is null) throw new NotFoundException("Chưa tìm thấy cơ sở sân được gán cho tài khoản chủ sân.");
        return venue.Id;
    }

    private async Task LockCourtDate(int courtId, DateOnly date, CancellationToken ct)
    {
        var resource = $"BADMI-SLOT-{courtId}-{date:yyyyMMdd}";
        await context.Database.ExecuteSqlInterpolatedAsync($@"
DECLARE @result int;
EXEC @result=sys.sp_getapplock @Resource={resource}, @LockMode=N'Exclusive', @LockOwner=N'Transaction', @LockTimeout=10000;
IF @result<0 THROW 51012,N'Khung giờ đang được xử lý, vui lòng thử lại.',1;", ct);
    }

    private async Task<Booking> LockBooking(int id, CancellationToken ct)
    {
        var info = await context.Bookings.AsNoTracking().FirstAsync(b => b.Id == id, ct);
        await LockCourtDate(info.CourtId, info.UseDate, ct);
        // A row lock also serializes with payment/IPN updates that do not use the slot app-lock.
        var booking = await context.Bookings.FromSqlInterpolated($"SELECT * FROM dbo.LICH_DAT WITH (UPDLOCK,HOLDLOCK) WHERE MaDat={id}").SingleAsync(ct);
        return booking;
    }

    private async Task<Facility> RequireVenueAccess(int venueId, CancellationToken ct, bool operational = false)
    {
        var userId = currentUser.UserId ?? throw new UnauthorizedException();
        var venue = await context.Facilities.AsNoTracking().FirstOrDefaultAsync(f => f.Id == venueId, ct)
            ?? throw new NotFoundException("Cơ sở không tồn tại.");
        if (venue.OwnerId != userId && !currentUser.Roles.Contains("ADMIN"))
            throw new ForbiddenException("Cơ sở không thuộc quyền quản lý của bạn.");
        if (operational && (venue.ApprovalStatus != "DA_DUYET" || venue.OperatingStatus != "HOAT_DONG"))
            throw new ForbiddenException("Cơ sở phải được duyệt và hoạt động để vận hành đặt sân.");
        return venue;
    }

    private async Task RequireCourtAccess(int courtId, CancellationToken ct, bool operational = false)
    {
        var venueId = await context.Courts.Where(c => c.Id == courtId).Select(c => (int?)c.FacilityId).FirstOrDefaultAsync(ct)
            ?? throw new NotFoundException("Sân không tồn tại.");
        await RequireVenueAccess(venueId, ct, operational);
    }

    private async Task RequireBookingAccess(int id, CancellationToken ct, bool operational = false)
    {
        var courtId = await context.Bookings.Where(b => b.Id == id).Select(b => (int?)b.CourtId).FirstOrDefaultAsync(ct)
            ?? throw new NotFoundException("Đơn đặt sân không tồn tại.");
        await RequireCourtAccess(courtId, ct, operational);
    }

    private static string NormalizeBookingPaymentStatus(string? status)
    {
        var value = (status ?? "DA_THANH_TOAN").Trim().ToUpperInvariant();
        return value switch
        {
            "CHUA_THANH_TOAN" or "CHO_XAC_NHAN" or "DA_THANH_TOAN" or "TU_CHOI" or "DA_HOAN_TIEN" => value,
            "DANG_THANH_TOAN" => "CHO_XAC_NHAN",
            _ => "DA_THANH_TOAN"
        };
    }

    private static string NormalizeCourtStatus(string status)
    {
        var value = status.Trim().ToUpperInvariant();
        return value switch
        {
            "HOAT_DONG" or "BAO_TRI" or "AN" => value,
            "NGUNG_HOAT_DONG" => "AN",
            "SÂN TRỐNG" or "SAN TRONG" or "ACTIVE" or "HOẠT ĐỘNG" or "HOAT DONG" => "HOAT_DONG",
            "ĐANG CÓ KHÁCH" or "DANG CO KHACH" => "HOAT_DONG",
            "KHÓA" or "KHOA" or "KHÓA BẢO TRÌ" or "KHOA BAO TRI" or "LOCKED" => "BAO_TRI",
            "TAM_NGUNG" or "TẠM NGỪNG" or "TẠM NGƯNG" or "TAM NGUNG" or "SUSPENDED" or "PAUSED" => "BAO_TRI",
            _ => throw new ValidationException("Trạng thái sân không hợp lệ. Chỉ chấp nhận HOAT_DONG, BAO_TRI hoặc AN.")
        };
    }

}
