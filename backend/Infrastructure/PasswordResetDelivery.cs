using System.Net;
using System.Net.Mail;
using System.Text;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace BadmiBooking.Api.Infrastructure;

public sealed class SmtpOptions
{
    public bool Enabled { get; set; } = true;
    public string Host { get; set; } = "smtp.gmail.com";
    public int Port { get; set; } = 587;
    public string From { get; set; } = "badmibook.system@gmail.com";
    public string UserName { get; set; } = "badmibook.system@gmail.com";
    public string Password { get; set; } = "";
    public bool EnableSsl { get; set; } = true;
}

public interface IPasswordResetDelivery
{
    bool IsConfigured { get; }
    Task SendAsync(string recipient, string code, CancellationToken ct);
    Task SendRegistrationOtpAsync(string recipient, string code, string type, CancellationToken ct);
}

public sealed class PasswordResetDelivery(IOptions<SmtpOptions> options, ILogger<PasswordResetDelivery>? logger = null) : IPasswordResetDelivery
{
    private readonly SmtpOptions settings = options.Value;
    public bool IsConfigured => settings.Enabled && !string.IsNullOrWhiteSpace(settings.Host)
        && !string.IsNullOrWhiteSpace(settings.Password)
        && MailAddress.TryCreate(settings.From, out _) && settings.Port is > 0 and <= 65535;

    public async Task SendAsync(string recipient, string code, CancellationToken ct)
    {
        if (!IsConfigured || string.IsNullOrWhiteSpace(settings.Password))
            throw new InvalidOperationException("Hệ thống SMTP gửi email thật chưa được cấu hình đầy đủ thông tin xác thực.");

        logger?.LogInformation("Đang gửi email mã OTP khôi phục mật khẩu thật tới {Recipient} qua SMTP {Host}:{Port}", recipient, settings.Host, settings.Port);

        using var message = new MailMessage
        {
            From = new MailAddress(settings.From, "BadmiBook"),
            Subject = "BadmiBook - Mã khôi phục mật khẩu",
            Body = $@"<!DOCTYPE html>
<html>
<head><meta charset=""utf-8""></head>
<body style=""font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f5f7f5; margin: 0; padding: 24px;"">
    <div style=""max-width: 520px; margin: 0 auto; background: #ffffff; border-radius: 14px; padding: 32px; border: 1px solid #d5e0db; box-shadow: 0 4px 12px rgba(0,0,0,0.05);"">
        <div style=""text-align: center; margin-bottom: 24px;"">
            <h1 style=""color: #17644c; font-size: 26px; margin: 0; font-weight: 700;"">BadmiBook</h1>
            <p style=""color: #56695f; font-size: 14px; margin-top: 6px;"">Khôi phục mật khẩu tài khoản</p>
        </div>
        <p style=""font-size: 15px; color: #18322b; line-height: 1.6;"">Xin chào,</p>
        <p style=""font-size: 15px; color: #18322b; line-height: 1.6;"">Hệ thống nhận được yêu cầu đặt lại mật khẩu cho tài khoản liên kết với email <strong>{recipient}</strong>.</p>
        <div style=""background: #eef6f1; border: 1px dashed #17644c; border-radius: 10px; padding: 20px; text-align: center; margin: 24px 0;"">
            <div style=""font-size: 13px; font-weight: 600; text-transform: uppercase; color: #17644c; letter-spacing: 1px;"">Mã xác thực OTP gồm 6 chữ số</div>
            <div style=""font-size: 38px; font-weight: 800; color: #17644c; letter-spacing: 8px; font-family: Consolas, monospace; margin: 12px 0;"">{code}</div>
            <div style=""font-size: 13px; color: #56695f;"">Mã này có hiệu lực trong vòng <strong>15 phút</strong> và chỉ sử dụng được một lần.</div>
        </div>
        <p style=""font-size: 13px; color: #d9534f; line-height: 1.5; margin: 16px 0;"">
            ⚠️ <strong>Lưu ý bảo mật:</strong> Không cung cấp mã OTP này cho bất kỳ ai, kể cả nhân viên BadmiBook.
        </p>
        <p style=""font-size: 14px; color: #56695f; line-height: 1.5;"">Nếu bạn không gửi yêu cầu này, vui lòng bỏ qua email hoặc đổi mật khẩu hiện tại nếu nghi ngờ tài khoản bị lộ.</p>
        <div style=""border-top: 1px solid #e2e8f0; margin-top: 28px; padding-top: 18px; text-align: center; font-size: 12px; color: #8a9b92;"">
            © {DateTime.UtcNow.Year} BadmiBook. Hệ thống đặt sân cầu lông trực tuyến.
        </div>
    </div>
</body>
</html>",
            IsBodyHtml = true,
            BodyEncoding = Encoding.UTF8,
            SubjectEncoding = Encoding.UTF8
        };
        message.To.Add(recipient);

        using var smtp = new SmtpClient(settings.Host, settings.Port)
        {
            EnableSsl = settings.EnableSsl,
            DeliveryMethod = SmtpDeliveryMethod.Network,
            UseDefaultCredentials = false
        };

        if (!string.IsNullOrWhiteSpace(settings.UserName))
            smtp.Credentials = new NetworkCredential(settings.UserName, settings.Password);

        await smtp.SendMailAsync(message, ct);
        logger?.LogInformation("Đã gửi email khôi phục thành công tới {Recipient} qua SMTP {Host}", recipient, settings.Host);
    }

    public async Task SendRegistrationOtpAsync(string recipient, string code, string type, CancellationToken ct)
    {
        if (!IsConfigured || string.IsNullOrWhiteSpace(settings.Password))
            throw new InvalidOperationException("Hệ thống SMTP gửi email thật chưa được cấu hình đầy đủ thông tin xác thực.");

        logger?.LogInformation("Đang gửi email mã OTP đăng ký [{Type}] tới {Recipient} qua SMTP {Host}:{Port}", type, recipient, settings.Host, settings.Port);

        var isGoogleMerge = string.Equals(type, "LINK_GOOGLE_ACCOUNT", StringComparison.OrdinalIgnoreCase);
        var subject = isGoogleMerge
            ? "BadmiBook - Mã xác thực gộp mật khẩu tài khoản Google"
            : "BadmiBook - Mã xác thực đăng ký tài khoản";
        var subtitle = isGoogleMerge
            ? "Xác thực & Thiết lập mật khẩu cho tài khoản Google"
            : "Xác thực tạo tài khoản mới";
        var intro = isGoogleMerge
            ? $"Hệ thống nhận được yêu cầu thiết lập mật khẩu trực tiếp cho tài khoản Google liên kết với email <strong>{recipient}</strong>. Vui lòng sử dụng mã OTP dưới đây để xác minh chính chủ:"
            : $"Chào mừng bạn đến với BadmiBook! Để hoàn tất việc tạo tài khoản cho email <strong>{recipient}</strong>, vui lòng nhập mã xác thực OTP bên dưới:";

        using var message = new MailMessage
        {
            From = new MailAddress(settings.From, "BadmiBook"),
            Subject = subject,
            Body = $@"<!DOCTYPE html>
<html>
<head><meta charset=""utf-8""></head>
<body style=""font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f5f7f5; margin: 0; padding: 24px;"">
    <div style=""max-width: 520px; margin: 0 auto; background: #ffffff; border-radius: 14px; padding: 32px; border: 1px solid #d5e0db; box-shadow: 0 4px 12px rgba(0,0,0,0.05);"">
        <div style=""text-align: center; margin-bottom: 24px;"">
            <h1 style=""color: #17644c; font-size: 26px; margin: 0; font-weight: 700;"">BadmiBook</h1>
            <p style=""color: #56695f; font-size: 14px; margin-top: 6px;"">{subtitle}</p>
        </div>
        <p style=""font-size: 15px; color: #18322b; line-height: 1.6;"">Xin chào,</p>
        <p style=""font-size: 15px; color: #18322b; line-height: 1.6;"">{intro}</p>
        <div style=""background: #eef6f1; border: 1px dashed #17644c; border-radius: 10px; padding: 20px; text-align: center; margin: 24px 0;"">
            <div style=""font-size: 13px; font-weight: 600; text-transform: uppercase; color: #17644c; letter-spacing: 1px;"">Mã xác thực OTP gồm 6 chữ số</div>
            <div style=""font-size: 38px; font-weight: 800; color: #17644c; letter-spacing: 8px; font-family: Consolas, monospace; margin: 12px 0;"">{code}</div>
            <div style=""font-size: 13px; color: #56695f;"">Mã có hiệu lực trong vòng <strong>15 phút</strong>.</div>
        </div>
        <p style=""font-size: 13px; color: #d9534f; line-height: 1.5; margin: 16px 0;"">
            ⚠️ <strong>Lưu ý:</strong> Tuyệt đối không chia sẻ mã này cho bất kỳ ai để bảo vệ quyền truy cập tài khoản.
        </p>
        <div style=""border-top: 1px solid #e2e8f0; margin-top: 28px; padding-top: 18px; text-align: center; font-size: 12px; color: #8a9b92;"">
            © {DateTime.UtcNow.Year} BadmiBook. Nền tảng đặt sân cầu lông tiện lợi &amp; tin cậy.
        </div>
    </div>
</body>
</html>",
            IsBodyHtml = true,
            BodyEncoding = Encoding.UTF8,
            SubjectEncoding = Encoding.UTF8
        };
        message.To.Add(recipient);

        using var smtp = new SmtpClient(settings.Host, settings.Port)
        {
            EnableSsl = settings.EnableSsl,
            DeliveryMethod = SmtpDeliveryMethod.Network,
            UseDefaultCredentials = false
        };

        if (!string.IsNullOrWhiteSpace(settings.UserName))
            smtp.Credentials = new NetworkCredential(settings.UserName, settings.Password);

        await smtp.SendMailAsync(message, ct);
        logger?.LogInformation("Đã gửi email OTP đăng ký thành công tới {Recipient} qua SMTP {Host}", recipient, settings.Host);
    }
}
