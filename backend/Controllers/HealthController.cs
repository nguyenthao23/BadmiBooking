using BadmiBooking.Api.Services.Interfaces;
using Microsoft.AspNetCore.Mvc;

namespace BadmiBooking.Api.Controllers;

[ApiController, Route("api/health")]
public sealed class HealthController(IHealthService healthService) : ControllerBase
{
    [HttpGet]
    public IActionResult Get() => Ok(healthService.GetHealth());

    [HttpGet("ready")]
    public async Task<IActionResult> Ready(CancellationToken ct)
        => Ok(await healthService.GetReadinessAsync(ct));

    [HttpGet("db")]
    public async Task<IActionResult> Db(CancellationToken ct)
    {
        var result = await healthService.GetDatabaseHealthAsync(ct);
        return Ok(result);
    }
}
