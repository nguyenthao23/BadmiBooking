
using BadmiBooking.Api.Data;
using BadmiBooking.Api.Infrastructure;
using BadmiBooking.Api.Middleware;
using Microsoft.AspNetCore.RateLimiting;
using System.Threading.RateLimiting;

var builder = WebApplication.CreateBuilder(args);

// Exception handling
builder.Services.AddExceptionHandler<GlobalExceptionHandler>();
builder.Services.AddProblemDetails();

// Caching and Response Compression
builder.Services.AddMemoryCache();
builder.Services.AddResponseCompression(options =>
{
    options.EnableForHttps = true;
});

// Controllers and Swagger
builder.Services.AddControllers()
    .ConfigureApiBehaviorOptions(options =>
    {
        options.InvalidModelStateResponseFactory = context =>
        {
            var errors = context.ModelState
                .Where(x => x.Value?.Errors.Count > 0)
                .ToDictionary(
                    k => k.Key,
                    v => v.Value!.Errors.Select(e =>
                        string.IsNullOrWhiteSpace(e.ErrorMessage) ? "Giá trị không hợp lệ." : e.ErrorMessage).ToArray());

            return new Microsoft.AspNetCore.Mvc.BadRequestObjectResult(new
            {
                message = "Dữ liệu gửi lên không hợp lệ hoặc sai định dạng.",
                title = "Dữ liệu không hợp lệ",
                status = StatusCodes.Status400BadRequest,
                errors,
                traceId = context.HttpContext.TraceIdentifier
            });
        };
    });
builder.Services.Configure<BadmiBooking.Api.Options.VnpayOptions>(builder.Configuration.GetSection(BadmiBooking.Api.Options.VnpayOptions.SectionName));
builder.Services.AddSingleton<BadmiBooking.Api.Services.VnpayGateway>();
builder.Services.AddSwaggerDocumentation();

// Database
builder.Services.AddData(builder.Configuration);

// Infrastructure
builder.Services.AddInfrastructure(builder.Configuration);

// Repositories and Services
builder.Services.AddRepositories();
builder.Services.AddServices();
builder.Services.AddHostedService<BadmiBooking.Api.Infrastructure.BookingLifecycleHostedService>();

// Authentication and Authorization
builder.Services.AddJwtAuthentication(builder.Configuration);
builder.Services.AddAuthorization();
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("PasswordRecovery", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 10, Window = TimeSpan.FromMinutes(15), QueueLimit = 0 }));
});

// CORS
builder.Services.AddCors(options =>
{
    options.AddPolicy("FrontendDev", policy =>
    {
        policy
            .SetIsOriginAllowed(_ => true)
            .AllowAnyHeader()
            .AllowAnyMethod()
            .AllowCredentials();
    });
    options.AddDefaultPolicy(policy =>
    {
        policy
            .SetIsOriginAllowed(_ => true)
            .AllowAnyHeader()
            .AllowAnyMethod()
            .AllowCredentials();
    });
});

var app = builder.Build();

var databaseTarget = new Microsoft.Data.SqlClient.SqlConnectionStringBuilder(builder.Configuration.GetConnectionString("BadmiBook"));
app.Logger.LogInformation("Configured SQL target. Server={Server}; Database={Database}; Authentication={Authentication}. No migration/seed is run at startup.",
    databaseTarget.DataSource, databaseTarget.InitialCatalog,
    databaseTarget.IntegratedSecurity ? "Windows" : "SQL/Configured");

// Exception handling middleware
app.UseExceptionHandler();

// Swagger
app.UseSwagger();
app.UseSwaggerUI();

// CORS
app.UseCors("FrontendDev");
app.UseRouting();
app.UseRateLimiter();

// Authentication and Authorization
app.UseAuthentication();
app.UseAuthorization();

// Static files are used only for validated user-uploaded avatars.
var webRootPath = app.Environment.WebRootPath
    ?? Path.Combine(app.Environment.ContentRootPath, "wwwroot");
Directory.CreateDirectory(webRootPath);
app.UseResponseCompression();
app.UseStaticFiles();

// Map API Controllers
app.MapControllers();

app.Run();

public partial class Program { }
