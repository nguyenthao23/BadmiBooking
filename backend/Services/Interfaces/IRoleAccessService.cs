using BadmiBooking.Api.Dtos;

namespace BadmiBooking.Api.Services.Interfaces;

public interface IRoleAccessService
{
    RoleAccessResponse GetAccess(string role);
}
