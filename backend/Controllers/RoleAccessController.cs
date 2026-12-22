using BadmiBooking.Api.Domain.Enums;
using BadmiBooking.Api.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BadmiBooking.Api.Controllers;

[ApiController, Route("api/access")]
public sealed class RoleAccessController(IRoleAccessService roleAccessService) : ControllerBase
{
    [Authorize(Roles = UserRoleType.Customer), HttpGet("customer")]
    public IActionResult Customer() => Ok(roleAccessService.GetAccess(UserRoleType.Customer));

    [Authorize(Roles = UserRoleType.Owner), HttpGet("owner")]
    public IActionResult Owner() => Ok(roleAccessService.GetAccess(UserRoleType.Owner));

    [Authorize(Roles = UserRoleType.Admin), HttpGet("admin")]
    public IActionResult Admin() => Ok(roleAccessService.GetAccess(UserRoleType.Admin));
}
