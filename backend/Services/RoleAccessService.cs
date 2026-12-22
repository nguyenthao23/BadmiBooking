using BadmiBooking.Api.Infrastructure;
using BadmiBooking.Api.Dtos;
using BadmiBooking.Api.Services.Interfaces;

namespace BadmiBooking.Api.Services;

public sealed class RoleAccessService(ICurrentUser currentUser) : IRoleAccessService
{
    public RoleAccessResponse GetAccess(string role)
    {
        return new RoleAccessResponse(
            currentUser.UserId?.ToString(),
            currentUser.FullName,
            role,
            Authorized: true);
    }
}
