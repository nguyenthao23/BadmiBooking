using System.Globalization;
using System.Net;
using BadmiBooking.Api.Data;
using BadmiBooking.Api.Domain.Entities;
using BadmiBooking.Api.Dtos;
using BadmiBooking.Api.Exceptions;
using BadmiBooking.Api.Infrastructure;
using BadmiBooking.Api.Options;
using BadmiBooking.Api.Services.Interfaces;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace BadmiBooking.Api.Services;

public sealed class PaymentService(
    AppDbContext db,
    ICurrentUser currentUser,
    VnpayGateway vnpay,
    IConfiguration configuration,
    IHttpContextAccessor httpContextAccessor,
    ILogger<PaymentService> logger) : IPaymentService
{
    private VnpayOptions _settings => vnpay.Settings;

    public bool IsAllowedRedirectUrl(string? url)
    {
        if (string.IsNullOrWhiteSpace(url)) return false;
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri)) return false;
        if (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps) return false;

        var host = uri.Host;
        if (string.Equals(host, "localhost", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(host, "127.0.0.1", StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        var allowedOrigins = configuration.GetSection("AllowedOrigins").Get<string[]>() ?? Array.Empty<string>();
        foreach (var origin in allowedOrigins)
        {
            if (string.IsNullOrWhiteSpace(origin)) continue;
            if (Uri.TryCreate(origin, UriKind.Absolute, out var originUri))
            {
                if (string.Equals(originUri.Host, host, StringComparison.OrdinalIgnoreCase))
                    return true;
            }
            else if (string.Equals(origin.Trim(), host, StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }
        }

        return false;
    }

    public string ResolveReturnBaseUrl(string? requestedUrl)
    {
        var fallback = !string.IsNullOrWhiteSpace(vnpay.Settings.FrontendReturnUrl)
            ? vnpay.Settings.FrontendReturnUrl
            : "http://127.0.0.1:5500/frontend/pages/vnpay_return.html";

        if (!string.IsNullOrWhiteSpace(requestedUrl) && IsAllowedRedirectUrl(requestedUrl))
        {
            return requestedUrl;
        }

        var httpContext = httpContextAccessor.HttpContext;
        if (httpContext != null)
        {
            if (httpContext.Request.Headers.TryGetValue("Referer", out var referer)
                && Uri.TryCreate(referer.ToString(), UriKind.Absolute, out var refUri)
                && IsAllowedRedirectUrl(referer.ToString()))
            {
                var basePath = refUri.AbsolutePath;
                var lastSlash = basePath.LastIndexOf('/');
                var dirPath = lastSlash >= 0 ? basePath[..(lastSlash + 1)] : "/";
                return $"{refUri.Scheme}://{refUri.Authority}{dirPath}vnpay_return.html";
            }

            if (httpContext.Request.Headers.TryGetValue("Origin", out var origin)
                && Uri.TryCreate(origin.ToString(), UriKind.Absolute, out var originUri)
                && IsAllowedRedirectUrl(origin.ToString()))
            {
                return $"{originUri.Scheme}://{originUri.Authority}/frontend/pages/vnpay_return.html";
            }
        }

        return fallback;
    }

    public async Task<object> InitializePaymentAsync(InitializePaymentRequest request, CancellationToken ct)
    {
        if (!vnpay.IsConfigured)
            throw new ServiceUnavailableException("VNPAY chưa được cấu hình đầy đủ ở backend. Vui lòng kiểm tra User Secrets/biến môi trường.", "VNPAY_NOT_CONFIGURED");

        if (currentUser.UserId is not { } userId)
            throw new UnauthorizedException("Vui lòng đăng nhập lại.");

        var providedCount = (request.BookingId.HasValue ? 1 : 0)
            + (request.AllocationId.HasValue ? 1 : 0)
            + (request.MatchSessionId.HasValue ? 1 : 0);

        if (providedCount != 1
            || (request.BookingId.HasValue && request.BookingId.Value <= 0)
            || (request.AllocationId.HasValue && request.AllocationId.Value <= 0)
            || (request.MatchSessionId.HasValue && request.MatchSessionId.Value <= 0))
            throw new ValidationException("Cần cung cấp chính xác một mã đơn đặt sân, mã khoản chia tiền hoặc mã phiên ghép cần đóng thay.");

        var idempotencyKey = string.IsNullOrWhiteSpace(request.IdempotencyKey)
            ? Guid.NewGuid().ToString("N")
            : request.IdempotencyKey.Trim();
        if (idempotencyKey.Length > 100)
            throw new ValidationException("Idempotency key không được vượt quá 100 ký tự.");

        var bankCode = string.IsNullOrWhiteSpace(request.BankCode) ? null : request.BankCode.Trim().ToUpperInvariant();
        if (bankCode is not null && (bankCode.Length > 20 || !bankCode.All(char.IsLetterOrDigit)))
            throw new ValidationException("Mã ngân hàng không hợp lệ.");

        await using var transaction = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        try
        {
            MatchPaymentAllocation? allocation = null;
            MatchSession? matchSession = null;
            Booking? booking;
            if (request.MatchSessionId.HasValue)
            {
                matchSession = await db.MatchSessions.Include(m => m.Booking)
                    .FirstOrDefaultAsync(m => m.Id == request.MatchSessionId.Value, ct);
                if (matchSession is null || matchSession.Booking is null)
                    throw new NotFoundException("Không tìm thấy phiên ghép sân.");
                if (matchSession.HostUserId != userId)
                    throw new ForbiddenException("Chỉ người tạo phiên (Chủ kèo) mới có quyền đóng thay phần còn thiếu.");
                if (matchSession.Status is not ("DU_NGUOI" or "CHO_THANH_TOAN"))
                    throw new ConflictException("Phiên ghép chưa chốt danh sách hoặc không trong giai đoạn thu tiền.");
                if (matchSession.Booking.HoldExpiresAt.HasValue && matchSession.Booking.HoldExpiresAt.Value <= DateTime.Now)
                    throw new ConflictException("Thời gian giữ sân của phiên ghép đã hết.");

                var unpaid = await db.MatchPaymentAllocations
                    .Where(a => a.MatchSessionId == matchSession.Id && a.Status != "DA_THANH_TOAN")
                    .ToListAsync(ct);
                if (unpaid.Count == 0)
                    throw new ConflictException("Tất cả các thành viên đã thanh toán đủ; không có khoản còn thiếu.");

                booking = matchSession.Booking;
            }
            else if (request.AllocationId.HasValue)
            {
                allocation = await db.MatchPaymentAllocations.Include(a => a.MatchSession)
                    .FirstOrDefaultAsync(a => a.Id == request.AllocationId.Value, ct);
                if (allocation is null)
                    throw new NotFoundException("Không tìm thấy khoản chia tiền của phiên ghép.");
                if (allocation.UserId != userId) throw new ForbiddenException();
                if (allocation.Status == "DA_THANH_TOAN")
                    throw new ConflictException("Bạn đã thanh toán phần chi phí của phiên ghép này.");
                if (allocation.Status is "HET_HAN" or "DA_HUY" or "CHO_HOAN_TIEN" or "DA_HOAN_TIEN")
                    throw new ConflictException("Khoản chia tiền đã hết hạn hoặc không còn hiệu lực.");
                if (allocation.PaymentDeadline <= DateTime.Now)
                {
                    allocation.Status = "HET_HAN";
                    await db.SaveChangesAsync(ct);
                    await transaction.CommitAsync(ct);
                    throw new ConflictException("Đã quá hạn thanh toán khoản chia tiền này.");
                }
                if (allocation.MatchSession?.Status is not ("DU_NGUOI" or "CHO_THANH_TOAN"))
                    throw new ConflictException("Phiên ghép không còn trong giai đoạn thu tiền.");

                booking = await db.Bookings.FirstOrDefaultAsync(b => b.Id == allocation.BookingId, ct);
            }
            else
            {
                booking = await db.Bookings.FirstOrDefaultAsync(b => b.Id == request.BookingId!.Value, ct);
            }

            if (booking is null)
                throw new NotFoundException("Không tìm thấy đơn đặt sân liên kết.");

            if (allocation is not null || matchSession is not null)
            {
                if (booking.Status is not ("CHO_XAC_NHAN" or "DA_XAC_NHAN"))
                    throw new ConflictException("Lịch đặt của phiên ghép đã hủy hoặc hết hạn.");
                if (booking.UseDate.ToDateTime(TimeOnly.FromTimeSpan(booking.StartTime)) <= DateTime.Now)
                    throw new ConflictException("Không thể thanh toán phiên ghép đã đến giờ sử dụng sân.");
                if (booking.HoldExpiresAt.HasValue && booking.HoldExpiresAt.Value <= DateTime.Now)
                    throw new ConflictException("Thời gian giữ sân của phiên ghép đã hết.");
            }

            if (allocation is null && matchSession is null)
            {
                if (booking.UserId != userId) throw new ForbiddenException();
                if (await db.MatchPaymentAllocations.AnyAsync(a => a.BookingId == booking.Id, ct))
                    throw new ConflictException("Đây là lịch ghép sân chia tiền. Hãy thanh toán khoản được phân bổ trong mục Ghép sân, không thanh toán toàn bộ đơn đặt sân.");
                if (booking.Status is not ("CHO_XAC_NHAN" or "DA_XAC_NHAN"))
                    throw new ConflictException("Đơn đặt sân đã hủy, bị từ chối hoặc hết hạn nên không thể thanh toán.");
                if (booking.UseDate.ToDateTime(TimeOnly.FromTimeSpan(booking.StartTime)) <= DateTime.Now)
                    throw new ConflictException("Không thể thanh toán đơn đã đến giờ sử dụng sân.");
                if (booking.Status == "CHO_XAC_NHAN" && booking.HoldExpiresAt.HasValue && booking.HoldExpiresAt.Value <= DateTime.Now)
                    throw new ConflictException("Thời gian giữ chỗ đã hết. Vui lòng chọn khung giờ khác.");
                if (booking.PaymentStatus == "DA_THANH_TOAN"
                    || await db.Payments.AnyAsync(p => p.BookingId == booking.Id && p.MatchPaymentAllocationId == null && p.Status == "DA_XAC_NHAN", ct))
                    throw new ConflictException("Đơn đặt sân này đã được thanh toán.");
            }

            var clientReturnUrl = ResolveReturnBaseUrl(request.FrontendReturnUrl);

            var existingByKey = await db.Payments.Include(p => p.Booking)
                .FirstOrDefaultAsync(p => p.IdempotencyKey == idempotencyKey, ct);
            if (existingByKey is not null)
            {
                if (existingByKey.CreatedBy != userId || existingByKey.BookingId != booking.Id
                    || existingByKey.MatchPaymentAllocationId != allocation?.Id || existingByKey.Provider != "VNPAY")
                    throw new ConflictException("Idempotency key đã được sử dụng cho giao dịch khác.");
                if (existingByKey.Status == "DA_XAC_NHAN")
                    throw new ConflictException("Giao dịch này đã được thanh toán.");
                if (existingByKey.Status == "DANG_THANH_TOAN" && existingByKey.ExpiresAt > DateTime.Now)
                {
                    if (!string.IsNullOrWhiteSpace(clientReturnUrl))
                    {
                        existingByKey.Note = clientReturnUrl;
                        await db.SaveChangesAsync(ct);
                    }
                    var existingResponse = BuildInitializeResponse(existingByKey, bankCode);
                    await transaction.CommitAsync(ct);
                    return existingResponse;
                }
                existingByKey.IdempotencyKey = null;
                if (existingByKey.Status == "DANG_THANH_TOAN") existingByKey.Status = "DA_HUY";
                existingByKey.UpdatedAt = DateTime.Now;
            }

            IQueryable<Payment> activePaymentQuery;
            if (matchSession is not null)
            {
                var marker = $"MATCH_REMAINING_{matchSession.Id}";
                activePaymentQuery = db.Payments.Where(p => p.Provider == "VNPAY"
                    && p.BookingId == booking.Id && p.ExternalTransactionId == marker
                    && p.Status == "DANG_THANH_TOAN" && p.ExpiresAt > DateTime.Now);
            }
            else if (allocation is not null)
            {
                var allocationId = allocation.Id;
                activePaymentQuery = db.Payments.Where(p => p.Provider == "VNPAY"
                    && p.BookingId == booking.Id && p.MatchPaymentAllocationId == allocationId
                    && p.Status == "DANG_THANH_TOAN" && p.ExpiresAt > DateTime.Now);
            }
            else
            {
                activePaymentQuery = db.Payments.Where(p => p.Provider == "VNPAY"
                    && p.BookingId == booking.Id && p.MatchPaymentAllocationId == null
                    && p.ExternalTransactionId == null
                    && p.Status == "DANG_THANH_TOAN" && p.ExpiresAt > DateTime.Now);
            }

            var payment = await activePaymentQuery.OrderByDescending(p => p.CreatedAt).FirstOrDefaultAsync(ct);
            var now = DateTime.Now;
            var windowMinutes = Math.Clamp(_settings.PaymentWindowMinutes, 1, 15);

            if (payment is not null)
            {
                payment.BankCode = bankCode;
                payment.UpdatedAt = now;
                if (!string.IsNullOrWhiteSpace(clientReturnUrl))
                {
                    payment.Note = clientReturnUrl;
                }
                if (payment.ExpiresAt <= now)
                {
                    payment.ExpiresAt = now.AddMinutes(windowMinutes);
                }
            }
            else
            {
                var amount = matchSession is not null
                    ? await db.MatchPaymentAllocations.Where(a => a.MatchSessionId == matchSession.Id && a.Status != "DA_THANH_TOAN").SumAsync(a => a.Amount, ct)
                    : allocation?.Amount ?? booking.TotalAmount;
                if (amount <= 0m || amount != decimal.Truncate(amount))
                    throw new ValidationException("Số tiền thanh toán phải là số nguyên VND lớn hơn 0.");

                payment = new Payment
                {
                    BookingId = booking.Id,
                    MatchPaymentAllocationId = allocation?.Id,
                    ExternalTransactionId = matchSession != null ? $"MATCH_REMAINING_{matchSession.Id}" : null,
                    Amount = amount,
                    Method = "CHUYEN_KHOAN",
                    Provider = "VNPAY",
                    Status = "DANG_THANH_TOAN",
                    CreatedBy = userId,
                    CreatedAt = now,
                    UpdatedAt = now,
                    ExpiresAt = now.AddMinutes(windowMinutes),
                    IdempotencyKey = idempotencyKey,
                    BankCode = bankCode,
                    Note = clientReturnUrl,
                    MerchantReference = CreateMerchantReference(booking.Id)
                };
                db.Payments.Add(payment);
            }

            if (allocation is not null)
            {
                allocation.Status = "DANG_THANH_TOAN";
            }
            else
            {
                booking.PaymentStatus = "DANG_THANH_TOAN";
            }

            await db.SaveChangesAsync(ct);
            if (allocation is not null)
                await SynchronizeMatchBookingPaymentStatus(booking.Id, ct);
            var initializeResponse = BuildInitializeResponse(payment, bankCode);
            await transaction.CommitAsync(ct);
            return initializeResponse;
        }
        catch (DbUpdateException ex)
        {
            try { await transaction.RollbackAsync(CancellationToken.None); } catch { }
            logger.LogError(ex, "Không thể lưu yêu cầu thanh toán VNPAY cho booking {BookingId}.", request.BookingId);
            throw new ConflictException("Giao dịch thanh toán vừa được tạo ở một yêu cầu khác. Hãy tải lại trạng thái đơn đặt sân.");
        }
    }

    public async Task<object> GetStatusAsync(int paymentId, CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId) throw new UnauthorizedException();
        var payment = await db.Payments.Include(p => p.Booking)
            .Include(p => p.MatchPaymentAllocation).ThenInclude(a => a!.MatchSession)
            .AsNoTracking().FirstOrDefaultAsync(p => p.Id == paymentId, ct);
        if (payment?.Booking is null) throw new NotFoundException("Không tìm thấy giao dịch.");
        if (!CanViewPayment(payment, userId)) throw new ForbiddenException();
        return new { success = true, data = ToStatusResponse(payment) };
    }

    public async Task<object> GetStatusByReferenceAsync(string reference, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(reference) || reference.Length > 100)
            throw new ValidationException("Mã giao dịch không hợp lệ.");

        var payment = await db.Payments.Include(p => p.Booking)
            .Include(p => p.MatchPaymentAllocation).ThenInclude(a => a!.MatchSession)
            .AsNoTracking()
            .FirstOrDefaultAsync(p => p.MerchantReference == reference && p.Provider == "VNPAY", ct);
        if (payment?.Booking is null) throw new NotFoundException("Không tìm thấy giao dịch.");
        return new { success = true, data = ToStatusResponse(payment) };
    }

    public async Task<(string Code, string Message)> ProcessIpnAsync(IQueryCollection query, CancellationToken ct)
    {
        if (!vnpay.TryValidateQuery(query, out var parameters))
            return ("97", "Invalid signature");

        if (!parameters.TryGetValue("vnp_TmnCode", out var tmnCode) || !string.Equals(tmnCode, _settings.TmnCode, StringComparison.Ordinal))
            return ("97", "Invalid merchant");
        if (!parameters.TryGetValue("vnp_CurrCode", out var currency) || currency != "VND")
            return ("04", "Invalid currency");
        if (!parameters.TryGetValue("vnp_TxnRef", out var reference) || string.IsNullOrWhiteSpace(reference))
            return ("01", "Order not found");
        if (!parameters.TryGetValue("vnp_Amount", out var amountText)
            || amountText.Length > 12
            || !long.TryParse(amountText, NumberStyles.None, CultureInfo.InvariantCulture, out var amountMinor))
            return ("04", "Invalid amount");
        var responseCode = Value(parameters, "vnp_ResponseCode");
        var transactionStatus = Value(parameters, "vnp_TransactionStatus");
        var transactionNo = Value(parameters, "vnp_TransactionNo");
        if (responseCode is null || responseCode.Length != 2 || !responseCode.All(char.IsDigit)
            || transactionStatus is null || transactionStatus.Length != 2 || !transactionStatus.All(char.IsDigit)
            || string.IsNullOrWhiteSpace(transactionNo) || transactionNo.Length > 15 || !transactionNo.All(char.IsDigit))
            return ("99", "Invalid transaction data");

        return await ApplyPaymentResultAsync(parameters, ct);
    }

    public async Task<string?> ProcessReturnAsync(IQueryCollection query, CancellationToken ct)
    {
        var valid = vnpay.TryValidateQuery(query, out var parameters)
            && parameters.TryGetValue("vnp_TmnCode", out var tmnCode)
            && string.Equals(tmnCode, _settings.TmnCode, StringComparison.Ordinal);

        var reference = Value(parameters, "vnp_TxnRef") ?? (query.TryGetValue("vnp_TxnRef", out var rawRef) ? rawRef.ToString() : null);
        string? dynamicDestination = null;
        if (!string.IsNullOrWhiteSpace(reference))
        {
            var p = await db.Payments.AsNoTracking().FirstOrDefaultAsync(x => x.MerchantReference == reference && x.Provider == "VNPAY", ct);
            if (!string.IsNullOrWhiteSpace(p?.Note) && IsAllowedRedirectUrl(p.Note))
            {
                dynamicDestination = p.Note;
            }
        }

        var destination = dynamicDestination ?? vnpay.EffectiveFrontendReturnUrl;
        if (!IsAllowedRedirectUrl(destination))
        {
            destination = "http://127.0.0.1:5500/frontend/pages/vnpay_return.html";
        }

        var queryParams = new Dictionary<string, string?> { ["valid"] = valid ? "1" : "0" };
        if (valid)
        {
            queryParams["txnRef"] = Value(parameters, "vnp_TxnRef");
            queryParams["gatewayCode"] = Value(parameters, "vnp_ResponseCode");

            try
            {
                await ApplyPaymentResultAsync(parameters, ct);
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Không thể cập nhật trạng thái thanh toán từ Return URL.");
            }
        }

        return QueryHelpers.AddQueryString(destination, queryParams);
    }

    private async Task<(string Code, string Message)> ApplyPaymentResultAsync(
        SortedDictionary<string, string> parameters, CancellationToken ct)
    {
        if (!parameters.TryGetValue("vnp_TxnRef", out var reference) || string.IsNullOrWhiteSpace(reference))
            return ("01", "Order not found");

        if (!parameters.TryGetValue("vnp_Amount", out var amountText)
            || !long.TryParse(amountText, NumberStyles.None, CultureInfo.InvariantCulture, out var amountMinor))
            return ("04", "Invalid amount");

        var responseCode = Value(parameters, "vnp_ResponseCode");
        var transactionStatus = Value(parameters, "vnp_TransactionStatus");
        var transactionNo = Value(parameters, "vnp_TransactionNo");

        await using var transaction = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        try
        {
            var payment = await db.Payments
                .Include(p => p.Booking).ThenInclude(b => b!.Court).ThenInclude(c => c!.Facility)
                .FirstOrDefaultAsync(p => p.Provider == "VNPAY" && p.MerchantReference == reference, ct);
            if (payment is null || payment.Booking is null)
                return ("01", "Order not found");

            var booking = payment.Booking;

            var expectedMinor = decimal.ToInt64(decimal.Round(payment.Amount * 100m, 0, MidpointRounding.AwayFromZero));
            if (amountMinor != expectedMinor)
                return ("04", "Invalid amount");

            if (payment.Status == "DA_XAC_NHAN")
                return ("02", "Order already confirmed");

            var bankCode = Value(parameters, "vnp_BankCode");
            var payDate = ParseVnpayDateSafe(Value(parameters, "vnp_PayDate"));
            var now = DateTime.Now;

            if (responseCode == "00" && (transactionStatus == "00" || string.IsNullOrEmpty(transactionStatus)))
            {
                payment.Status = "DA_XAC_NHAN";
                payment.ProviderTransactionId = transactionNo;
                payment.BankCode = string.IsNullOrWhiteSpace(bankCode) ? payment.BankCode : bankCode;
                payment.PaidAt = payDate ?? now;
                payment.UpdatedAt = now;

                if (payment.ExternalTransactionId != null && payment.ExternalTransactionId.StartsWith("MATCH_REMAINING_")
                    && int.TryParse(payment.ExternalTransactionId["MATCH_REMAINING_".Length..], out var remainingSessionId))
                {
                    var session = await db.MatchSessions.Include(s => s.Booking).FirstOrDefaultAsync(s => s.Id == remainingSessionId, ct);
                    if (session is not null)
                    {
                        var unpaid = await db.MatchPaymentAllocations
                            .Where(a => a.MatchSessionId == remainingSessionId && a.Status != "DA_THANH_TOAN")
                            .ToListAsync(ct);
                        foreach (var a in unpaid)
                        {
                            a.Status = "DA_THANH_TOAN";
                            a.PaidAt = payDate ?? now;
                        }

                        var previousBookingStatus = booking.Status;
                        session.Status = "CHO_XAC_NHAN";
                        booking.Status = "CHO_XAC_NHAN";
                        booking.PaymentStatus = "DA_THANH_TOAN";
                        booking.HoldExpiresAt = null;
                        booking.OwnerConfirmationExpiresAt = now.AddMinutes(20);

                        if (previousBookingStatus != "CHO_XAC_NHAN")
                        {
                            db.BookingStatusHistories.Add(new BookingStatusHistory
                            {
                                BookingId = booking.Id,
                                PreviousStatus = previousBookingStatus,
                                NewStatus = "CHO_XAC_NHAN",
                                Reason = "Chủ kèo đã thanh toán đầy đủ phần còn thiếu cho phiên ghép sân. Đang chờ chủ sân duyệt.",
                                ChangedAt = now
                            });
                        }

                        await SendMatchPaymentCompleteNotificationsAsync(session, booking, now, ct);
                    }
                }
                else if (payment.MatchPaymentAllocationId is int allocationId)
                {
                    var allocation = await db.MatchPaymentAllocations
                        .Include(a => a.MatchSession)
                        .FirstOrDefaultAsync(a => a.Id == allocationId, ct);
                    if (allocation is not null)
                    {
                        allocation.Status = "DA_THANH_TOAN";
                        allocation.PaidAt = payDate ?? now;
                    }

                    var session = allocation?.MatchSession;
                    var matchDeadlineExpired = (allocation != null && allocation.PaymentDeadline < (payDate ?? now))
                        || (session != null && session.Status is not ("DU_NGUOI" or "CHO_THANH_TOAN" or "CHO_XAC_NHAN" or "DA_XAC_NHAN"));
                    var courtStartExpired = booking.UseDate.ToDateTime(TimeOnly.FromTimeSpan(booking.StartTime)) <= (payDate ?? now);
                    var matchCancelled = session != null && session.Status == "DA_HUY";

                    if (matchDeadlineExpired || courtStartExpired || matchCancelled)
                    {
                        if (allocation is not null) allocation.Status = "HET_HAN";
                        // Không tạo yêu cầu hoàn tiền do hệ thống ghép sân không hỗ trợ hoàn tiền
                    }
                    else if (session is not null)
                    {
                        var allocations = await db.MatchPaymentAllocations
                            .Where(a => a.MatchSessionId == allocation!.MatchSessionId).ToListAsync(ct);
                        var allMembersPaid = allocations.Count > 0 && allocations.All(a => a.Status == "DA_THANH_TOAN");
                        if (allMembersPaid)
                        {
                            var previousBookingStatus = booking.Status;
                            session.Status = "CHO_XAC_NHAN";
                            booking.Status = "CHO_XAC_NHAN";
                            booking.PaymentStatus = "DA_THANH_TOAN";
                            booking.HoldExpiresAt = null;
                            booking.OwnerConfirmationExpiresAt = now.AddMinutes(20);
                            if (previousBookingStatus != "CHO_XAC_NHAN")
                            {
                                db.BookingStatusHistories.Add(new BookingStatusHistory
                                {
                                    BookingId = booking.Id,
                                    PreviousStatus = previousBookingStatus,
                                    NewStatus = "CHO_XAC_NHAN",
                                    Reason = "Tất cả thành viên trong phiên ghép đã thanh toán phần chi phí được phân bổ. Đang chờ chủ sân duyệt.",
                                    ChangedAt = now
                                });
                            }

                            await SendMatchPaymentCompleteNotificationsAsync(session, booking, now, ct);
                        }
                        else
                        {
                            booking.PaymentStatus = "DANG_THANH_TOAN";
                        }
                    }
                }
                else
                {
                    var paymentMoment = payDate ?? now;
                    var holdExpired = booking.Status == "CHO_XAC_NHAN"
                        && booking.HoldExpiresAt.HasValue
                        && booking.HoldExpiresAt.Value <= paymentMoment;
                    var paymentWindowExpired = payment.ExpiresAt.HasValue && payment.ExpiresAt.Value < paymentMoment;
                    var bookingCannotBeFulfilled = holdExpired || paymentWindowExpired
                        || booking.Status is "DA_HUY" or "TU_CHOI" or "HET_HAN" or "DA_HOAN_THANH";

                    if (holdExpired || bookingCannotBeFulfilled)
                    {
                        logger.LogWarning("Thanh toán thành công cho đơn {BookingId} nhưng đơn không thể thực hiện (Status={Status}, HoldExpired={HoldExpired}).",
                            booking.Id, booking.Status, holdExpired);
                    }
                    else
                    {
                        booking.PaymentStatus = "DA_THANH_TOAN";
                        booking.HoldExpiresAt = null;
                        booking.OwnerConfirmationExpiresAt = now.AddMinutes(20);
                    }
                }
            }
            else
            {
                payment.Status = "THAT_BAI";
                payment.ProviderTransactionId = transactionNo;
                payment.BankCode = string.IsNullOrWhiteSpace(bankCode) ? payment.BankCode : bankCode;
                payment.UpdatedAt = now;

                if (payment.MatchPaymentAllocationId is int allocationId)
                {
                    var allocation = await db.MatchPaymentAllocations.FirstOrDefaultAsync(a => a.Id == allocationId, ct);
                    if (allocation is not null && allocation.Status != "DA_THANH_TOAN")
                        allocation.Status = "THAT_BAI";
                    var groupStatuses = await db.MatchPaymentAllocations.Where(a => a.BookingId == payment.BookingId)
                        .Select(a => a.Status).ToListAsync(ct);
                    booking.PaymentStatus = groupStatuses.Any(x => x == "DA_THANH_TOAN" || x == "DANG_THANH_TOAN")
                        ? "DANG_THANH_TOAN"
                        : "THANH_TOAN_THAT_BAI";
                }
                else
                {
                    var otherPending = await db.Payments.AnyAsync(p => p.BookingId == payment.BookingId
                        && p.Id != payment.Id && p.MatchPaymentAllocationId == null
                        && p.Status == "DANG_THANH_TOAN" && p.ExpiresAt > now, ct);
                    var anotherPaid = await db.Payments.AnyAsync(p => p.BookingId == payment.BookingId
                        && p.Id != payment.Id && p.MatchPaymentAllocationId == null
                        && p.Status == "DA_XAC_NHAN", ct);
                    booking.PaymentStatus = anotherPaid ? "DA_THANH_TOAN" : otherPending ? "DANG_THANH_TOAN" : "THANH_TOAN_THAT_BAI";
                }
            }

            await db.SaveChangesAsync(ct);
            if (payment.MatchPaymentAllocationId.HasValue)
                await SynchronizeMatchBookingPaymentStatus(payment.BookingId, ct);
            await transaction.CommitAsync(ct);
            return ("00", "Confirm Success");
        }
        catch (Exception ex)
        {
            try { await transaction.RollbackAsync(CancellationToken.None); } catch { }
            logger.LogError(ex, "Lỗi xử lý VNPAY thanh toán cho mã tham chiếu {Reference}.", reference);
            return ("99", "Unknown error");
        }
    }

    public async Task SynchronizeMatchBookingPaymentStatus(int bookingId, CancellationToken ct)
    {
        await db.Database.ExecuteSqlInterpolatedAsync($@"
UPDATE l
SET 
    TrangThai = CASE
        WHEN NOT EXISTS (SELECT 1 FROM dbo.PHAN_BO_THANH_TOAN_GHEP_SAN a 
                         WHERE a.MaDat = l.MaDat AND a.TrangThai <> 'DA_HUY' AND a.TrangThai <> 'DA_THANH_TOAN')
             AND EXISTS (SELECT 1 FROM dbo.PHAN_BO_THANH_TOAN_GHEP_SAN a 
                         WHERE a.MaDat = l.MaDat AND a.TrangThai = 'DA_THANH_TOAN')
             AND l.TrangThai <> 'DA_XAC_NHAN'
            THEN 'CHO_XAC_NHAN'
        ELSE l.TrangThai
    END,
    TrangThaiThanhToan = CASE
        WHEN NOT EXISTS (SELECT 1 FROM dbo.PHAN_BO_THANH_TOAN_GHEP_SAN a
            WHERE a.MaDat = l.MaDat AND a.TrangThai <> 'DA_HUY' AND a.TrangThai <> 'DA_THANH_TOAN')
          AND EXISTS (SELECT 1 FROM dbo.PHAN_BO_THANH_TOAN_GHEP_SAN a
            WHERE a.MaDat = l.MaDat AND a.TrangThai = 'DA_THANH_TOAN') THEN 'DA_THANH_TOAN'
        WHEN EXISTS (SELECT 1 FROM dbo.PHAN_BO_THANH_TOAN_GHEP_SAN a
            WHERE a.MaDat = l.MaDat AND a.TrangThai IN ('DA_THANH_TOAN','DANG_THANH_TOAN')) THEN 'DANG_THANH_TOAN'
        WHEN EXISTS (SELECT 1 FROM dbo.PHAN_BO_THANH_TOAN_GHEP_SAN a
            WHERE a.MaDat = l.MaDat AND a.TrangThai IN ('THAT_BAI','HET_HAN','DA_HUY')) THEN 'THANH_TOAN_THAT_BAI'
        ELSE 'CHUA_THANH_TOAN'
    END,
    HetHanGiuCho = CASE
        WHEN NOT EXISTS (SELECT 1 FROM dbo.PHAN_BO_THANH_TOAN_GHEP_SAN a
                         WHERE a.MaDat = l.MaDat AND a.TrangThai <> 'DA_HUY' AND a.TrangThai <> 'DA_THANH_TOAN')
             AND EXISTS (SELECT 1 FROM dbo.PHAN_BO_THANH_TOAN_GHEP_SAN a
                         WHERE a.MaDat = l.MaDat AND a.TrangThai = 'DA_THANH_TOAN')
            THEN NULL
        ELSE l.HetHanGiuCho
    END,
    HetHanXacNhanChuSan = CASE
        WHEN NOT EXISTS (SELECT 1 FROM dbo.PHAN_BO_THANH_TOAN_GHEP_SAN a
                         WHERE a.MaDat = l.MaDat AND a.TrangThai <> 'DA_HUY' AND a.TrangThai <> 'DA_THANH_TOAN')
             AND EXISTS (SELECT 1 FROM dbo.PHAN_BO_THANH_TOAN_GHEP_SAN a 
                         WHERE a.MaDat = l.MaDat AND a.TrangThai = 'DA_THANH_TOAN')
             AND l.TrangThai <> 'DA_XAC_NHAN'
             AND l.HetHanXacNhanChuSan IS NULL
            THEN DATEADD(minute, 20, SYSDATETIME())
        ELSE l.HetHanXacNhanChuSan
    END
FROM dbo.LICH_DAT l
WHERE l.MaDat = {bookingId}
  AND EXISTS (SELECT 1 FROM dbo.PHAN_BO_THANH_TOAN_GHEP_SAN a WHERE a.MaDat = l.MaDat);", ct);

        await db.Database.ExecuteSqlInterpolatedAsync($@"
UPDATE p
SET 
    TrangThai = CASE
        WHEN NOT EXISTS (SELECT 1 FROM dbo.PHAN_BO_THANH_TOAN_GHEP_SAN a 
                         WHERE a.MaPhien = p.MaPhien AND a.TrangThai <> 'DA_HUY' AND a.TrangThai <> 'DA_THANH_TOAN')
             AND EXISTS (SELECT 1 FROM dbo.PHAN_BO_THANH_TOAN_GHEP_SAN a 
                         WHERE a.MaPhien = p.MaPhien AND a.TrangThai = 'DA_THANH_TOAN')
             AND p.TrangThai <> 'DA_XAC_NHAN'
            THEN 'CHO_XAC_NHAN'
        ELSE p.TrangThai
    END
FROM dbo.PHIEN_GHEP_SAN p
WHERE p.MaDat = {bookingId};", ct);
    }

    private bool CanViewPayment(Payment payment, int userId)
        => payment.MatchPaymentAllocationId.HasValue
            ? payment.CreatedBy == userId
            : payment.Booking?.UserId == userId;

    private object BuildInitializeResponse(Payment payment, string? bankCode)
    {
        var booking = payment.Booking ?? db.Bookings.AsNoTracking().FirstOrDefault(b => b.Id == payment.BookingId);
        if (booking is null) throw new InvalidOperationException("Không tìm thấy đơn đặt sân tương ứng.");

        var vietnamNow = GetVietnamNow();
        var expiry = payment.ExpiresAt ?? vietnamNow.AddMinutes(Math.Clamp(_settings.PaymentWindowMinutes, 1, 15));
        var expiryVietnam = ConvertToVietnamTime(expiry);
        if (payment.Amount <= 0m || payment.Amount * 100m != decimal.Truncate(payment.Amount * 100m))
            throw new InvalidOperationException("Số tiền thanh toán không hợp lệ với chuẩn VNPAY.");

        var orderInfo = $"Thanh toan dat san {booking.Code ?? $"BB{booking.Id}"}";
        if (orderInfo.Length > 240) orderInfo = orderInfo[..240];

        var parameters = new Dictionary<string, string>(StringComparer.Ordinal)
        {
            ["vnp_Version"] = "2.1.0",
            ["vnp_Command"] = "pay",
            ["vnp_TmnCode"] = _settings.TmnCode,
            ["vnp_Amount"] = decimal.ToInt64(decimal.Round(payment.Amount * 100m, 0, MidpointRounding.AwayFromZero)).ToString(CultureInfo.InvariantCulture),
            ["vnp_CurrCode"] = "VND",
            ["vnp_TxnRef"] = payment.MerchantReference ?? throw new InvalidOperationException("Thiếu MerchantReference."),
            ["vnp_OrderInfo"] = orderInfo,
            ["vnp_OrderType"] = string.IsNullOrWhiteSpace(_settings.DefaultOrderType) ? "other" : _settings.DefaultOrderType,
            ["vnp_Locale"] = string.IsNullOrWhiteSpace(_settings.DefaultLocale) ? "vn" : _settings.DefaultLocale,
            ["vnp_ReturnUrl"] = vnpay.EffectiveReturnUrl,
            ["vnp_IpAddr"] = GetClientIpAddress(),
            ["vnp_CreateDate"] = vietnamNow.ToString("yyyyMMddHHmmss", CultureInfo.InvariantCulture),
            ["vnp_ExpireDate"] = expiryVietnam.ToString("yyyyMMddHHmmss", CultureInfo.InvariantCulture)
        };
        if (!string.IsNullOrWhiteSpace(bankCode)) parameters["vnp_BankCode"] = bankCode;
        else if (!string.IsNullOrWhiteSpace(payment.BankCode)) parameters["vnp_BankCode"] = payment.BankCode;

        return new
        {
            success = true,
            data = new
            {
                paymentId = payment.Id,
                bookingId = payment.BookingId,
                merchantReference = payment.MerchantReference,
                amount = payment.Amount,
                status = payment.Status,
                expiresAt = payment.ExpiresAt,
                paymentUrl = vnpay.CreatePaymentUrl(parameters)
            }
        };
    }

    private static object ToStatusResponse(Payment payment)
    {
        var isMatchAllocation = payment.MatchPaymentAllocationId.HasValue;
        var isMatchRemaining = payment.ExternalTransactionId != null && payment.ExternalTransactionId.StartsWith("MATCH_REMAINING_");
        var isMatch = isMatchAllocation || isMatchRemaining || payment.Booking?.MatchSession != null;
        var paymentStatus = isMatchAllocation
            ? payment.MatchPaymentAllocation?.Status switch
            {
                "DA_THANH_TOAN" => "DA_THANH_TOAN",
                "THAT_BAI" or "DA_HUY" or "HET_HAN" => "THANH_TOAN_THAT_BAI",
                _ => "DANG_THANH_TOAN"
            }
            : payment.Status switch
            {
                "DA_XAC_NHAN" => "DA_THANH_TOAN",
                "THAT_BAI" or "DA_HUY" => "THANH_TOAN_THAT_BAI",
                _ => "DANG_THANH_TOAN"
            };
        return new
        {
            paymentId = payment.Id,
            bookingId = payment.BookingId,
            allocationId = payment.MatchPaymentAllocationId,
            isMatchAllocation = isMatch,
            allocationStatus = payment.MatchPaymentAllocation?.Status,
            matchSessionStatus = payment.MatchPaymentAllocation?.MatchSession?.Status ?? payment.Booking?.MatchSession?.Status,
            paymentDeadline = payment.MatchPaymentAllocation?.PaymentDeadline,
            merchantReference = payment.MerchantReference,
            amount = payment.Amount,
            paymentStatus,
            transactionId = payment.ProviderTransactionId,
            bankCode = payment.BankCode,
            paidAt = payment.PaidAt,
            expiresAt = payment.ExpiresAt,
            refundStatus = (string?)null,
            refundAmount = 0m,
            bookingStatus = payment.Booking?.Status,
            bookingPaymentStatus = payment.Booking?.PaymentStatus
        };
    }

    private static string? Value(IReadOnlyDictionary<string, string> values, string key)
        => values.TryGetValue(key, out var value) ? value : null;

    private static string CreateMerchantReference(int bookingId)
        => $"BB{bookingId}{Guid.NewGuid():N}";

    private string GetClientIpAddress()
    {
        var context = httpContextAccessor.HttpContext;
        var address = context?.Connection.RemoteIpAddress;
        if (address is null || IPAddress.IsLoopback(address)) return "127.0.0.1";
        if (address.IsIPv4MappedToIPv6) address = address.MapToIPv4();
        var value = address.ToString();
        return string.IsNullOrWhiteSpace(value) ? "127.0.0.1" : value;
    }

    private static DateTime? ParseVnpayDateSafe(string? value)
        => DateTime.TryParseExact(value, "yyyyMMddHHmmss", CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed)
            ? parsed
            : null;

    private static DateTime GetVietnamNow()
    {
        var zone = GetVietnamTimeZone();
        return TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, zone);
    }

    private static DateTime ConvertToVietnamTime(DateTime value)
    {
        return DateTime.SpecifyKind(value, DateTimeKind.Unspecified);
    }

    private static TimeZoneInfo GetVietnamTimeZone()
    {
        try { return TimeZoneInfo.FindSystemTimeZoneById("SE Asia Standard Time"); }
        catch (TimeZoneNotFoundException) { return TimeZoneInfo.FindSystemTimeZoneById("Asia/Ho_Chi_Minh"); }
    }

    private async Task SendMatchPaymentCompleteNotificationsAsync(MatchSession session, Booking booking, DateTime now, CancellationToken ct)
    {
        try
        {
            var court = booking.Court ?? await db.Courts.Include(c => c.Facility).FirstOrDefaultAsync(c => c.Id == booking.CourtId, ct);
            var venueName = court?.Facility?.Name ?? "Sân cầu lông";
            var courtName = court?.Name;
            var fullVenue = string.Join(" – ", new[] { venueName, courtName }.Where(x => !string.IsNullOrWhiteSpace(x)));
            var dateStr = booking.UseDate.ToString("dd/MM/yyyy");
            var timeStr = $"{booking.StartTime:hh\\:mm} - {booking.EndTime:hh\\:mm}";

            // Host notification
            db.Notifications.Add(new Notification
            {
                UserId = session.HostUserId,
                Title = "Phiên ghép sân đã thanh toán đủ!",
                Content = $"Tất cả chi phí cho phiên ghép sân tại {fullVenue} ({dateStr} {timeStr}) đã được thanh toán đủ. Đơn đang chờ chủ sân duyệt (thời hạn 15 phút).",
                Type = "GHEP_SAN",
                ActionUrl = "ghep_san.html?tab=my-sessions",
                IsRead = false,
                CreatedAt = now
            });

            // Participants notification
            var participants = await db.MatchParticipants
                .Where(p => p.MatchSessionId == session.Id && p.Status == "DA_DUYET" && p.UserId != session.HostUserId)
                .Select(p => p.UserId)
                .Distinct()
                .ToListAsync(ct);

            foreach (var memberId in participants)
            {
                db.Notifications.Add(new Notification
                {
                    UserId = memberId,
                    Title = "Phiên ghép sân đã thanh toán đủ!",
                    Content = $"Phiên ghép sân tại {fullVenue} ({dateStr} {timeStr}) đã hoàn tất thanh toán đủ chi phí và đang chờ chủ sân duyệt.",
                    Type = "GHEP_SAN",
                    ActionUrl = "ghep_san.html?tab=my-requests",
                    IsRead = false,
                    CreatedAt = now
                });
            }

            // Owner notification
            if (court?.Facility?.OwnerId is int ownerId && ownerId > 0)
            {
                db.Notifications.Add(new Notification
                {
                    UserId = ownerId,
                    Title = "Đơn đặt sân ghép mới cần duyệt",
                    Content = $"Đơn đặt sân ghép {booking.Code ?? $"#{booking.Id}"} tại {fullVenue} ({dateStr} {timeStr}) đã thanh toán đủ và đang chờ bạn xác nhận (thời hạn 15 phút).",
                    Type = "DAT_SAN",
                    ActionUrl = "trang_chu_san.html",
                    IsRead = false,
                    CreatedAt = now
                });
            }
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Không thể gửi thông báo thanh toán hoàn tất phiên ghép {SessionId}", session.Id);
        }
    }
}
