using BadmiBooking.Api.Dtos;
using BadmiBooking.Api.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BadmiBooking.Api.Controllers;

[ApiController, Route("api")]
public sealed class PublicDataController(IPublicDataService publicDataService) : ControllerBase
{
    [HttpGet("areas")]
    public async Task<IActionResult> Areas(CancellationToken ct)
    {
        var result = await publicDataService.GetAreasAsync(ct);
        return Ok(result);
    }

    [HttpGet("venues")]
    public async Task<IActionResult> Venues(
        [FromQuery] int? areaId,
        [FromQuery] string? keyword,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 12,
        CancellationToken ct = default)
    {
        var result = await publicDataService.GetVenuesAsync(areaId, keyword, page, pageSize, ct);
        return Ok(result);
    }

    [HttpGet("venues/{id:int}")]
    public async Task<IActionResult> Venue(int id, CancellationToken ct)
    {
        var result = await publicDataService.GetVenueByIdAsync(id, ct);
        return Ok(result);
    }

    [HttpGet("venues/{id:int}/courts")]
    public async Task<IActionResult> Courts(int id, CancellationToken ct)
    {
        var result = await publicDataService.GetCourtsByVenueAsync(id, ct);
        return Ok(result);
    }

    [HttpGet("courts")]
    public async Task<IActionResult> GetAllCourts([FromQuery] int? venueId, CancellationToken ct)
    {
        if (venueId.HasValue)
        {
            var result = await publicDataService.GetCourtsByVenueAsync(venueId.Value, ct);
            return Ok(result);
        }
        var allCourts = await publicDataService.GetAllCourtsAsync(ct);
        return Ok(allCourts);
    }

    [HttpGet("venues/{id:int}/price-policy")]
    public async Task<IActionResult> VenuePricePolicy(int id, CancellationToken ct)
    {
        var venue = await publicDataService.GetVenueByIdAsync(id, ct);
        if (venue == null) return NotFound(new { message = "Không tìm thấy cơ sở." });
        return Ok(new
        {
            venueId = id,
            peakHourStart = venue.TryGetValue("peakHourStart", out var ph) ? ph : "17:00",
            standardDayPrice = venue.TryGetValue("standardDayPrice", out var sdp) ? sdp : 80000m,
            standardNightPrice = venue.TryGetValue("standardNightPrice", out var snp) ? snp : 120000m,
            vipDayPrice = venue.TryGetValue("vipDayPrice", out var vdp) ? vdp : 120000m,
            vipNightPrice = venue.TryGetValue("vipNightPrice", out var vnp) ? vnp : 160000m,
            hasStandardCourts = venue.TryGetValue("hasStandardCourts", out var hsc) ? hsc : true,
            hasVipCourts = venue.TryGetValue("hasVipCourts", out var hvc) ? hvc : false,
        });
    }

    [HttpGet("courts/{id:int}/availability")]
    public async Task<IActionResult> Availability(int id, [FromQuery] DateOnly date, CancellationToken ct)
    {
        var result = await publicDataService.GetCourtAvailabilityAsync(id, date, ct);
        return Ok(result);
    }

    [HttpGet("venues/{id:int}/reviews")]
    public async Task<IActionResult> Reviews(int id, CancellationToken ct)
    {
        var result = await publicDataService.GetVenueReviewsAsync(id, ct);
        return Ok(result);
    }

    [Authorize(Roles = "KHACH_HANG"), HttpGet("venues/{id:int}/reviewable-bookings")]
    public async Task<IActionResult> ReviewableBookings(int id, CancellationToken ct)
    {
        var result = await publicDataService.GetReviewableBookingsAsync(id, ct);
        return Ok(result);
    }

    [Authorize(Roles = "KHACH_HANG"), HttpPost("venues/{id:int}/reviews")]
    public async Task<IActionResult> CreateReview(int id, [FromBody] CreateReviewRequest request, CancellationToken ct)
    {
        var result = await publicDataService.CreateReviewAsync(id, request, ct);
        return Created($"/api/venues/{id}/reviews", new
        {
            success = true,
            message = "Đánh giá của bạn đã được ghi nhận thành công!",
            data = result
        });
    }
}
