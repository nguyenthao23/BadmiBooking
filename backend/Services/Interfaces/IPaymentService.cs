using BadmiBooking.Api.Dtos;
using Microsoft.AspNetCore.Http;

namespace BadmiBooking.Api.Services.Interfaces;

public interface IPaymentService
{
    Task<object> InitializePaymentAsync(InitializePaymentRequest request, CancellationToken ct);
    Task<object> GetStatusAsync(int paymentId, CancellationToken ct);
    Task<object> GetStatusByReferenceAsync(string reference, CancellationToken ct);
    Task<(string Code, string Message)> ProcessIpnAsync(IQueryCollection query, CancellationToken ct);
    Task<string?> ProcessReturnAsync(IQueryCollection query, CancellationToken ct);
    Task SynchronizeMatchBookingPaymentStatus(int bookingId, CancellationToken ct);
    bool IsAllowedRedirectUrl(string? url);
    string ResolveReturnBaseUrl(string? requestedUrl);
}
