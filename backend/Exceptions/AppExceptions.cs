namespace BadmiBooking.Api.Exceptions;

public abstract class AppException : Exception
{
    public int StatusCode { get; }

    protected AppException(string message, int statusCode = 400) : base(message)
    {
        StatusCode = statusCode;
    }
}

public sealed class ServiceUnavailableException(string message, string code) : AppException(message, 503)
{
    public string Code { get; } = code;
}

public sealed class ValidationException : AppException
{
    public string? Code { get; }

    public ValidationException(string message, string? code = null) : base(message, 400)
    {
        Code = code;
    }
}

public sealed class UnauthorizedException : AppException
{
    public UnauthorizedException(string message = "Chưa xác thực hoặc thông tin đăng nhập không đúng.") : base(message, 401) { }
}

public sealed class ForbiddenException : AppException
{
    public ForbiddenException(string message = "Không có quyền thực hiện thao tác này.") : base(message, 403) { }
}

public sealed class NotFoundException : AppException
{
    public NotFoundException(string message = "Không tìm thấy tài nguyên yêu cầu.") : base(message, 404) { }
}

public sealed class ConflictException : AppException
{
    public int? SqlErrorNumber { get; }

    public ConflictException(string message, int? sqlErrorNumber = null) : base(message, 409)
    {
        SqlErrorNumber = sqlErrorNumber;
    }
}

public sealed class AccountLockedException : AppException
{
    public AccountLockedException(string message = "Tài khoản tạm khóa do nhập sai mật khẩu nhiều lần. Vui lòng thử lại sau 15 phút.")
        : base(message, 423) { }
}

public sealed class DatabaseUnavailableException : AppException
{
    public string Code { get; }
    public int? SqlErrorNumber { get; }

    public DatabaseUnavailableException(string message = "Không kết nối được SQL Server; kiểm tra ConnectionStrings:BadmiBook, tên database và quyền truy cập.",
        string code = "DB_UNAVAILABLE", int? sqlErrorNumber = null)
        : base(message, 503)
    {
        Code = code;
        SqlErrorNumber = sqlErrorNumber;
    }
}

public sealed class DomainException : AppException
{
    public DomainException(string message) : base(message, 422) { }
}
