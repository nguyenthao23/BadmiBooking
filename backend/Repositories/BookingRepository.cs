using BadmiBooking.Api.Data;
using BadmiBooking.Api.Domain.Entities;
using BadmiBooking.Api.Exceptions;
using BadmiBooking.Api.Repositories.Interfaces;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace BadmiBooking.Api.Repositories;

public sealed class BookingRepository(AppDbContext context) : IBookingRepository
{
    public async Task<IReadOnlyDictionary<string, object?>> CreateBookingAsync(
        int userId,
        int courtId,
        DateOnly useDate,
        TimeOnly startTime,
        TimeOnly endTime,
        string? idempotencyKey,
        CancellationToken ct)
    {
        if (courtId <= 0 || startTime >= endTime)
            throw new ValidationException("Sân hoặc khoảng giờ không hợp lệ.");
        if (startTime.Minute % 30 != 0 || endTime.Minute % 30 != 0 || startTime.Second != 0 || endTime.Second != 0 || startTime.Ticks % TimeSpan.TicksPerMinute != 0 || endTime.Ticks % TimeSpan.TicksPerMinute != 0)
            throw new ConflictException("Giờ bắt đầu và kết thúc phải nằm đúng mốc :00 hoặc :30.", 51002);

        var durationMinutes = (int)(endTime - startTime).TotalMinutes;
        if (durationMinutes <= 0 || durationMinutes % 30 != 0)
            throw new ConflictException("Thời lượng đặt sân phải theo bội số 30 phút.", 51003);
        var startAt = useDate.ToDateTime(startTime);
        if (startAt < DateTime.Now.AddMinutes(30))
            throw new ConflictException("Phải đặt lịch trước ít nhất 30 phút trước giờ bắt đầu thi đấu.", 51004);

        var trimmedKey = string.IsNullOrWhiteSpace(idempotencyKey) ? null : idempotencyKey.Trim();
        if (trimmedKey is { Length: > 100 })
            throw new ValidationException("Idempotency key không được vượt quá 100 ký tự.");

        await context.Database.OpenConnectionAsync(ct);
        var connection = context.Database.GetDbConnection();
        await using var cmd = connection.CreateCommand();
        cmd.CommandText = "dbo.usp_TaoLichDat";
        cmd.CommandType = System.Data.CommandType.StoredProcedure;
        cmd.CommandTimeout = 60;

        cmd.Parameters.Add(new SqlParameter("@MaTK", System.Data.SqlDbType.Int) { Value = userId });
        cmd.Parameters.Add(new SqlParameter("@MaSan", System.Data.SqlDbType.Int) { Value = courtId });
        cmd.Parameters.Add(new SqlParameter("@NgaySuDung", System.Data.SqlDbType.Date) { Value = useDate.ToDateTime(TimeOnly.MinValue) });
        cmd.Parameters.Add(new SqlParameter("@GioBatDau", System.Data.SqlDbType.Time) { Value = startTime.ToTimeSpan() });
        cmd.Parameters.Add(new SqlParameter("@GioKetThuc", System.Data.SqlDbType.Time) { Value = endTime.ToTimeSpan() });
        cmd.Parameters.Add(new SqlParameter("@IdempotencyKey", System.Data.SqlDbType.NVarChar, 100)
        {
            Value = (object?)trimmedKey ?? DBNull.Value
        });

        var outMaDat = new SqlParameter("@MaDatMoi", System.Data.SqlDbType.BigInt)
        {
            Direction = System.Data.ParameterDirection.Output
        };
        cmd.Parameters.Add(outMaDat);

        try
        {
            await using var reader = await cmd.ExecuteReaderAsync(ct);
            if (await reader.ReadAsync(ct))
            {
                var maDat = Convert.ToInt64(reader["MaDat"]);
                var maDatCode = reader["MaDatCode"] != DBNull.Value ? reader["MaDatCode"].ToString()! : $"BB-{useDate:yyyyMMdd}-{maDat}";
                var tongTien = Convert.ToDecimal(reader["TongTien"]);
                var tienPhaiTra = reader["TienPhaiTra"] != DBNull.Value ? Convert.ToDecimal(reader["TienPhaiTra"]) : tongTien;
                var trangThai = reader["TrangThai"]?.ToString() ?? "CHO_XAC_NHAN";
                var trangThaiThanhToan = reader["TrangThaiThanhToan"]?.ToString() ?? "CHUA_THANH_TOAN";
                string hetHanGiuCho;
                try
                {
                    hetHanGiuCho = reader["HetHanGiuCho"] != DBNull.Value
                        ? Convert.ToDateTime(reader["HetHanGiuCho"]).ToString("O")
                        : DateTime.Now.AddMinutes(5).ToString("O");
                }
                catch (IndexOutOfRangeException)
                {
                    hetHanGiuCho = DateTime.Now.AddMinutes(5).ToString("O");
                }

                return new Dictionary<string, object?>
                {
                    ["MaDat"] = maDat,
                    ["MaDatCode"] = maDatCode,
                    ["TongTien"] = tongTien,
                    ["TienPhaiTra"] = tienPhaiTra,
                    ["TrangThai"] = trangThai,
                    ["TrangThaiThanhToan"] = trangThaiThanhToan,
                    ["HetHanGiuCho"] = hetHanGiuCho,
                    ["bookingId"] = maDat,
                    ["bookingCode"] = maDatCode,
                    ["totalAmount"] = tongTien,
                    ["finalAmount"] = tienPhaiTra,
                    ["status"] = trangThai,
                    ["paymentStatus"] = trangThaiThanhToan,
                    ["holdExpiresAt"] = hetHanGiuCho
                };
            }

            throw new InvalidOperationException("Thủ tục dbo.usp_TaoLichDat không trả về kết quả.");
        }
        catch (SqlException ex) when (ex.Number is >= 51000 and <= 51999)
        {
            if (ex.Number is 51000)
                throw new ForbiddenException(ex.Message);

            if (ex.Number is 51002 or 51003 or 51004)
                throw new ValidationException(ex.Message);

            throw new ConflictException(ex.Message, ex.Number);
        }
    }

    public async Task<IReadOnlyList<IReadOnlyDictionary<string, object?>>> GetMyBookingsAsync(int userId, CancellationToken ct)
    {
        if (context.Database.IsSqlServer())
        {
            await context.Database.OpenConnectionAsync(ct);
            var connection = context.Database.GetDbConnection();
            await using var cmd = connection.CreateCommand();
            cmd.CommandText = "dbo.usp_XemLichDatCuaToi";
            cmd.CommandType = System.Data.CommandType.StoredProcedure;
            cmd.CommandTimeout = 60;
            cmd.Parameters.Add(new SqlParameter("@MaTK", System.Data.SqlDbType.Int) { Value = userId });

            var list = new List<IReadOnlyDictionary<string, object?>>();
            await using var reader = await cmd.ExecuteReaderAsync(ct);
            var colSet = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            for (var i = 0; i < reader.FieldCount; i++) colSet.Add(reader.GetName(i));

            while (await reader.ReadAsync(ct))
            {
                var maDat = Convert.ToInt64(reader["MaDat"]);
                var useDateObj = reader["NgaySuDung"];
                var useDateStr = useDateObj is DateTime dt ? dt.ToString("yyyy-MM-dd") : useDateObj.ToString()!;
                var code = reader["MaDatCode"] != DBNull.Value ? reader["MaDatCode"].ToString()! : $"BB-{useDateStr.Replace("-", "")}-{maDat}";
                var startTime = reader["GioBatDau"] is TimeSpan st ? st.ToString(@"hh\:mm") : reader["GioBatDau"].ToString()!;
                var endTime = reader["GioKetThuc"] is TimeSpan et ? et.ToString(@"hh\:mm") : reader["GioKetThuc"].ToString()!;
                var totalAmount = Convert.ToDecimal(reader["TongTien"]);
                var tienPhaiTra = reader["TienPhaiTra"] != DBNull.Value ? Convert.ToDecimal(reader["TienPhaiTra"]) : totalAmount;
                var status = reader["TrangThai"]?.ToString() ?? "";
                var paymentStatus = reader["TrangThaiThanhToan"]?.ToString() ?? "";
                var holdExpiresAt = reader["HetHanGiuCho"] != DBNull.Value ? Convert.ToDateTime(reader["HetHanGiuCho"]).ToString("O") : null;
                var priceBreakdown = reader["ChiTietGiaJSON"] != DBNull.Value ? reader["ChiTietGiaJSON"].ToString() : null;
                var bookingType = reader["LoaiDat"]?.ToString() ?? "KHACH_LE";
                var courtId = Convert.ToInt32(reader["MaSan"]);
                var courtName = reader["TenSan"]?.ToString();
                var facilityId = Convert.ToInt32(reader["MaCoSo"]);
                var facilityName = reader["TenCoSo"]?.ToString();
                var facilityAddress = reader["DiaChiChiTiet"]?.ToString();
                var facilityPhone = reader["SoDienThoaiCoSo"] != DBNull.Value ? reader["SoDienThoaiCoSo"]?.ToString() : null;
                var cancelReason = colSet.Contains("LyDoHuy") && reader["LyDoHuy"] != DBNull.Value ? reader["LyDoHuy"]?.ToString() : null;
                var note = colSet.Contains("GhiChu") && reader["GhiChu"] != DBNull.Value ? reader["GhiChu"]?.ToString() : null;
                var bookingTime = colSet.Contains("ThoiGianDat") && reader["ThoiGianDat"] != DBNull.Value ? Convert.ToDateTime(reader["ThoiGianDat"]).ToString("O") : null;

                list.Add(new Dictionary<string, object?>
                {
                    ["id"] = maDat,
                    ["bookingId"] = maDat,
                    ["code"] = code,
                    ["bookingCode"] = code,
                    ["useDate"] = useDateStr,
                    ["startTime"] = startTime,
                    ["endTime"] = endTime,
                    ["totalAmount"] = totalAmount,
                    ["finalAmount"] = tienPhaiTra,
                    ["status"] = status,
                    ["paymentStatus"] = paymentStatus,
                    ["holdExpiresAt"] = holdExpiresAt,
                    ["bookingType"] = bookingType,
                    ["courtId"] = courtId,
                    ["courtName"] = courtName,
                    ["facilityId"] = facilityId,
                    ["facilityName"] = facilityName,
                    ["facilityAddress"] = facilityAddress,
                    ["facilityPhone"] = facilityPhone,
                    ["priceBreakdownJson"] = priceBreakdown,
                    ["cancelReason"] = cancelReason,
                    ["cancellationReason"] = cancelReason,
                    ["note"] = note,
                    ["bookingTime"] = bookingTime,

                    // Vietnamese legacy
                    ["MaDat"] = maDat,
                    ["MaDatCode"] = code,
                    ["NgaySuDung"] = useDateStr,
                    ["GioBatDau"] = startTime,
                    ["GioKetThuc"] = endTime,
                    ["TongTien"] = totalAmount,
                    ["TienPhaiTra"] = tienPhaiTra,
                    ["TrangThai"] = status,
                    ["TrangThaiThanhToan"] = paymentStatus,
                    ["HetHanGiuCho"] = holdExpiresAt,
                    ["ChiTietGia"] = priceBreakdown,
                    ["LoaiDat"] = bookingType,
                    ["MaSan"] = courtId,
                    ["TenSan"] = courtName,
                    ["MaCoSo"] = facilityId,
                    ["TenCoSo"] = facilityName,
                    ["DiaChiChiTiet"] = facilityAddress,
                    ["SoDienThoaiCoSo"] = facilityPhone,
                    ["LyDoHuy"] = cancelReason,
                    ["GhiChu"] = note,
                    ["ThoiGianDat"] = bookingTime
                });
            }
            return list;
        }

        var rawBookings = await context.Bookings
            .AsNoTracking()
            .Include(b => b.Court)
                .ThenInclude(c => c!.Facility)
            .Where(b => b.UserId == userId)
            .OrderByDescending(b => b.UseDate)
            .ThenByDescending(b => b.StartTime)
            .Select(b => new
            {
                b.Id,
                b.Code,
                b.UseDate,
                b.StartTime,
                b.EndTime,
                b.TotalAmount,
                b.Status,
                b.PaymentStatus,
                b.HoldExpiresAt,
                b.OwnerConfirmationExpiresAt,
                b.BookingType,
                b.PriceBreakdownJson,
                b.CancellationReason,
                b.Note,
                b.BookingTime,
                b.CourtId,
                CourtName = b.Court != null ? b.Court.Name : null,
                FacilityId = b.Court != null ? b.Court.FacilityId : 0,
                FacilityName = b.Court != null && b.Court.Facility != null ? b.Court.Facility.Name : null,
                FacilityAddress = b.Court != null && b.Court.Facility != null ? b.Court.Facility.Address : null,
                FacilityPhone = b.Court != null && b.Court.Facility != null ? b.Court.Facility.PhoneNumber : null
            })
            .ToListAsync(ct);

        return rawBookings
            .Select(b => (IReadOnlyDictionary<string, object?>)new Dictionary<string, object?>
            {
                ["id"] = b.Id,
                ["bookingId"] = b.Id,
                ["code"] = b.Code ?? $"BB-{b.UseDate:yyyyMMdd}-{b.Id}",
                ["bookingCode"] = b.Code ?? $"BB-{b.UseDate:yyyyMMdd}-{b.Id}",
                ["useDate"] = b.UseDate.ToString("yyyy-MM-dd"),
                ["startTime"] = b.StartTime.ToString(@"hh\:mm"),
                ["endTime"] = b.EndTime.ToString(@"hh\:mm"),
                ["totalAmount"] = b.TotalAmount,
                ["finalAmount"] = b.TotalAmount,
                ["status"] = b.Status,
                ["paymentStatus"] = b.PaymentStatus,
                ["holdExpiresAt"] = b.HoldExpiresAt?.ToString("O"),
                ["ownerConfirmationExpiresAt"] = b.OwnerConfirmationExpiresAt?.ToString("O"),
                ["bookingType"] = b.BookingType,
                ["courtId"] = b.CourtId,
                ["courtName"] = b.CourtName,
                ["facilityId"] = b.FacilityId,
                ["facilityName"] = b.FacilityName,
                ["facilityAddress"] = b.FacilityAddress,
                ["facilityPhone"] = b.FacilityPhone,
                ["priceBreakdownJson"] = b.PriceBreakdownJson,
                ["cancelReason"] = b.CancellationReason,
                ["cancellationReason"] = b.CancellationReason,
                ["note"] = b.Note,
                ["bookingTime"] = b.BookingTime.ToString("O"),

                // Vietnamese legacy
                ["MaDat"] = b.Id,
                ["MaDatCode"] = b.Code ?? $"BB-{b.UseDate:yyyyMMdd}-{b.Id}",
                ["NgaySuDung"] = b.UseDate.ToString("yyyy-MM-dd"),
                ["GioBatDau"] = b.StartTime.ToString(@"hh\:mm"),
                ["GioKetThuc"] = b.EndTime.ToString(@"hh\:mm"),
                ["TongTien"] = b.TotalAmount,
                ["TienPhaiTra"] = b.TotalAmount,
                ["TrangThai"] = b.Status,
                ["TrangThaiThanhToan"] = b.PaymentStatus,
                ["HetHanGiuCho"] = b.HoldExpiresAt?.ToString("O"),
                ["HetHanXacNhanChuSan"] = b.OwnerConfirmationExpiresAt?.ToString("O"),
                ["ChiTietGia"] = b.PriceBreakdownJson,
                ["LoaiDat"] = b.BookingType,
                ["MaSan"] = b.CourtId,
                ["TenSan"] = b.CourtName,
                ["MaCoSo"] = b.FacilityId,
                ["TenCoSo"] = b.FacilityName,
                ["DiaChiChiTiet"] = b.FacilityAddress,
                ["SoDienThoaiCoSo"] = b.FacilityPhone,
                ["LyDoHuy"] = b.CancellationReason,
                ["GhiChu"] = b.Note,
                ["ThoiGianDat"] = b.BookingTime.ToString("O")
            })
            .ToList();
    }

    public async Task<IReadOnlyDictionary<string, object?>?> GetBookingByIdAsync(int bookingId, int userId, string userRole, CancellationToken ct)
    {
        var b = await context.Bookings
            .AsNoTracking()
            .Include(b => b.Court)
                .ThenInclude(c => c!.Facility)
            .Include(b => b.User)
            .Include(b => b.Payments)
            .FirstOrDefaultAsync(b => b.Id == bookingId, ct);

        if (b is null) return null;

        // Check ownership if customer
        if (b.UserId != userId)
            throw new ForbiddenException("Bạn không có quyền truy cập đơn đặt này.");

        var courtName = b.Court?.Name ?? "Sân";
        var facilityName = b.Court?.Facility?.Name ?? "CLB Cầu Lông";
        var facilityAddress = b.Court?.Facility?.Address ?? "";
        var facilityPhone = b.Court?.Facility?.PhoneNumber ?? "";
        var customerName = b.User?.FullName ?? b.OfflineCustomerName ?? "Khách hàng";
        var customerPhone = b.User?.PhoneNumber ?? b.OfflineCustomerPhone ?? "";

        var code = b.Code ?? $"BB-{b.UseDate:yyyyMMdd}-{b.Id}";
        var startTimeStr = b.StartTime.ToString(@"hh\:mm");
        var endTimeStr = b.EndTime.ToString(@"hh\:mm");

        var paymentList = b.Payments
            .OrderByDescending(p => p.CreatedAt)
            .Select(p => (IReadOnlyDictionary<string, object?>)new Dictionary<string, object?>
            {
                ["id"] = p.Id,
                ["amount"] = p.Amount,
                ["method"] = p.Method,
                ["status"] = p.Status,
                ["provider"] = p.Provider,
                ["externalTransactionId"] = p.ExternalTransactionId,
                ["providerTransactionId"] = p.ProviderTransactionId,
                ["bankCode"] = p.BankCode,
                ["paidAt"] = p.PaidAt?.ToString("O"),
                ["createdAt"] = p.CreatedAt.ToString("O")
            })
            .ToList();

        return new Dictionary<string, object?>
        {
            ["id"] = b.Id,
            ["bookingId"] = b.Id,
            ["code"] = code,
            ["bookingCode"] = code,
            ["courtId"] = b.CourtId,
            ["courtName"] = courtName,
            ["venueId"] = b.Court?.FacilityId ?? 0,
            ["venueName"] = facilityName,
            ["venueAddress"] = facilityAddress,
            ["venuePhone"] = facilityPhone,
            ["useDate"] = b.UseDate.ToString("yyyy-MM-dd"),
            ["startTime"] = startTimeStr,
            ["endTime"] = endTimeStr,
            ["totalAmount"] = b.TotalAmount,
            ["status"] = b.Status,
            ["paymentStatus"] = b.PaymentStatus,
            ["bookingTime"] = b.BookingTime.ToString("O"),
            ["customerName"] = customerName,
            ["customerPhone"] = customerPhone,
            ["holdExpiresAt"] = b.HoldExpiresAt?.ToString("O"),
            ["ownerConfirmationExpiresAt"] = b.OwnerConfirmationExpiresAt?.ToString("O"),
            ["HetHanXacNhanChuSan"] = b.OwnerConfirmationExpiresAt?.ToString("O"),
            ["priceBreakdown"] = b.PriceBreakdownJson,
            ["priceBreakdownJson"] = b.PriceBreakdownJson,
            ["cancellationReason"] = b.CancellationReason,
            ["cancelReason"] = b.CancellationReason,
            ["note"] = b.Note,
            ["bookingType"] = b.BookingType,
            ["checkInAt"] = b.CheckInAt?.ToString("O"),
            ["payments"] = paymentList,

            // Vietnamese legacy
            ["MaDat"] = b.Id,
            ["MaDatCode"] = code,
            ["NgaySuDung"] = b.UseDate.ToString("yyyy-MM-dd"),
            ["GioBatDau"] = startTimeStr,
            ["GioKetThuc"] = endTimeStr,
            ["TongTien"] = b.TotalAmount,
            ["TrangThai"] = b.Status,
            ["TrangThaiThanhToan"] = b.PaymentStatus,
            ["TenSan"] = courtName,
            ["TenCoSo"] = facilityName,
            ["DiaChiChiTiet"] = facilityAddress,
            ["SoDienThoaiCoSo"] = facilityPhone,
            ["LyDoHuy"] = b.CancellationReason,
            ["GhiChu"] = b.Note,
            ["LoaiDat"] = b.BookingType,
            ["ThoiGianDat"] = b.BookingTime.ToString("O")
        };
    }

    public async Task<bool> CancelBookingAsync(int bookingId, int userId, string? reason, CancellationToken ct)
    {
        await using var transaction = await context.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        try
        {
            var booking = await context.Bookings.Include(b => b.Payments)
                .FirstOrDefaultAsync(b => b.Id == bookingId, ct);
            if (booking is null) throw new NotFoundException("Đơn đặt sân không tồn tại.");
            if (booking.UserId != userId) throw new ForbiddenException("Bạn không có quyền hủy đơn đặt của người khác.");
            if (booking.Status is not ("CHO_XAC_NHAN" or "DA_XAC_NHAN"))
                throw new ValidationException("Chỉ có thể hủy đơn đang chờ xác nhận hoặc đã xác nhận.");
            if (booking.Payments.Any(p => p.Status is "CHO_XAC_NHAN" or "DANG_THANH_TOAN"))
                throw new ConflictException("Đơn đang có giao dịch chờ xác minh. Vui lòng đợi đối soát trước khi hủy để tránh giải phóng sân khi tiền đang được xử lý.", 51013);
            if (booking.UseDate.ToDateTime(TimeOnly.FromTimeSpan(booking.StartTime)) <= DateTime.Now)
                throw new ValidationException("Không thể hủy lịch đã đến giờ bắt đầu.");

            // Quy định hủy: Thời gian khách có thể hủy sân là 20 phút sau thanh toán hoàn tất.
            // Sau 20 phút, hệ thống tự động duyệt và khách không thể tự hủy.
            if (booking.PaymentStatus == "DA_THANH_TOAN")
            {
                var paidTime = booking.Payments
                    .Where(p => p.Status == "DA_THANH_TOAN")
                    .Select(p => (DateTime?)(p.UpdatedAt ?? p.CreatedAt))
                    .Max();
                var cancelDeadline = booking.OwnerConfirmationExpiresAt 
                    ?? (paidTime.HasValue ? paidTime.Value.AddMinutes(20) : booking.BookingTime.AddMinutes(20));

                if (DateTime.Now > cancelDeadline)
                {
                    throw new ConflictException("Đã quá thời hạn 20 phút sau thanh toán hoàn tất. Đơn đã được chuyển sang chế độ tự động xác nhận và không thể tự hủy.", 51020);
                }
            }

            if (await context.MatchSessions.AnyAsync(m => m.BookingId == bookingId && m.Status != "DA_HUY", ct))
                throw new ValidationException("Đơn đặt này đang liên kết với phiên ghép. Hãy hủy phiên ghép bằng chức năng quản lý phiên.");

            var oldStatus = booking.Status;
            booking.Status = "DA_HUY";
            booking.CancellationReason = string.IsNullOrWhiteSpace(reason)
                ? "Khách hàng hủy trên hệ thống"
                : reason.Trim();
            booking.HoldExpiresAt = null;
            booking.OwnerConfirmationExpiresAt = null;

            if (booking.PaymentStatus == "DA_THANH_TOAN")
            {
                booking.PaymentStatus = "CHO_HOAN_TIEN";
                foreach (var p in booking.Payments.Where(p => p.Status == "DA_THANH_TOAN"))
                {
                    p.Status = "CHO_HOAN_TIEN";
                    p.UpdatedAt = DateTime.Now;
                }
            }

            context.BookingStatusHistories.Add(new BookingStatusHistory
            {
                BookingId = booking.Id,
                PreviousStatus = oldStatus,
                NewStatus = "DA_HUY",
                ChangedBy = userId,
                ChangedAt = DateTime.Now,
                Reason = booking.CancellationReason
            });

            await context.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            return true;
        }
        catch
        {
            try { await transaction.RollbackAsync(CancellationToken.None); } catch { /* Ignore if transaction is already completed or zombie */ }
            throw;
        }
    }
}
