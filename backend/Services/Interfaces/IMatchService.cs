using BadmiBooking.Api.Dtos;

namespace BadmiBooking.Api.Services.Interfaces;

public interface IMatchService
{
    Task<IReadOnlyList<object>> GetMatchesAsync(int? areaId, string? skillLevel, DateOnly? date, CancellationToken ct);
    Task<object> GetMatchByIdAsync(int id, CancellationToken ct);
    Task<(int SessionId, object Data)> CreateMatchAsync(CreateMatchRequest request, CancellationToken ct);
    Task<object> ApplyMatchAsync(int id, ApplyMatchRequest? request, CancellationToken ct);
    Task<object> CancelApplyAsync(int id, CancellationToken ct);
    Task<IReadOnlyList<object>> GetRequestsAsync(int id, CancellationToken ct);
    Task<object> ApproveRequestAsync(int id, int reqId, CancellationToken ct);
    Task<object> RejectRequestAsync(int id, int reqId, CancellationToken ct);
    Task<object> RemoveMemberAsync(int id, int memberUserId, CancellationToken ct);
    Task<object> CloseSessionAsync(int id, CancellationToken ct);
    Task<object> PayRemainingAsync(int id, string? bankCode, string? frontendReturnUrl, CancellationToken ct);
    Task<object> GetSessionPaymentsAsync(int id, CancellationToken ct);
    Task<object> DeleteSessionAsync(int id, CancellationToken ct);
    Task<int> RebuildMatchPaymentAllocationsAsync(int matchSessionId, CancellationToken ct = default);
}
