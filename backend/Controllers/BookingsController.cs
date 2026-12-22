using BadmiBooking.Api.Dtos;
using BadmiBooking.Api.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BadmiBooking.Api.Controllers;

[ApiController, Route("api/bookings"), Authorize(Roles = "KHACH_HANG")]
public sealed class BookingsController(IBookingService bookingService) : ControllerBase
{
    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateBookingRequest request, CancellationToken ct)
    {
        var result = await bookingService.CreateBookingAsync(request, ct);
        return StatusCode(StatusCodes.Status201Created, new
        {
            success = true,
            message = "Đã tạo yêu cầu giữ chỗ tạm thời trong 15 phút. Đơn chưa được thanh toán hoặc xác nhận.",
            data = result
        });
    }

    [HttpGet("mine")]
    public async Task<IActionResult> Mine(CancellationToken ct)
    {
        var result = await bookingService.GetMyBookingsAsync(ct);
        return Ok(result);
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetById(int id, CancellationToken ct)
    {
        var result = await bookingService.GetBookingByIdAsync(id, ct);
        return Ok(new
        {
            success = true,
            data = result
        });
    }

    [HttpPost("{id:int}/cancel")]
    public async Task<IActionResult> Cancel(int id, [FromBody] CancelBookingRequest? request, CancellationToken ct)
    {
        await bookingService.CancelBookingAsync(id, request?.Reason, ct);
        return Ok(new
        {
            success = true,
            message = "Đã hủy đơn đặt sân thành công."
        });
    }
}
