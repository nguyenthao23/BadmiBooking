using BadmiBooking.Api.Dtos;
using BadmiBooking.Api.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BadmiBooking.Api.Controllers;

[ApiController, Route("api/matches")]
public sealed class MatchesController(IMatchService matchService) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> GetMatches(
        [FromQuery] int? areaId,
        [FromQuery] string? skillLevel,
        [FromQuery] DateOnly? date,
        CancellationToken ct)
    {
        var result = await matchService.GetMatchesAsync(areaId, skillLevel, date, ct);
        return Ok(result);
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetMatchById(int id, CancellationToken ct)
    {
        var result = await matchService.GetMatchByIdAsync(id, ct);
        return Ok(result);
    }

    [Authorize(Roles = "KHACH_HANG"), HttpPost]
    public async Task<IActionResult> CreateMatch([FromBody] CreateMatchRequest request, CancellationToken ct)
    {
        var (sessionId, data) = await matchService.CreateMatchAsync(request, ct);
        return Created($"/api/matches/{sessionId}", new
        {
            success = true,
            message = "Đã mở phiên ghép và giữ sân đến hạn chốt muộn nhất. Khách hàng chưa phải thanh toán trước khi chốt danh sách.",
            data
        });
    }

    [Authorize(Roles = "KHACH_HANG"), HttpPost("{id:int}/apply")]
    public async Task<IActionResult> Apply(int id, [FromBody] ApplyMatchRequest? request, CancellationToken ct)
    {
        var result = await matchService.ApplyMatchAsync(id, request, ct);
        return Ok(result);
    }

    [Authorize(Roles = "KHACH_HANG"), HttpDelete("{id:int}/apply")]
    public async Task<IActionResult> CancelApply(int id, CancellationToken ct)
    {
        var result = await matchService.CancelApplyAsync(id, ct);
        return Ok(result);
    }

    [Authorize(Roles = "KHACH_HANG,ADMIN"), HttpGet("{id:int}/requests")]
    public async Task<IActionResult> GetRequests(int id, CancellationToken ct)
    {
        var result = await matchService.GetRequestsAsync(id, ct);
        return Ok(result);
    }

    [Authorize(Roles = "KHACH_HANG,ADMIN"), HttpPost("{id:int}/requests/{reqId:int}/approve")]
    public async Task<IActionResult> ApproveRequest(int id, int reqId, CancellationToken ct)
    {
        var result = await matchService.ApproveRequestAsync(id, reqId, ct);
        return Ok(result);
    }

    [Authorize(Roles = "KHACH_HANG,ADMIN,CHU_SAN"), HttpPost("{id:int}/requests/{reqId:int}/reject")]
    public async Task<IActionResult> RejectRequest(int id, int reqId, CancellationToken ct)
    {
        var result = await matchService.RejectRequestAsync(id, reqId, ct);
        return Ok(result);
    }

    [Authorize(Roles = "KHACH_HANG,ADMIN,CHU_SAN"), HttpDelete("{id:int}/members/{memberUserId:int}")]
    public async Task<IActionResult> RemoveMember(int id, int memberUserId, CancellationToken ct)
    {
        var result = await matchService.RemoveMemberAsync(id, memberUserId, ct);
        return Ok(result);
    }

    [Authorize(Roles = "KHACH_HANG"), HttpPost("{id:int}/close")]
    [Authorize(Roles = "KHACH_HANG"), HttpPost("{id:int}/lock")]
    [Authorize(Roles = "KHACH_HANG"), HttpPost("{id:int}/finalize")]
    public async Task<IActionResult> CloseSession(int id, CancellationToken ct)
    {
        var result = await matchService.CloseSessionAsync(id, ct);
        return Ok(result);
    }

    [Authorize(Roles = "KHACH_HANG"), HttpPost("{id:int}/pay-remaining")]
    public async Task<IActionResult> PayRemaining(int id, [FromBody] PayRemainingMatchRequest? request, CancellationToken ct)
    {
        var result = await matchService.PayRemainingAsync(id, request?.BankCode, request?.FrontendReturnUrl, ct);
        return Ok(result);
    }

    [Authorize(Roles = "KHACH_HANG"), HttpGet("{id:int}/payments")]
    public async Task<IActionResult> GetSessionPayments(int id, CancellationToken ct)
    {
        var result = await matchService.GetSessionPaymentsAsync(id, ct);
        return Ok(result);
    }

    [Authorize(Roles = "KHACH_HANG,ADMIN"), HttpDelete("{id:int}")]
    public async Task<IActionResult> DeleteSession(int id, CancellationToken ct)
    {
        var result = await matchService.DeleteSessionAsync(id, ct);
        return Ok(result);
    }
}
