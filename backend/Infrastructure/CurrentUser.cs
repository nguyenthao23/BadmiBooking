using System.Security.Claims;
using BadmiBooking.Api.Domain.Enums;
using Microsoft.AspNetCore.Http;

namespace BadmiBooking.Api.Infrastructure;

public sealed class CurrentUser(IHttpContextAccessor httpContextAccessor) : ICurrentUser
{
    private ClaimsPrincipal? Principal => httpContextAccessor.HttpContext?.User;

    public int? UserId =>
        int.TryParse(Principal?.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;

    public string? FullName =>
        Principal?.Identity?.Name ?? Principal?.FindFirstValue(ClaimTypes.Name);

    public string? Email =>
        Principal?.FindFirstValue(ClaimTypes.Email);

    public IReadOnlyList<string> Roles =>
        Principal?.FindAll(ClaimTypes.Role)
            .Select(c => c.Value.Trim())
            .Where(r => !string.IsNullOrWhiteSpace(r))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToArray() ?? Array.Empty<string>();

    public string? PrimaryRole =>
        Roles.OrderBy(UserRoleType.GetPriority).FirstOrDefault();

    public string? SessionId =>
        Principal?.FindFirstValue("jti");

    public bool IsAuthenticated =>
        Principal?.Identity?.IsAuthenticated == true;
}
