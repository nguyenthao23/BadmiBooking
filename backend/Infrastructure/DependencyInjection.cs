using System.Security.Claims;
using System.Text;
using BadmiBooking.Api.Data;
using BadmiBooking.Api.Options;
using BadmiBooking.Api.Repositories;
using BadmiBooking.Api.Repositories.Interfaces;
using BadmiBooking.Api.Services;
using BadmiBooking.Api.Services.Interfaces;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Http;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;

namespace BadmiBooking.Api.Infrastructure;

public static class DependencyInjection
{
    public const string DatabaseUnavailableAuthMessage = "BADMIBOOK_DATABASE_UNAVAILABLE";

    public static IServiceCollection AddData(this IServiceCollection services, IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("BadmiBook");
        if (string.IsNullOrWhiteSpace(connectionString))
        {
            throw new InvalidOperationException(
                "Thiếu ConnectionStrings:BadmiBook. Hãy cấu hình bằng appsettings.Development.json, User Secrets hoặc ConnectionStrings__BadmiBook.");
        }

        SqlConnectionStringBuilder sqlSettings;
        try
        {
            sqlSettings = new SqlConnectionStringBuilder(connectionString);
        }
        catch (ArgumentException ex)
        {
            throw new InvalidOperationException("ConnectionStrings:BadmiBook không phải chuỗi kết nối SQL Server hợp lệ.", ex);
        }

        if (string.IsNullOrWhiteSpace(sqlSettings.DataSource))
        {
            throw new InvalidOperationException("ConnectionStrings:BadmiBook chưa khai báo Server/Data Source.");
        }

        if (string.IsNullOrWhiteSpace(sqlSettings.InitialCatalog) ||
            new[] { "master", "model", "msdb", "tempdb" }.Contains(sqlSettings.InitialCatalog, StringComparer.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException(
                "ConnectionStrings:BadmiBook phải khai báo database ứng dụng, không dùng database hệ thống.");
        }

        if (sqlSettings.IntegratedSecurity &&
            (!string.IsNullOrWhiteSpace(sqlSettings.UserID) || !string.IsNullOrWhiteSpace(sqlSettings.Password)))
        {
            throw new InvalidOperationException(
                "Không kết hợp Windows Authentication với User ID/Password. SQL Authentication dùng Integrated Security=False.");
        }

        services.AddDbContext<AppDbContext>(options =>
            options.UseSqlServer(connectionString, sqlOptions =>
            {
                sqlOptions.CommandTimeout(60);
                // Keep default non-retrying execution strategy so explicit BeginTransactionAsync calls work across repositories/controllers.
            }));

        services.AddScoped<IUnitOfWork>(sp => sp.GetRequiredService<AppDbContext>());

        return services;
    }

    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddHttpContextAccessor();
        services.AddHttpClient();
        services.Configure<SmtpOptions>(configuration.GetSection("Smtp"));
        services.AddSingleton<IPasswordResetDelivery, PasswordResetDelivery>();

        services.Configure<JwtOptions>(configuration.GetSection(JwtOptions.SectionName));
        services.Configure<BootstrapAdminOptions>(configuration.GetSection(BootstrapAdminOptions.SectionName));
        services.Configure<GoogleAuthOptions>(configuration.GetSection(GoogleAuthOptions.SectionName));

        services.AddSingleton<IClock, SystemClock>();
        services.AddSingleton<IPasswordHasherService, PasswordHasherService>();
        services.AddScoped<ICurrentUser, CurrentUser>();
        services.AddScoped<IJwtTokenService, JwtTokenService>();

        return services;
    }

    public static IServiceCollection AddRepositories(this IServiceCollection services)
    {
        services.AddScoped<IUserRepository, UserRepository>();
        services.AddScoped<IBookingRepository, BookingRepository>();
        services.AddScoped<IPublicDataRepository, PublicDataRepository>();
        services.AddScoped<IHealthRepository, HealthRepository>();

        return services;
    }

    public static IServiceCollection AddServices(this IServiceCollection services)
    {
        services.AddScoped<IAuthService, AuthService>();
        services.AddScoped<IBookingService, BookingService>();
        services.AddScoped<IPublicDataService, PublicDataService>();
        services.AddScoped<IHealthService, HealthService>();
        services.AddScoped<IRoleAccessService, RoleAccessService>();
        services.AddScoped<IMatchService, MatchService>();
        services.AddScoped<IPaymentService, PaymentService>();

        return services;
    }

    public static IServiceCollection AddJwtAuthentication(this IServiceCollection services, IConfiguration configuration)
    {
        var jwt = configuration.GetSection(JwtOptions.SectionName);
        var secret = jwt["SecretKey"];
        if (string.IsNullOrWhiteSpace(secret) || Encoding.UTF8.GetByteCount(secret) < 32 ||
            secret.Contains("REPLACE_WITH", StringComparison.OrdinalIgnoreCase) ||
            secret.Contains("YOUR_", StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException(
                "Jwt:SecretKey chưa được cấu hình. Hãy đặt Jwt__SecretKey bằng chuỗi ngẫu nhiên tối thiểu 32 byte trong User Secrets hoặc biến môi trường.");
        }

        var issuer = jwt["Issuer"];
        var audience = jwt["Audience"];
        if (string.IsNullOrWhiteSpace(issuer) || string.IsNullOrWhiteSpace(audience))
        {
            throw new InvalidOperationException("Jwt:Issuer và Jwt:Audience là bắt buộc.");
        }

        services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
            .AddJwtBearer(options =>
            {
                options.TokenValidationParameters = new TokenValidationParameters
                {
                    ValidateIssuer = true,
                    ValidateAudience = true,
                    ValidateLifetime = true,
                    ValidateIssuerSigningKey = true,
                    RequireExpirationTime = true,
                    ValidIssuer = issuer,
                    ValidAudience = audience,
                    IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret)),
                    NameClaimType = ClaimTypes.Name,
                    RoleClaimType = ClaimTypes.Role,
                    ClockSkew = TimeSpan.FromSeconds(30),
                    ValidAlgorithms = [SecurityAlgorithms.HmacSha256]
                };

                options.Events = new JwtBearerEvents
                {
                    OnMessageReceived = context =>
                    {
                        // 1. Ưu tiên đọc JWT từ HttpOnly Cookie (đảm bảo đồng bộ tuyệt đối giữa mọi tab trình duyệt)
                        if (context.Request.Cookies.TryGetValue("badmi_access_token", out var cookieToken) &&
                            !string.IsNullOrWhiteSpace(cookieToken))
                        {
                            context.Token = cookieToken.Trim();
                            return Task.CompletedTask;
                        }

                        // 2. Fallback: Nếu không có Cookie (ví dụ gọi từ Swagger hoặc khác hostname 127.0.0.1 vs localhost),
                        // JwtBearer sẽ tự động đọc từ Authorization: Bearer header như mặc định.
                        return Task.CompletedTask;
                    },

                    OnTokenValidated = async context =>
                    {
                        var principal = context.Principal;
                        var identity = principal?.Identity as ClaimsIdentity;

                        var userIdText = principal?.FindFirstValue(ClaimTypes.NameIdentifier);
                        var sessionId = principal?.FindFirstValue("jti");
                        var tokenSecurityStamp = principal?.FindFirstValue("security_stamp");

                        if (identity is null ||
                            !int.TryParse(userIdText, out var userId) ||
                            string.IsNullOrWhiteSpace(sessionId) ||
                            string.IsNullOrWhiteSpace(tokenSecurityStamp))
                        {
                            context.Response.Cookies.Delete("badmi_access_token", new CookieOptions { Path = "/" });
                            context.Fail("JWT không đủ thông tin phiên đăng nhập.");
                            return;
                        }

                        try
                        {
                            var userRepository = context.HttpContext.RequestServices.GetRequiredService<IUserRepository>();
                            var validation = await userRepository.ValidateUserSessionAsync(userId, sessionId, tokenSecurityStamp, context.HttpContext.RequestAborted);

                            if (validation is null)
                            {
                                context.Response.Cookies.Delete("badmi_access_token", new CookieOptions { Path = "/" });
                                context.Fail("Phiên đăng nhập hết hạn, đã đăng xuất hoặc tài khoản không còn hoạt động.");
                                return;
                            }

                            var roleClaimTypes = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
                            {
                                ClaimTypes.Role,
                                "role",
                                "roles"
                            };

                            foreach (var claim in identity.Claims.ToList())
                            {
                                if (roleClaimTypes.Contains(claim.Type) ||
                                    claim.Type == ClaimTypes.Name ||
                                    claim.Type == ClaimTypes.Email)
                                {
                                    identity.RemoveClaim(claim);
                                }
                            }

                            identity.AddClaim(new Claim(ClaimTypes.Name, validation.FullName));
                            identity.AddClaim(new Claim(ClaimTypes.Email, validation.Email));

                            var primaryRole = validation.Roles
                                .OrderBy(BadmiBooking.Api.Domain.Enums.UserRoleType.GetPriority)
                                .FirstOrDefault() ?? "KHACH_HANG";
                            identity.AddClaim(new Claim(ClaimTypes.Role, primaryRole));
                            identity.AddClaim(new Claim("role", primaryRole));

                            context.Principal = new ClaimsPrincipal(identity);
                        }
                        catch (SqlException ex)
                        {
                            var logger = context.HttpContext.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger("SessionValidation");
                            logger.LogError("SQL session validation failed. SqlErrorNumber={SqlErrorNumber}; TraceId={TraceId}", ex.Number, context.HttpContext.TraceIdentifier);
                            context.Fail(DatabaseUnavailableAuthMessage);
                        }
                    },

                    OnChallenge = async context =>
                    {
                        if (string.Equals(context.AuthenticateFailure?.Message, DatabaseUnavailableAuthMessage, StringComparison.Ordinal))
                        {
                            context.HandleResponse();
                            context.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
                            await context.Response.WriteAsJsonAsync(new
                            {
                                message = "Backend tạm thời không xác thực được phiên vì mất kết nối SQL Server. Hãy kiểm tra database rồi thử lại."
                            });
                        }
                    }
                };
            });

        return services;
    }

    public static IServiceCollection AddSwaggerDocumentation(this IServiceCollection services)
    {
        services.AddEndpointsApiExplorer();
        services.AddSwaggerGen(options =>
        {
            options.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
            {
                Name = "Authorization",
                Type = SecuritySchemeType.Http,
                Scheme = "bearer",
                BearerFormat = "JWT",
                In = ParameterLocation.Header,
                Description = "Nhập JWT Access Token."
            });

            options.AddSecurityRequirement(new OpenApiSecurityRequirement
            {
                {
                    new OpenApiSecurityScheme
                    {
                        Reference = new OpenApiReference
                        {
                            Type = ReferenceType.SecurityScheme,
                            Id = "Bearer"
                        }
                    },
                    Array.Empty<string>()
                }
            });
        });

        return services;
    }
}
