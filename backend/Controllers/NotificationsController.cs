using BadmiBooking.Api.Data;
using BadmiBooking.Api.Domain.Entities;
using BadmiBooking.Api.Exceptions;
using BadmiBooking.Api.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BadmiBooking.Api.Controllers;

[ApiController]
[Route("api/notifications")]
[Authorize]
public sealed class NotificationsController(
    AppDbContext context,
    ICurrentUser currentUser) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> GetNotifications(CancellationToken ct)
    {
        var userId = currentUser.UserId;
        if (!userId.HasValue || userId.Value <= 0)
            return Unauthorized();

        var notifications = await context.Notifications
            .AsNoTracking()
            .Where(n => n.UserId == userId.Value)
            .OrderByDescending(n => n.CreatedAt)
            .Take(30)
            .Select(n => new
            {
                id = n.Id,
                title = n.Title,
                content = n.Content,
                type = n.Type,
                isRead = n.IsRead,
                link = n.ActionUrl ?? "lich_dat_cua_toi.html",
                createdAt = n.CreatedAt
            })
            .ToListAsync(ct);

        return Ok(notifications);
    }

    [HttpGet("unread-count")]
    public async Task<IActionResult> GetUnreadCount(CancellationToken ct)
    {
        var userId = currentUser.UserId;
        if (!userId.HasValue || userId.Value <= 0)
            return Ok(new { unreadCount = 0 });

        var count = await context.Notifications
            .AsNoTracking()
            .CountAsync(n => n.UserId == userId.Value && !n.IsRead, ct);

        return Ok(new { unreadCount = count });
    }

    [HttpPatch("{id:long}/read")]
    public async Task<IActionResult> MarkAsRead(long id, CancellationToken ct)
    {
        var userId = currentUser.UserId;
        if (!userId.HasValue || userId.Value <= 0)
            return Unauthorized();

        var notification = await context.Notifications
            .FirstOrDefaultAsync(n => n.Id == id && n.UserId == userId.Value, ct);

        if (notification is null)
            throw new NotFoundException("Thông báo không tồn tại.");

        notification.IsRead = true;
        await context.SaveChangesAsync(ct);

        return Ok(new
        {
            success = true,
            id = notification.Id,
            isRead = true,
            message = "Đã đánh dấu thông báo là đã đọc."
        });
    }

    [HttpPost("read-all")]
    public async Task<IActionResult> MarkAllAsRead(CancellationToken ct)
    {
        var userId = currentUser.UserId;
        if (!userId.HasValue || userId.Value <= 0)
            return Unauthorized();

        var unreadList = await context.Notifications
            .Where(n => n.UserId == userId.Value && !n.IsRead)
            .ToListAsync(ct);

        foreach (var item in unreadList)
        {
            item.IsRead = true;
        }

        await context.SaveChangesAsync(ct);

        return Ok(new
        {
            success = true,
            updatedCount = unreadList.Count,
            message = "Đã đánh dấu tất cả thông báo là đã đọc."
        });
    }
}
