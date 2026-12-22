using BadmiBooking.Api.Data;
using BadmiBooking.Api.Domain.Entities;
using BadmiBooking.Api.Exceptions;
using BadmiBooking.Api.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BadmiBooking.Api.Controllers;

public sealed record WeeklyHourInput(byte DayOfWeek, bool IsClosed, TimeOnly OpenTime, TimeOnly CloseTime);
public sealed record OnboardingCourtInput(int? Id, string Name, string CourtType, decimal DayPrice, decimal NightPrice, string? Note);
public sealed record OwnerOnboardingInput(int VenueId, string Name, string Address, int AreaId, string PhoneNumber,
    string? Description, List<WeeklyHourInput> Hours, List<OnboardingCourtInput> Courts,
    string? PeakHourStart = null, string? BankName = null, string? BankAccount = null, string? BankAccountNumber = null,
    string? BankHolder = null, string? BankAccountHolder = null);

[ApiController, Route("api/owner/onboarding"), Authorize(Roles = "CHU_SAN")]
public sealed class OwnerOnboardingController(AppDbContext db, ICurrentUser user, IWebHostEnvironment environment) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken ct)
    {
        var id = user.UserId ?? throw new UnauthorizedException();
        var venues = await db.Facilities.AsNoTracking().Include(f => f.OperatingHours).Include(f => f.Courts)
            .Where(f => f.OwnerId == id).OrderBy(f => f.Id).ToListAsync(ct);
        return Ok(venues.Select(f => new { f.Id, f.Name, f.Address, f.AreaId, f.PhoneNumber, f.Description,
            peakHourStart = f.PriceCutoffTime.ToString(@"hh\:mm"),
            bankName = f.BankName,
            bankAccount = f.BankAccountNumber,
            bankAccountNumber = f.BankAccountNumber,
            bankHolder = f.BankAccountHolder,
            bankAccountHolder = f.BankAccountHolder,
            f.ApprovalStatus, f.OperatingStatus,
            hours = f.OperatingHours.OrderBy(h => h.DayOfWeek).Select(h => new { h.DayOfWeek, h.IsClosed,
                openTime = h.OpenTime.ToString(@"hh\:mm"), closeTime = h.CloseTime.ToString(@"hh\:mm") }),
            courts = f.Courts.OrderBy(c => c.DisplayOrder).ThenBy(c => c.Id).Select(c => new { c.Id, c.Name, c.CourtType, c.DayPrice, c.NightPrice, c.Note, c.Status }) }));
    }

    [HttpPut]
    public async Task<IActionResult> Save(OwnerOnboardingInput request, CancellationToken ct)
    {
        var ownerId = user.UserId ?? throw new UnauthorizedException();
        if (string.IsNullOrWhiteSpace(request.Name) || request.Name.Trim().Length is < 2 or > 180 ||
            string.IsNullOrWhiteSpace(request.Address) || request.Address.Trim().Length is < 5 or > 300 ||
            string.IsNullOrWhiteSpace(request.PhoneNumber) || request.PhoneNumber.Length > 20)
            throw new ValidationException("Tên, địa chỉ và điện thoại cơ sở không hợp lệ.");
        if (request.Hours is null || request.Hours.Count != 7 || request.Hours.Select(h => h.DayOfWeek).Distinct().Count() != 7 ||
            request.Hours.All(h => h.IsClosed) ||
            request.Hours.Any(h => h.DayOfWeek is < 1 or > 7 || (!h.IsClosed && (h.OpenTime >= h.CloseTime ||
                !BadmiBooking.Api.Domain.CourtPricing.IsHalfHour(h.OpenTime) || !BadmiBooking.Api.Domain.CourtPricing.IsHalfHour(h.CloseTime)))))
            throw new ValidationException("Khai báo đủ 7 ngày và ít nhất một ngày mở cửa; giờ hoạt động phải theo mốc 30 phút trong cùng ngày.");
        if (request.Courts is null || request.Courts.Count == 0 || request.Courts.Any(c => string.IsNullOrWhiteSpace(c.Name) ||
            c.Name.Trim().Length > 80 || !string.IsNullOrWhiteSpace(c.CourtType) && c.CourtType is not ("VIP" or "TIEU_CHUAN") || c.DayPrice <= 0 || c.NightPrice <= 0 || c.DayPrice > 9999999999m || c.NightPrice > 9999999999m || c.Note?.Length > 500))
            throw new ValidationException("Cần ít nhất một sân có tên và giá hợp lệ.");
        if (request.Courts.GroupBy(c => c.Name.Trim(), StringComparer.OrdinalIgnoreCase).Any(g => g.Count() > 1))
            throw new ValidationException("Tên sân bị trùng trong yêu cầu.");
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var venue = await db.Facilities.Include(f => f.Courts).Include(f => f.OperatingHours)
            .FirstOrDefaultAsync(f => f.Id == request.VenueId && f.OwnerId == ownerId, ct)
            ?? throw new NotFoundException("Cơ sở không thuộc tài khoản này.");
        if (venue.ApprovalStatus == "DA_DUYET")
            throw new ConflictException("Cơ sở đã duyệt: dùng màn quản lý sân để vận hành; không gửi lại onboarding làm gián đoạn lịch hiện có.");
        if (!await db.Areas.AnyAsync(a => a.Id == request.AreaId && a.Status, ct))
            throw new ValidationException("Khu vực không tồn tại hoặc không hoạt động.");
        venue.Name = request.Name.Trim(); venue.Address = request.Address.Trim(); venue.AreaId = request.AreaId;
        venue.PhoneNumber = request.PhoneNumber.Trim(); venue.Description = request.Description?.Trim();
        if (!string.IsNullOrWhiteSpace(request.PeakHourStart) && TimeSpan.TryParse(request.PeakHourStart, out var ph))
            venue.PriceCutoffTime = ph;
        if (!string.IsNullOrWhiteSpace(request.BankName))
            venue.BankName = request.BankName.Trim();
        var bankAcc = request.BankAccount ?? request.BankAccountNumber;
        if (!string.IsNullOrWhiteSpace(bankAcc))
            venue.BankAccountNumber = bankAcc.Trim();
        var bankHolder = request.BankHolder ?? request.BankAccountHolder;
        if (!string.IsNullOrWhiteSpace(bankHolder))
            venue.BankAccountHolder = bankHolder.Trim();
        venue.ApprovalStatus = "CHO_DUYET"; venue.OperatingStatus = "AN";
        foreach (var hour in request.Hours)
        {
            var stored = venue.OperatingHours.FirstOrDefault(h => h.DayOfWeek == hour.DayOfWeek);
            if (stored is null) { stored = new OperatingHour { FacilityId = venue.Id, DayOfWeek = hour.DayOfWeek }; db.OperatingHours.Add(stored); }
            stored.IsClosed = hour.IsClosed; stored.OpenTime = hour.OpenTime.ToTimeSpan(); stored.CloseTime = hour.CloseTime.ToTimeSpan();
        }
        for (var courtIndex = 0; courtIndex < request.Courts.Count; courtIndex++)
        {
            var court = request.Courts[courtIndex];
            var stored = court.Id.HasValue ? venue.Courts.FirstOrDefault(c => c.Id == court.Id.Value) : null;
            if (court.Id.HasValue && stored is null) throw new ForbiddenException("Mã sân không thuộc cơ sở.");
            if (stored is null) { stored = new Court { FacilityId = venue.Id, Status = "HOAT_DONG" }; db.Courts.Add(stored); }
            stored.Name = court.Name.Trim();
            if (!string.IsNullOrWhiteSpace(court.CourtType))
                stored.CourtType = court.CourtType;
            stored.DisplayOrder = courtIndex + 1;
            stored.DayPrice = court.DayPrice; stored.NightPrice = court.NightPrice; stored.Note = court.Note?.Trim();
        }
        // Omitted courts/documents are retained. No replacement/delete of existing rows.
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Ok(new { success = true, message = "Đã lưu hồ sơ và gửi chờ duyệt. Các sân/hồ sơ cũ được giữ nguyên." });
    }

    [HttpGet("{venueId:int}/documents")]
    public async Task<IActionResult> Documents(int venueId, CancellationToken ct)
    {
        await RequireOwner(venueId, ct);
        return Ok(await db.VenueDocuments.AsNoTracking().Where(d => d.FacilityId == venueId)
            .OrderByDescending(d => d.UploadedAt).Select(d => new { d.Id, d.DocumentType, d.Status, d.RejectionReason, d.UploadedAt }).ToListAsync(ct));
    }

    [HttpPost("{venueId:int}/documents"), RequestSizeLimit(6 * 1024 * 1024)]
    public async Task<IActionResult> Upload(int venueId, [FromForm] string documentType, IFormFile file, CancellationToken ct)
    {
        await RequireOwner(venueId, ct);
        if (string.IsNullOrWhiteSpace(documentType) || !System.Text.RegularExpressions.Regex.IsMatch(documentType, "^[A-Z0-9_]{2,40}$"))
            throw new ValidationException("Mã loại tài liệu phải gồm 2–40 ký tự A-Z, số hoặc dấu gạch dưới.");
        if (file is null || file.Length is <= 0 or > 5 * 1024 * 1024) throw new ValidationException("Tài liệu tối đa 5 MB.");
        await using var buffer = new MemoryStream(); await file.CopyToAsync(buffer, ct);
        var bytes = buffer.ToArray();
        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        var valid = ext == ".pdf" && bytes.AsSpan().StartsWith("%PDF-"u8) ||
            ext == ".png" && bytes.AsSpan().StartsWith(new byte[] {137,80,78,71,13,10,26,10}) ||
            ext is ".jpg" or ".jpeg" && bytes.AsSpan().StartsWith(new byte[] {255,216,255});
        if (!valid) throw new ValidationException("Chỉ nhận PDF/PNG/JPEG có chữ ký đúng định dạng.");
        var directory = Path.Combine(environment.ContentRootPath, "App_Data", "venue-documents");
        Directory.CreateDirectory(directory);
        var name = $"{Guid.NewGuid():N}{ext}";
        await System.IO.File.WriteAllBytesAsync(Path.Combine(directory, name), bytes, ct);
        db.VenueDocuments.Add(new VenueDocument { FacilityId = venueId, DocumentType = documentType, StoragePath = name });
        await db.SaveChangesAsync(ct);
        return Ok(new { success = true, message = "Đã lưu tài liệu riêng tư, chờ Admin kiểm tra." });
    }

    [HttpPost("{venueId:int}/submit")]
    public async Task<IActionResult> Submit(int venueId, CancellationToken ct)
    {
        await RequireOwner(venueId, ct);
        var venue = await db.Facilities.FirstOrDefaultAsync(f => f.Id == venueId, ct)
            ?? throw new NotFoundException("Cơ sở không tồn tại.");
        if (venue.ApprovalStatus == "DA_DUYET")
            throw new ConflictException("Cơ sở đã được duyệt; không cần gửi lại.");
        venue.ApprovalStatus = "CHO_DUYET";
        venue.OperatingStatus = "AN";
        await db.SaveChangesAsync(ct);
        return Ok(new { success = true, message = "Đã gửi hồ sơ cơ sở lên Admin chờ phê duyệt!" });
    }

    private async Task RequireOwner(int venueId, CancellationToken ct)
    {
        var id = user.UserId ?? throw new UnauthorizedException();
        if (!await db.Facilities.AnyAsync(f => f.Id == venueId && f.OwnerId == id, ct)) throw new ForbiddenException("Cơ sở không thuộc tài khoản này.");
    }
}
