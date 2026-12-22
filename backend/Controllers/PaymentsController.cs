using BadmiBooking.Api.Dtos;
using BadmiBooking.Api.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BadmiBooking.Api.Controllers;

[ApiController, Route("api/payments")]
public sealed class PaymentsController(IPaymentService paymentService) : ControllerBase
{
    [Authorize(Roles = "KHACH_HANG"), HttpPost("initialize")]
    public async Task<IActionResult> Initialize([FromBody] InitializePaymentRequest request, CancellationToken ct)
    {
        var result = await paymentService.InitializePaymentAsync(request, ct);
        return Ok(result);
    }

    [Authorize(Roles = "KHACH_HANG"), HttpGet("{paymentId:int}/status")]
    public async Task<IActionResult> GetStatus(int paymentId, CancellationToken ct)
    {
        var result = await paymentService.GetStatusAsync(paymentId, ct);
        return Ok(result);
    }

    [AllowAnonymous, HttpGet("reference/{reference}/status")]
    public async Task<IActionResult> GetStatusByReference(string reference, CancellationToken ct)
    {
        var result = await paymentService.GetStatusByReferenceAsync(reference, ct);
        return Ok(result);
    }

    // Server-to-server IPN. Must be reachable over a public HTTPS URL in the VNPAY Merchant portal.
    [AllowAnonymous, HttpGet("vnpay/ipn")]
    public async Task<IActionResult> Ipn(CancellationToken ct)
    {
        var (code, message) = await paymentService.ProcessIpnAsync(Request.Query, ct);
        return Ok(new { RspCode = code, Message = message });
    }

    // Browser return from VNPAY. Also reconciles payment if signature is valid.
    [AllowAnonymous, HttpGet("vnpay/return")]
    public async Task<IActionResult> ReturnFromVnpay(CancellationToken ct)
    {
        var redirectUrl = await paymentService.ProcessReturnAsync(Request.Query, ct);
        if (redirectUrl is null)
            return Content("VNPAY đã chuyển về hệ thống. Hãy quay lại trang Badmi Booking để kiểm tra trạng thái giao dịch.", "text/plain; charset=utf-8");

        return Redirect(redirectUrl);
    }
}
