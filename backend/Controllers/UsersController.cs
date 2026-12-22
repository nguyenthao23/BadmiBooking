using BadmiBooking.Api.Data;
using BadmiBooking.Api.Exceptions;
using BadmiBooking.Api.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BadmiBooking.Api.Controllers;

public sealed record UpdateUserProfileRequest(
    string? FullName,
    string? PhoneNumber,
    string? SkillLevel);

[ApiController, Route("api/users"), Authorize]
public sealed class UsersController(AppDbContext context, ICurrentUser currentUser, IWebHostEnvironment environment) : ControllerBase
{
    [HttpGet("me")]
    public async Task<IActionResult> GetProfile(CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId)
            throw new UnauthorizedException();

        var user = await context.UserAccounts
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.Id == userId, ct);

        if (user is null)
            throw new NotFoundException("Người dùng không tồn tại.");

        var totalBookings = await context.Bookings.CountAsync(b => b.UserId == userId, ct);
        var totalMatches = await context.MatchParticipants.CountAsync(r => r.UserId == userId && r.Status == "DA_DUYET", ct);

        return Ok(new
        {
            success = true,
            id = user.Id,
            userId = user.Id,
            fullName = user.FullName,
            email = user.Email,
            phoneNumber = user.PhoneNumber,
            role = currentUser.PrimaryRole ?? user.Role,
            skillLevel = "Trung bình",
            avatarUrl = user.AvatarUrl,
            hasPassword = !string.IsNullOrWhiteSpace(user.PasswordHash),
            createdAt = user.CreatedAt.ToString("O"),
            totalBookings,
            totalMatchesJoined = totalMatches
        });
    }

    [HttpPut("me")]
    public async Task<IActionResult> UpdateProfile([FromBody] UpdateUserProfileRequest request, CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId)
            throw new UnauthorizedException();

        if (request is null)
            throw new ValidationException("Dữ liệu cập nhật không hợp lệ.");

        var user = await context.UserAccounts.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null)
            throw new NotFoundException("Người dùng không tồn tại.");

        if (request.FullName is not null)
        {
            var name = request.FullName.Trim();
            if (name.Length is < 2 or > 120)
                throw new ValidationException("Họ tên phải có từ 2 đến 120 ký tự.");
            if (name.Contains('<') || name.Contains('>') || name.Any(char.IsControl))
                throw new ValidationException("Họ tên chứa ký tự không hợp lệ.");
            user.FullName = name;
        }

        if (request.PhoneNumber is not null)
        {
            var phone = request.PhoneNumber.Trim();
            if (phone.Length > 0)
            {
                var normalized = System.Text.RegularExpressions.Regex.Replace(phone, @"[\s().-]", string.Empty);
                if (normalized.StartsWith("+84")) normalized = "0" + normalized[3..];
                else if (normalized.StartsWith("84") && normalized.Length == 11) normalized = "0" + normalized[2..];
                if (!System.Text.RegularExpressions.Regex.IsMatch(normalized, @"^0(3|5|7|8|9)[0-9]{8}$"))
                    throw new ValidationException("Số điện thoại không hợp lệ. Bắt buộc gồm 10 chữ số (đầu số di động Việt Nam).");
                var duplicate = await context.UserAccounts.AnyAsync(
                    u => u.Id != userId && u.PhoneNumber == normalized, ct);
                if (duplicate) throw new ConflictException("Số điện thoại đã được sử dụng bởi tài khoản khác.", 51540);
                user.PhoneNumber = normalized;
            }
            else
            {
                user.PhoneNumber = null;
            }
        }

        await context.SaveChangesAsync(ct);

        return Ok(new
        {
            success = true,
            message = "Cập nhật thông tin thành công!",
            data = new
            {
                id = user.Id,
                fullName = user.FullName,
                email = user.Email,
                phoneNumber = user.PhoneNumber,
                role = currentUser.PrimaryRole ?? user.Role,
                skillLevel = "Trung bình"
            }
        });
    }

    [HttpPost("me/avatar")]
[Consumes("multipart/form-data")]
[RequestSizeLimit(2 * 1024 * 1024)]
public async Task<IActionResult> UpdateAvatar(IFormFile? file, CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId) throw new UnauthorizedException();
        if (file is null || file.Length == 0) throw new ValidationException("Vui lòng chọn ảnh đại diện.");
        if (file.Length > 2 * 1024 * 1024) throw new ValidationException("Ảnh đại diện không được vượt quá 2 MB.");

        var extension = Path.GetExtension(file.FileName).ToLowerInvariant();
        var allowed = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ".jpg", ".jpeg", ".png", ".webp" };
        if (!allowed.Contains(extension)) throw new ValidationException("Chỉ chấp nhận JPG, PNG hoặc WebP.");

        await using var input = file.OpenReadStream();
        var header = new byte[12];
        var read = await input.ReadAsync(header.AsMemory(0, header.Length), ct);
        var isJpeg = read >= 3 && header[0] == 0xFF && header[1] == 0xD8 && header[2] == 0xFF;
        var isPng = read >= 8 && header.Take(8).SequenceEqual(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 });
        var isWebp = read >= 12 && System.Text.Encoding.ASCII.GetString(header, 0, 4) == "RIFF" &&
                     System.Text.Encoding.ASCII.GetString(header, 8, 4) == "WEBP";
        if (!(isJpeg || isPng || isWebp)) throw new ValidationException("Nội dung tệp không phải ảnh hợp lệ.");

        var user = await context.UserAccounts.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null) throw new NotFoundException("Người dùng không tồn tại.");

        var folder = Path.Combine(environment.WebRootPath ?? Path.Combine(environment.ContentRootPath, "wwwroot"), "uploads", "avatars");
        Directory.CreateDirectory(folder);
        var fileName = $"{userId}_{Guid.NewGuid():N}{extension}";
        var fullPath = Path.Combine(folder, fileName);
        await using (var output = System.IO.File.Create(fullPath))
        {
            input.Position = 0;
            await input.CopyToAsync(output, ct);
        }

        var previousUrl = user.AvatarUrl;
        user.AvatarUrl = $"/uploads/avatars/{fileName}";
        await context.SaveChangesAsync(ct);

        // Remove only a previous file inside the avatar upload folder.
        if (!string.IsNullOrWhiteSpace(previousUrl) && previousUrl.StartsWith("/uploads/avatars/", StringComparison.Ordinal))
        {
            var oldPath = Path.Combine(folder, Path.GetFileName(previousUrl));
            if (System.IO.File.Exists(oldPath) && !string.Equals(oldPath, fullPath, StringComparison.OrdinalIgnoreCase))
                System.IO.File.Delete(oldPath);
        }

        return Ok(new { success = true, message = "Cập nhật ảnh đại diện thành công.", avatarUrl = user.AvatarUrl });
    }

}
