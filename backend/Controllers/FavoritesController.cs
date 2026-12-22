using BadmiBooking.Api.Data;
using BadmiBooking.Api.Domain.Entities;
using BadmiBooking.Api.Exceptions;
using BadmiBooking.Api.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BadmiBooking.Api.Controllers;

[ApiController, Route("api")]
public sealed class FavoritesController(AppDbContext context, ICurrentUser currentUser) : ControllerBase
{
    [Authorize(Roles = "KHACH_HANG"), HttpGet("favorites")]
    public async Task<IActionResult> GetFavorites(CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId)
            throw new UnauthorizedException();

        var favIds = await context.FavoriteFacilities
            .AsNoTracking()
            .Where(f => f.UserId == userId)
            .OrderByDescending(f => f.SavedAt)
            .Select(f => f.FacilityId)
            .ToListAsync(ct);

        return Ok(new
        {
            success = true,
            data = favIds,
            favorites = favIds
        });
    }

    [Authorize(Roles = "KHACH_HANG"), HttpPost("venues/{id:int}/favorite")]
    public async Task<IActionResult> ToggleFavorite(int id, CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId)
            throw new UnauthorizedException();

        var facilityExists = await context.Facilities.AnyAsync(f => f.Id == id, ct);
        if (!facilityExists)
            throw new NotFoundException("Cơ sở không tồn tại.");

        var existing = await context.FavoriteFacilities
            .FirstOrDefaultAsync(f => f.UserId == userId && f.FacilityId == id, ct);

        if (existing is not null)
        {
            context.FavoriteFacilities.Remove(existing);
            await context.SaveChangesAsync(ct);
            return Ok(new
            {
                success = true,
                isFavorite = false,
                message = "Đã bỏ khỏi danh sách yêu thích!"
            });
        }

        var newFav = new FavoriteFacility
        {
            UserId = userId,
            FacilityId = id,
            SavedAt = DateTime.Now
        };
        context.FavoriteFacilities.Add(newFav);
        await context.SaveChangesAsync(ct);

        return Ok(new
        {
            success = true,
            isFavorite = true,
            message = "Đã thêm vào danh sách yêu thích!"
        });
    }
}
