using System.Text.Json;
using BadmiBooking.Api.Exceptions;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Http;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace BadmiBooking.Api.Middleware;

public sealed class GlobalExceptionHandler(ILogger<GlobalExceptionHandler> logger) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext ctx, Exception ex, CancellationToken ct)
    {
        var (status, title, message, sqlErrorNumber, customStatus) = ex switch
        {
            ValidationException ve => (StatusCodes.Status400BadRequest, "Dữ liệu không hợp lệ", ve.Message, (int?)null, (string?)null),
            UnauthorizedException ue => (StatusCodes.Status401Unauthorized, "Chưa xác thực", ue.Message, null, null),
            ForbiddenException fe => (StatusCodes.Status403Forbidden, "Không có quyền", fe.Message, null, null),
            NotFoundException nfe => (StatusCodes.Status404NotFound, "Không tìm thấy", nfe.Message, null, null),
            ConflictException ce => (StatusCodes.Status409Conflict, "Xung đột dữ liệu", ce.Message, ce.SqlErrorNumber, null),
            AccountLockedException ale => (StatusCodes.Status423Locked, "Tài khoản bị khóa", ale.Message, null, null),
            DomainException de => (StatusCodes.Status422UnprocessableEntity, "Vi phạm quy tắc nghiệp vụ", de.Message, null, null),
            DatabaseUnavailableException due => (StatusCodes.Status503ServiceUnavailable, "Dịch vụ cơ sở dữ liệu không khả dụng", due.Message, null, "unavailable"),
            ServiceUnavailableException se => (StatusCodes.Status503ServiceUnavailable, "Dịch vụ chưa sẵn sàng", se.Message, null, "unavailable"),
            OperationCanceledException => (499, "Yêu cầu bị hủy", "Yêu cầu đã bị hủy giữa chừng.", null, null),
            BadHttpRequestException or JsonException => (StatusCodes.Status400BadRequest, "Dữ liệu không hợp lệ", "Dữ liệu gửi lên không đúng định dạng JSON hoặc vượt quá giới hạn cho phép.", null, null),
            DbUpdateException dbEx => MapDbUpdateException(dbEx),
            SqlException sqlEx => MapSqlException(sqlEx),
            _ => (StatusCodes.Status500InternalServerError, "Lỗi hệ thống", "Đã xảy ra lỗi hệ thống không mong muốn.", (int?)null, (string?)null)
        };

        if (status == StatusCodes.Status500InternalServerError)
        {
            logger.LogError(ex, "Unhandled exception occurred. TraceId: {TraceId}", ctx.TraceIdentifier);
        }

        if (ctx.Response.HasStarted || ct.IsCancellationRequested)
        {
            return true;
        }

        ctx.Response.StatusCode = status;

        var responsePayload = new Dictionary<string, object?>
        {
            ["message"] = message,
            ["title"] = title,
            ["status"] = customStatus ?? (object)status,
            ["traceId"] = ctx.TraceIdentifier
        };

        if (sqlErrorNumber.HasValue)
        {
            responsePayload["sqlErrorNumber"] = sqlErrorNumber.Value;
        }

        if (ex is DatabaseUnavailableException databaseError)
        {
            responsePayload["code"] = databaseError.Code;
            responsePayload["sqlErrorNumber"] = databaseError.SqlErrorNumber;
        }
        if (ex is ServiceUnavailableException serviceError) responsePayload["code"] = serviceError.Code;

        await ctx.Response.WriteAsJsonAsync(responsePayload, ct);
        return true;
    }

    private static (int Status, string Title, string Message, int? SqlErrorNumber, string? CustomStatus) MapDbUpdateException(DbUpdateException ex)
    {
        if (ex.InnerException is SqlException sqlEx)
            return MapSqlException(sqlEx);

        return (StatusCodes.Status409Conflict, "Xung đột dữ liệu", "Không thể lưu thay đổi do xung đột dữ liệu.", null, null);
    }

    private static (int Status, string Title, string Message, int? SqlErrorNumber, string? CustomStatus) MapSqlException(SqlException ex)
    {
        if (ex.Number is >= 51000 and <= 51999)
            return (StatusCodes.Status409Conflict, "Xung đột dữ liệu", ex.Message, ex.Number, null);

        if (ex.Number is 2601 or 2627)
            return (StatusCodes.Status409Conflict, "Xung đột dữ liệu", "Dữ liệu bị trùng lặp hoặc đã tồn tại.", ex.Number, null);

        if (ex.Number is 2628 or 8152)
            return (StatusCodes.Status400BadRequest, "Dữ liệu không hợp lệ", "Dữ liệu nhập vượt quá độ dài cho phép.", ex.Number, null);

        if (ex.Number == 547)
            return (StatusCodes.Status409Conflict, "Xung đột dữ liệu", "Thao tác vi phạm ràng buộc liên kết dữ liệu.", ex.Number, null);

        if (ex.Number is 18456 or 18452 or 4060 or 916 or -2 or 20 or 26 or 40 or 53 or 64 or 233 or 258 or 10060 or 10061 or 11001 or -1)
            return (StatusCodes.Status503ServiceUnavailable, "Dịch vụ cơ sở dữ liệu không khả dụng", "Dịch vụ cơ sở dữ liệu tạm thời không khả dụng. Vui lòng thử lại sau.", ex.Number, "unavailable");

        return (StatusCodes.Status500InternalServerError, "Lỗi hệ thống", "Đã xảy ra lỗi hệ thống không mong muốn.", null, null);
    }
}
