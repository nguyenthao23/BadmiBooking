using BadmiBooking.Api.Data;
using BadmiBooking.Api.Domain.Entities;
using BadmiBooking.Api.Exceptions;
using BadmiBooking.Api.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BadmiBooking.Api.Controllers;

[ApiController, Route("api/admin/venue-documents"), Authorize(Roles = "ADMIN")]
public sealed class VenueDocumentsController(AppDbContext db, ICurrentUser user, IWebHostEnvironment environment) : ControllerBase
{
    public sealed record ReviewInput(bool Accept, string? Reason);
    [HttpGet]
    public async Task<IActionResult> List([FromQuery] int venueId, CancellationToken ct)
        => Ok(await db.VenueDocuments.AsNoTracking().Where(d => d.FacilityId == venueId)
            .OrderByDescending(d => d.UploadedAt).Select(d => new { d.Id, d.DocumentType, d.Status, d.RejectionReason,
                d.UploadedAt, d.ReviewedAt, d.ReviewedBy }).ToListAsync(ct));

    [HttpGet("{id:long}/download")]
    public async Task<IActionResult> Download(long id, CancellationToken ct)
    {
        var actor = user.UserId ?? throw new UnauthorizedException();
        var doc = await db.VenueDocuments.AsNoTracking().FirstOrDefaultAsync(d => d.Id == id, ct)
            ?? throw new NotFoundException("Tài liệu không tồn tại.");
        // Preserve legacy paths; never fetch a user-provided URL or expose an arbitrary local path.
        if (doc.StoragePath != Path.GetFileName(doc.StoragePath) || !Guid.TryParseExact(Path.GetFileNameWithoutExtension(doc.StoragePath), "N", out _))
            throw new ConflictException("Tài liệu cũ dùng vị trí lưu khác. Quản trị viên cần đối chiếu kho tệp hiện có; dữ liệu cũ vẫn được giữ nguyên.");
        var path = Path.Combine(environment.ContentRootPath, "App_Data", "venue-documents", doc.StoragePath);
        if (!System.IO.File.Exists(path)) throw new NotFoundException("Tệp không có ở kho hiện tại; kiểm tra bản sao lưu tệp.");
        db.AdminAuditLogs.Add(new AdminAuditLog { AdminId = actor, Action = "DOWNLOAD_VENUE_DOCUMENT", TargetTable = "HO_SO_CO_SO",
            TargetId = doc.FacilityId, PreviousValue = System.Text.Json.JsonSerializer.Serialize(new { documentId = id }), Timestamp = DateTime.Now });
        await db.SaveChangesAsync(ct);
        return PhysicalFile(path, "application/octet-stream", doc.DocumentType + Path.GetExtension(path));
    }

    [HttpPost("{id:long}/review")]
    public async Task<IActionResult> Review(long id, ReviewInput request, CancellationToken ct)
    {
        var actor = user.UserId ?? throw new UnauthorizedException();
        if (!request.Accept && string.IsNullOrWhiteSpace(request.Reason) || request.Reason?.Length > 500)
            throw new ValidationException("Từ chối cần lý do tối đa 500 ký tự.");
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var doc = await db.VenueDocuments.FirstOrDefaultAsync(d => d.Id == id, ct) ?? throw new NotFoundException("Tài liệu không tồn tại.");
        if (doc.Status != "CHO_DUYET") throw new ConflictException("Tài liệu đã được xử lý; giữ nguyên lịch sử, tải tài liệu bổ sung khi cần.");
        doc.Status = request.Accept ? "DA_CHAP_NHAN" : "TU_CHOI";
        doc.ReviewedBy = actor; doc.ReviewedAt = DateTime.Now; doc.RejectionReason = request.Accept ? null : request.Reason?.Trim();
        db.AdminAuditLogs.Add(new AdminAuditLog { AdminId = actor, Action = "REVIEW_VENUE_DOCUMENT", TargetTable = "HO_SO_CO_SO",
            TargetId = doc.FacilityId, PreviousValue = System.Text.Json.JsonSerializer.Serialize(new { documentId = id, doc.Status, doc.RejectionReason }), Timestamp = DateTime.Now });
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct);
        return Ok(new { success = true, doc.Status });
    }
}
