using System.Data;
using Microsoft.Data.SqlClient;
using BadmiBooking.Api.Data;
using BadmiBooking.Api.Domain.Entities;
using BadmiBooking.Api.Dtos;
using BadmiBooking.Api.Exceptions;
using BadmiBooking.Api.Infrastructure;
using BadmiBooking.Api.Services.Interfaces;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace BadmiBooking.Api.Services;

public sealed class MatchService(AppDbContext context, ICurrentUser currentUser, IServiceProvider serviceProvider) : IMatchService
{
    private IPaymentService PaymentService => serviceProvider.GetRequiredService<IPaymentService>();
    public async Task<IReadOnlyList<object>> GetMatchesAsync(int? areaId, string? skillLevel, DateOnly? date, CancellationToken ct)
    {
        await CheckAndExpireOpenSessionsAsync(ct);
        if (context.Database.IsSqlServer())
        {
            await context.Database.OpenConnectionAsync(ct);
            var connection = context.Database.GetDbConnection();
            await using var cmd = connection.CreateCommand();
            cmd.CommandText = "dbo.usp_DanhSachPhienGhepDayDu";
            cmd.CommandType = CommandType.StoredProcedure;
            cmd.CommandTimeout = 60;
            cmd.Parameters.Add(new SqlParameter("@MaKhuVuc", SqlDbType.Int) { Value = (object?)areaId ?? DBNull.Value });
            cmd.Parameters.Add(new SqlParameter("@TrinhDo", SqlDbType.NVarChar, 50) { Value = (object?)skillLevel?.Trim() ?? DBNull.Value });
            cmd.Parameters.Add(new SqlParameter("@Ngay", SqlDbType.Date) { Value = date.HasValue ? (object)date.Value.ToDateTime(TimeOnly.MinValue) : DBNull.Value });

            var sessionsRaw = new List<(int SessionId, int HostUserId, int TotalSlots, int MinimumSlots, string? RequiredSkill, string? Description, string Status, string HostFullName, string? HostPhone, string? HostAvatar, string? UseDate, string? StartTime, string? EndTime, decimal? TotalAmount, string? HoldExpiresAt, string? CourtName, int? FacilityId, string? FacilityName, string? AreaName)>();
            await using var reader = await cmd.ExecuteReaderAsync(ct);
            while (await reader.ReadAsync(ct))
            {
                var sessionId = Convert.ToInt32(reader["SessionId"]);
                var hostUserId = Convert.ToInt32(reader["HostUserId"]);
                var totalSlots = Convert.ToInt32(reader["TotalSlots"]);
                var minSlots = Convert.ToInt32(reader["MinimumSlots"]);
                var requiredSkill = reader["RequiredSkill"]?.ToString();
                var description = reader["Description"]?.ToString();
                var status = reader["Status"]?.ToString() ?? "";
                var hostFullName = reader["HostFullName"]?.ToString() ?? "Người chơi";
                var hostPhone = reader["HostPhone"]?.ToString();
                var hostAvatar = reader["HostAvatar"]?.ToString();
                var useDateObj = reader["UseDate"];
                var useDate = useDateObj is DateTime dt ? dt.ToString("yyyy-MM-dd") : useDateObj?.ToString();
                var startTime = reader["StartTime"] is TimeSpan st ? st.ToString(@"hh\:mm") : reader["StartTime"]?.ToString();
                var endTime = reader["EndTime"] is TimeSpan et ? et.ToString(@"hh\:mm") : reader["EndTime"]?.ToString();
                var totalAmount = reader["TotalAmount"] != DBNull.Value ? (decimal?)Convert.ToDecimal(reader["TotalAmount"]) : null;
                var holdExpiresAt = reader["HoldExpiresAt"] != DBNull.Value ? Convert.ToDateTime(reader["HoldExpiresAt"]).ToString("O") : null;
                var courtName = reader["CourtName"]?.ToString();
                var facilityId = reader["FacilityId"] != DBNull.Value ? (int?)Convert.ToInt32(reader["FacilityId"]) : null;
                var facilityName = reader["FacilityName"]?.ToString();
                var areaName = reader["AreaName"]?.ToString();

                sessionsRaw.Add((sessionId, hostUserId, totalSlots, minSlots, requiredSkill, description, status, hostFullName, hostPhone, hostAvatar, useDate, startTime, endTime, totalAmount, holdExpiresAt, courtName, facilityId, facilityName, areaName));
            }

            var participantsBySession = new Dictionary<int, List<(int UserId, string Role, string Status, string FullName, string? PhoneNumber, string? AvatarUrl)>>();
            if (await reader.NextResultAsync(ct))
            {
                while (await reader.ReadAsync(ct))
                {
                    var sId = Convert.ToInt32(reader["SessionId"]);
                    var uId = Convert.ToInt32(reader["UserId"]);
                    var role = reader["Role"]?.ToString() ?? "THANH_VIEN";
                    var pStatus = reader["Status"]?.ToString() ?? "";
                    var fullName = reader["FullName"]?.ToString() ?? "Thành viên";
                    var phone = reader["PhoneNumber"]?.ToString();
                    var avatar = reader["AvatarUrl"]?.ToString();

                    if (!participantsBySession.TryGetValue(sId, out var pList))
                    {
                        pList = new List<(int, string, string, string, string?, string?)>();
                        participantsBySession[sId] = pList;
                    }
                    pList.Add((uId, role, pStatus, fullName, phone, avatar));
                }
            }

            var currentUserId = currentUser.UserId;
            var resultList = new List<object>();

            foreach (var s in sessionsRaw)
            {
                if (s.Status is "DA_HUY" or "HET_HAN" or "DA_DONG" or "TU_CHOI") continue;
                if (s.UseDate != null && DateOnly.TryParse(s.UseDate, out var sessionDate) && s.StartTime != null && TimeOnly.TryParse(s.StartTime, out var sTime))
                {
                    var sessionStart = sessionDate.ToDateTime(sTime);
                    if (s.Status == "MO" && sessionStart.AddMinutes(-60) <= DateTime.Now) continue;
                    if (sessionStart <= DateTime.Now && s.Status != "DA_XAC_NHAN") continue;
                }

                participantsBySession.TryGetValue(s.SessionId, out var participants);
                participants ??= new List<(int, string, string, string, string?, string?)>();

                var activeParticipants = participants.Where(p => p.Status == "DA_DUYET").ToList();
                var currentSlots = Math.Min(s.TotalSlots, 1 + activeParticipants.Count);
                var needed = Math.Max(0, s.TotalSlots - currentSlots);
                var isHost = currentUserId.HasValue && s.HostUserId == currentUserId.Value;
                var isApprovedMember = currentUserId.HasValue && activeParticipants.Any(p => p.UserId == currentUserId.Value);
                var canSeeContacts = isHost || isApprovedMember;
                var hostPhone = canSeeContacts ? s.HostPhone : null;
                var fullVenue = string.Join(" – ", new[] { s.FacilityName, s.CourtName, s.AreaName }.Where(x => !string.IsNullOrWhiteSpace(x)));
                var estimated = (s.TotalAmount is null || s.TotalSlots == 0)
                    ? (decimal?)null
                    : Math.Round(s.TotalAmount.Value / s.TotalSlots, 0, MidpointRounding.AwayFromZero);

                var members = new List<object>
                {
                    new { id = s.HostUserId, name = s.HostFullName, phone = hostPhone, isHost = true, avatar = canSeeContacts ? s.HostAvatar : null }
                };
                foreach (var p in activeParticipants)
                {
                    members.Add(new
                    {
                        id = p.UserId,
                        name = p.FullName,
                        phone = canSeeContacts ? p.PhoneNumber : null,
                        isHost = false,
                        avatar = p.AvatarUrl
                    });
                }

                var myParticipant = currentUserId.HasValue ? participants.FirstOrDefault(p => p.UserId == currentUserId.Value) : default;
                string? myRequestStatus = myParticipant != default ? myParticipant.Status : null;

                resultList.Add(new
                {
                    id = s.SessionId,
                    sessionId = s.SessionId,
                    venue = string.IsNullOrWhiteSpace(fullVenue) ? "Thông tin sân đang cập nhật" : fullVenue,
                    venueId = s.FacilityId,
                    venueName = s.FacilityName,
                    courtName = s.CourtName,
                    areaName = s.AreaName,
                    date = s.UseDate,
                    matchDate = s.UseDate,
                    time = s.StartTime is null || s.EndTime is null ? null : $"{s.StartTime} - {s.EndTime}",
                    startTime = s.StartTime,
                    endTime = s.EndTime,
                    totalSlots = s.TotalSlots,
                    minimumSlots = s.MinimumSlots,
                    neededSlots = needed,
                    currentSlots,
                    skillLevel = s.RequiredSkill,
                    estimatedFee = estimated,
                    totalAmount = s.TotalAmount,
                    description = s.Description,
                    status = s.Status,
                    isHost,
                    myRequestStatus,
                    host = new { id = s.HostUserId, name = s.HostFullName, phone = hostPhone, avatar = canSeeContacts ? s.HostAvatar : null },
                    members,
                    pendingRequestsCount = participants.Count(r => r.Role == "THANH_VIEN" && r.Status == "CHO_DUYET"),
                    acceptedRequestsCount = activeParticipants.Count,
                    holdExpiresAt = s.HoldExpiresAt,
                    paymentStatus = (s.Status == "DU_NGUOI" || s.Status == "CHO_THANH_TOAN") ? "CHO_THANH_TOAN" : null
                });
            }

            return resultList;
        }

        var query = context.MatchSessions.AsNoTracking()
            .AsSplitQuery()
            .Include(m => m.HostUser)
            .Include(m => m.Booking).ThenInclude(b => b!.Court).ThenInclude(c => c!.Facility).ThenInclude(f => f!.Area)
            .Include(m => m.Participants).ThenInclude(p => p.User)
            .Where(m => m.Status != "DA_HUY" && m.Status != "HET_HAN" && m.Status != "DA_DONG" && m.Status != "TU_CHOI" && m.Booking != null &&
                        m.Booking.Status != "DA_HUY" && m.Booking.Status != "TU_CHOI" && m.Booking.Status != "HET_HAN" && m.Booking.Status != "DA_DONG");

        if (areaId.HasValue)
            query = query.Where(m => m.Booking!.Court!.Facility!.AreaId == areaId.Value);
        if (!string.IsNullOrWhiteSpace(skillLevel))
        {
            var trimmed = skillLevel.Trim();
            query = query.Where(m => m.RequiredSkill != null && m.RequiredSkill.Contains(trimmed));
        }
        if (date.HasValue)
            query = query.Where(m => m.Booking!.UseDate == date.Value);

        var sessions = await query.OrderByDescending(m => m.CreatedAt).ToListAsync(ct);
        return sessions.Select(m => FormatSession(m, currentUser.UserId)).ToList();
    }

    public async Task<object> GetMatchByIdAsync(int id, CancellationToken ct)
    {
        await CheckAndExpireOpenSessionsAsync(ct);
        var m = await LoadSession(id, ct);
        if (m is null) throw new NotFoundException("Phiên ghép sân không tồn tại.");
        return FormatSession(m, currentUser.UserId);
    }

    public async Task<(int SessionId, object Data)> CreateMatchAsync(CreateMatchRequest request, CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId) throw new UnauthorizedException();
        if (request is null || request.CourtId <= 0) throw new ValidationException("Vui lòng chọn sân hợp lệ.");
        if (request.StartTime >= request.EndTime) throw new ValidationException("Giờ bắt đầu phải trước giờ kết thúc.");
        if (!BadmiBooking.Api.Domain.CourtPricing.IsHalfHour(request.StartTime) || !BadmiBooking.Api.Domain.CourtPricing.IsHalfHour(request.EndTime) ||
            (request.EndTime - request.StartTime).TotalMinutes % 30 != 0)
            throw new ValidationException("Thời gian ghép sân phải theo khung 30 phút.");
        if (request.TotalSlots is < 2 or > 20) throw new ValidationException("Tổng số người (tính cả bạn) phải từ 2 đến 20.");

        var trimmedSkill = string.IsNullOrWhiteSpace(request.SkillLevel) ? "Mọi trình độ" : request.SkillLevel.Trim();
        if (trimmedSkill.Length > 50 || trimmedSkill.Any(char.IsControl))
            throw new ValidationException("Trình độ yêu cầu không được vượt quá 50 ký tự hoặc chứa ký tự điều khiển.");

        var trimmedDesc = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim();
        if (trimmedDesc is { Length: > 500 } || (trimmedDesc is not null && trimmedDesc.Any(c => char.IsControl(c) && c is not ('\r' or '\n' or '\t'))))
            throw new ValidationException("Mô tả phiên ghép không được vượt quá 500 ký tự hoặc chứa ký tự không hợp lệ.");
        var minSlots = (int)(request.MinimumSlots ?? 2);
        if (minSlots < 2) minSlots = 2;
        if (minSlots > request.TotalSlots) minSlots = (int)request.TotalSlots;

        var startAt = request.MatchDate.ToDateTime(request.StartTime);
        if (startAt < DateTime.Now.AddHours(2).AddMinutes(-1))
            throw new ConflictException("Chỉ có thể mở phiên nếu giờ chơi còn cách hiện tại tối thiểu 2 giờ để đủ thời gian tìm người và chốt phiên.", 51604);
        if (startAt > DateTime.Now.AddDays(7))
            throw new ConflictException("Chỉ có thể mở phiên ghép sân trong vòng tối đa 7 ngày trước lịch chơi.", 51635);

        // Anti-virtual hold rule: Max 1 active unpaid match session per account
        var hasActiveUnpaidSession = await context.MatchSessions.AnyAsync(m =>
            m.HostUserId == userId &&
            (m.Status == "MO" || m.Status == "DU_NGUOI" || m.Status == "CHO_THANH_TOAN") &&
            m.Booking != null &&
            m.Booking.Status == "CHO_XAC_NHAN" &&
            m.Booking.PaymentStatus != "DA_THANH_TOAN" &&
            (m.Booking.HoldExpiresAt == null || m.Booking.HoldExpiresAt > DateTime.Now), ct);
        if (hasActiveUnpaidSession)
            throw new ConflictException("Mỗi tài khoản chỉ được phép mở tối đa 1 phiên ghép sân chưa thanh toán tại một thời điểm.", 51630);

        var cutoffTime = startAt.AddMinutes(-60);
        var holdUntil = cutoffTime;
        if (holdUntil <= DateTime.Now)
            throw new ConflictException("Không còn đủ thời gian giữ chỗ để mở phiên ghép cho khung giờ này (phải mở trước giờ chơi tối thiểu 1 giờ).", 51631);

        await using var tx = await context.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        try
        {
            var lockResource = $"BADMI-SLOT-{request.CourtId}-{request.MatchDate:yyyyMMdd}";
            await context.Database.ExecuteSqlInterpolatedAsync($@"
DECLARE @r int;
EXEC @r=sys.sp_getapplock @Resource={lockResource}, @LockMode=N'Exclusive', @LockOwner=N'Transaction', @LockTimeout=10000;
IF @r < 0 THROW 51601,N'Khung giờ đang được xử lý, vui lòng thử lại.',1;", ct);

            var user = await context.UserAccounts.FirstOrDefaultAsync(u => u.Id == userId && u.Status == "HOAT_DONG", ct);
            if (user is null) throw new ForbiddenException("Tài khoản không hoạt động hoặc không tồn tại.");

            if (!string.IsNullOrWhiteSpace(request.PhoneNumber))
            {
                var normalized = NormalizeAndValidatePhoneNumber(request.PhoneNumber);
                if (user.PhoneNumber != normalized)
                {
                    var duplicate = await context.UserAccounts.AnyAsync(u => u.Id != userId && u.PhoneNumber == normalized, ct);
                    if (duplicate) throw new ConflictException("Số điện thoại đã được sử dụng bởi tài khoản khác.", 51540);
                    user.PhoneNumber = normalized;
                }
            }
            else if (string.IsNullOrWhiteSpace(user.PhoneNumber))
            {
                throw new ValidationException("Vui lòng cung cấp số điện thoại của chủ phiên để mở phiên ghép.");
            }

            var court = await context.Courts.Include(c => c.Facility)
                .FirstOrDefaultAsync(c => c.Id == request.CourtId && c.Status == "HOAT_DONG" && c.Facility != null &&
                    c.Facility.ApprovalStatus == "DA_DUYET" && c.Facility.OperatingStatus == "HOAT_DONG", ct);
            if (court?.Facility is null) throw new ConflictException("Sân không tồn tại, không hoạt động hoặc cơ sở chưa được duyệt.", 51602);

            var dayOfWeek = (byte)(request.MatchDate.DayOfWeek == DayOfWeek.Sunday ? 7 : (int)request.MatchDate.DayOfWeek);
            var hours = await context.OperatingHours.FirstOrDefaultAsync(h => h.FacilityId == court.FacilityId && h.DayOfWeek == dayOfWeek, ct);
            var start = request.StartTime.ToTimeSpan();
            var end = request.EndTime.ToTimeSpan();
            if (hours is null || hours.IsClosed || start < hours.OpenTime || end > hours.CloseTime)
                throw new ConflictException("Khoảng thời gian nằm ngoài giờ hoạt động của cơ sở.", 51603);

            var locked = await context.LockedSlots.AnyAsync(x => x.CourtId == court.Id && x.Date == request.MatchDate && x.StartTime < end && x.EndTime > start, ct);
            if (locked) throw new ConflictException("Sân đã bị khóa trong khoảng thời gian này.", 51605);

            var now = DateTime.Now;
            var conflict = await context.Bookings.AnyAsync(b => b.CourtId == court.Id && b.UseDate == request.MatchDate &&
                b.StartTime < end && b.EndTime > start &&
                (b.Status == "DA_XAC_NHAN" ||
                 (b.Status == "CHO_XAC_NHAN" &&
                  (b.PaymentStatus == "CHO_XAC_NHAN" || b.PaymentStatus == "DANG_THANH_TOAN" ||
                   b.PaymentStatus == "DA_THANH_TOAN" || b.PaymentStatus == "CHO_HOAN_TIEN" ||
                   b.HoldExpiresAt == null || b.HoldExpiresAt > now))), ct);
            if (conflict) throw new ConflictException("Sân đã có lịch đặt hoặc đang được giữ chỗ.", 51606);

            if (court.DayPrice <= 0 || court.NightPrice <= 0)
                throw new ValidationException("Sân chưa có đơn giá hợp lệ.");
            TimeSpan? cutoff = (court.Facility?.PriceCutoffTime > TimeSpan.Zero) ? court.Facility.PriceCutoffTime : null;
            var (amount, snapshot) = BadmiBooking.Api.Domain.CourtPricing.Calculate(start, end, court.DayPrice, court.NightPrice, cutoff);

            var createdAt = DateTime.Now;
            var booking = new Booking
            {
                UserId = userId,
                CreatedBy = userId,
                CourtId = court.Id,
                UseDate = request.MatchDate,
                StartTime = start,
                EndTime = end,
                TotalAmount = amount,
                PriceBreakdownJson = snapshot,
                BookingType = "ONLINE",
                Status = "CHO_XAC_NHAN",
                PaymentStatus = "CHUA_THANH_TOAN",
                BookingTime = createdAt,
                HoldExpiresAt = holdUntil,
                Note = "Đặt sân dành cho phiên ghép sân."
            };
            context.Bookings.Add(booking);
            await context.SaveChangesAsync(ct);

            var session = new MatchSession
            {
                BookingId = booking.Id,
                HostUserId = userId,
                TotalSlots = request.TotalSlots,
                MinimumSlots = (byte)minSlots,
                CurrentSlots = 1,
                RequiredSkill = trimmedSkill,
                Description = trimmedDesc,
                Status = "MO",
                CreatedAt = createdAt
            };
            context.MatchSessions.Add(session);
            await context.SaveChangesAsync(ct);

            // Rebuild allocations if possible
            await RebuildMatchPaymentAllocationsAsync(session.Id, ct);

            await tx.CommitAsync(ct);

            var created = await LoadSession(session.Id, ct);
            return (session.Id, FormatSession(created!, userId));
        }
        catch
        {
            try { await tx.RollbackAsync(CancellationToken.None); } catch { }
            throw;
        }
    }

    public async Task<object> ApplyMatchAsync(int id, ApplyMatchRequest? request, CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId) throw new UnauthorizedException();
        if (id <= 0) throw new ValidationException("Mã phiên ghép không hợp lệ.");

        var trimmedNote = string.IsNullOrWhiteSpace(request?.Note) ? null : request.Note.Trim();
        if (trimmedNote is { Length: > 500 } || (trimmedNote is not null && trimmedNote.Any(c => char.IsControl(c) && c is not ('\r' or '\n' or '\t'))))
            throw new ValidationException("Lời nhắn xin tham gia không được vượt quá 500 ký tự hoặc chứa ký tự không hợp lệ.");
        await using var tx = await context.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        await LockMatch(id, ct);
        var session = await context.MatchSessions.Include(m => m.Participants)
            .Include(m => m.Booking).ThenInclude(b => b!.Court).ThenInclude(c => c!.Facility)
            .FirstOrDefaultAsync(m => m.Id == id, ct);
        if (session is null) throw new NotFoundException("Phiên ghép sân không tồn tại.");
        if (session.HostUserId == userId) throw new ValidationException("Bạn là người tạo phiên này.");
        var startAt = session.Booking?.UseDate.ToDateTime(TimeOnly.FromTimeSpan(session.Booking.StartTime)) ?? DateTime.MinValue;
        if (session.Status != "MO" || session.Booking?.HoldExpiresAt <= DateTime.Now || (startAt != DateTime.MinValue && DateTime.Now > startAt.AddMinutes(-60)))
            throw new ConflictException("Phiên ghép đã hết thời hạn nhận yêu cầu tham gia (hạn chốt phiên là 1 tiếng trước giờ chơi).", 51607);
        var existing = session.Participants.FirstOrDefault(r => r.UserId == userId);
        if (existing?.Status == "CHO_DUYET") throw new ConflictException("Yêu cầu của bạn đang chờ chủ phiên duyệt.", 51608);
        if (existing?.Status == "DA_DUYET") throw new ConflictException("Bạn đã là thành viên được duyệt của phiên này.", 51609);
        if (existing is null)
        {
            context.MatchParticipants.Add(new MatchParticipant
            {
                MatchSessionId = id,
                UserId = userId,
                Role = "THANH_VIEN",
                Status = "CHO_DUYET",
                JoinedAt = DateTime.Now,
                Message = trimmedNote
            });
        }
        else
        {
            existing.Role = "THANH_VIEN";
            existing.Status = "CHO_DUYET";
            existing.Message = trimmedNote;
            existing.JoinedAt = DateTime.Now;
            existing.ApprovedAt = null;
        }

        var applicant = await context.UserAccounts.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (applicant is null) throw new NotFoundException("Người dùng không tồn tại.");

        if (!string.IsNullOrWhiteSpace(request?.PhoneNumber))
        {
            var normalized = NormalizeAndValidatePhoneNumber(request.PhoneNumber);
            if (applicant.PhoneNumber != normalized)
            {
                var duplicate = await context.UserAccounts.AnyAsync(u => u.Id != userId && u.PhoneNumber == normalized, ct);
                if (duplicate) throw new ConflictException("Số điện thoại đã được sử dụng bởi tài khoản khác.", 51540);
                applicant.PhoneNumber = normalized;
            }
        }
        else if (string.IsNullOrWhiteSpace(applicant.PhoneNumber))
        {
            throw new ValidationException("Vui lòng cung cấp số điện thoại liên hệ để đăng ký tham gia ghép sân.");
        }

        var applicantName = applicant.FullName ?? "Người chơi";
        var venueInfo = FormatVenueDetails(session.Booking);
        var dateInfo = FormatDateTimeDetails(session.Booking);

        context.Notifications.Add(new Notification
        {
            UserId = session.HostUserId,
            Title = "Có người xin tham gia ghép sân",
            Content = $"{applicantName} đã gửi yêu cầu tham gia phiên ghép sân của bạn tại {venueInfo} {dateInfo}. Hãy vào duyệt yêu cầu.",
            Type = "GHEP_SAN",
            ActionUrl = "ghep_san.html?tab=my-sessions",
            IsRead = false,
            CreatedAt = DateTime.Now
        });

        await context.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return new { success = true, message = "Đã gửi yêu cầu tham gia. Số lượng thành viên chỉ tăng sau khi chủ phiên duyệt." };
    }

    public async Task<object> CancelApplyAsync(int id, CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId) throw new UnauthorizedException();
        await using var tx = await context.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        await LockMatch(id, ct);
        var session = await context.MatchSessions.Include(m => m.Participants)
            .Include(m => m.Booking).ThenInclude(b => b!.Court).ThenInclude(c => c!.Facility)
            .FirstOrDefaultAsync(m => m.Id == id, ct);
        if (session is null) throw new NotFoundException("Phiên ghép sân không tồn tại.");
        if (session.Status != "MO") throw new ConflictException("Phiên đã chốt danh sách hoặc không còn mở; không thể hủy tham gia.", 51610);
        var hasPaid = await context.MatchPaymentAllocations.AnyAsync(a => a.MatchSessionId == id && a.UserId == userId && a.Status == "DA_THANH_TOAN", ct);
        if (hasPaid) throw new ConflictException("Bạn đã thanh toán phần chi phí; hệ thống ghép sân không hỗ trợ hủy hoàn tiền.", 51615);
        var participant = session.Participants.FirstOrDefault(r => r.UserId == userId);
        if (participant is null || participant.Status is not ("CHO_DUYET" or "DA_DUYET"))
            throw new NotFoundException("Không tìm thấy yêu cầu đang chờ hoặc thành viên trong phiên.");

        if (participant.Status == "DA_DUYET")
        {
            throw new ConflictException("Bạn đã được duyệt vào phiên ghép. Chỉ chủ sân hoặc chủ phiên mới có quyền xóa người khỏi phiên ghép.", 51616);
        }

        participant.Status = "DA_ROI_PHONG";
        participant.ApprovedAt = DateTime.Now;

        var leaver = await context.UserAccounts.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId, ct);
        var leaverName = leaver?.FullName ?? "Một thành viên";
        var venueInfo = FormatVenueDetails(session.Booking);
        var dateInfo = FormatDateTimeDetails(session.Booking);

        context.Notifications.Add(new Notification
        {
            UserId = session.HostUserId,
            Title = "Thành viên rút yêu cầu ghép sân",
            Content = $"{leaverName} đã rút yêu cầu tham gia phiên ghép sân tại {venueInfo} {dateInfo}.",
            Type = "GHEP_SAN",
            ActionUrl = "ghep_san.html?tab=my-sessions",
            IsRead = false,
            CreatedAt = DateTime.Now
        });

        await context.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return new { success = true, message = "Đã rút yêu cầu tham gia phiên ghép sân." };
    }

    public async Task<IReadOnlyList<object>> GetRequestsAsync(int id, CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId) throw new UnauthorizedException();
        var session = await context.MatchSessions.AsNoTracking().Include(m => m.Booking).ThenInclude(b => b!.Court).ThenInclude(c => c!.Facility).FirstOrDefaultAsync(m => m.Id == id, ct);
        if (session is null) throw new NotFoundException("Phiên ghép không tồn tại.");
        var isFacilityOwner = (session.Booking?.Court?.Facility != null && session.Booking.Court.Facility.OwnerId == userId) || currentUser.Roles.Contains("CHU_SAN");
        if (session.HostUserId != userId && !currentUser.Roles.Contains("ADMIN") && !isFacilityOwner)
            throw new ForbiddenException("Chỉ chủ phòng hoặc chủ sân mới có quyền xem danh sách yêu cầu.");

        var requests = await context.MatchParticipants.AsNoTracking().Include(r => r.User)
            .Where(r => r.MatchSessionId == id && r.Role == "THANH_VIEN")
            .OrderByDescending(r => r.JoinedAt)
            .Select(r => (object)new
            {
                id = r.UserId, reqId = r.UserId, userId = r.UserId,
                userName = r.User != null ? r.User.FullName : "Người chơi",
                userPhone = r.User != null ? r.User.PhoneNumber : null,
                phone = r.User != null ? r.User.PhoneNumber : null,
                userLevel = (string?)null,
                note = r.Message, status = r.Status, sentAt = r.JoinedAt.ToString("O")
            }).ToListAsync(ct);
        return requests;
    }

    public async Task<object> ApproveRequestAsync(int id, int reqId, CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId) throw new UnauthorizedException();
        await using var tx = await context.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        await LockMatch(id, ct);
        var session = await context.MatchSessions.Include(m => m.Participants)
            .Include(m => m.Booking).ThenInclude(b => b!.Court).ThenInclude(c => c!.Facility)
            .FirstOrDefaultAsync(m => m.Id == id, ct);
        if (session is null) throw new NotFoundException("Phiên ghép sân không tồn tại.");
        var isFacilityOwner = (session.Booking?.Court?.Facility != null && session.Booking.Court.Facility.OwnerId == userId) || currentUser.Roles.Contains("CHU_SAN");
        if (session.HostUserId != userId && !currentUser.Roles.Contains("ADMIN") && !isFacilityOwner)
            throw new ForbiddenException("Chỉ chủ phòng hoặc chủ sân mới có quyền phê duyệt.");
        if (session.Status != "MO") throw new ConflictException("Phiên đã đóng hoặc đã đủ người.", 51611);
        if (session.Booking is null || session.Booking.Status is not ("CHO_XAC_NHAN" or "DA_XAC_NHAN") ||
            session.Booking.UseDate.ToDateTime(TimeOnly.FromTimeSpan(session.Booking.StartTime)) <= DateTime.Now ||
            (session.Booking.Status == "CHO_XAC_NHAN" && session.Booking.HoldExpiresAt <= DateTime.Now))
            throw new ConflictException("Lịch giữ sân đã hết hiệu lực, không duyệt thêm thành viên.");
        var startAt = session.Booking?.UseDate.ToDateTime(TimeOnly.FromTimeSpan(session.Booking.StartTime)) ?? DateTime.MinValue;
        var now = DateTime.Now;
        if (startAt != DateTime.MinValue && now > startAt.AddMinutes(-60))
            throw new ConflictException("Đã quá thời hạn chốt phiên (phải chốt trước giờ thi đấu tối thiểu 1 tiếng). Không thể duyệt thêm thành viên.", 51618);

        var member = session.Participants.FirstOrDefault(r => r.UserId == reqId);
        if (member is null) throw new NotFoundException("Yêu cầu không tồn tại.");
        if (member.Status != "CHO_DUYET") throw new ConflictException("Yêu cầu không còn ở trạng thái chờ duyệt.", 51612);

        if (!await context.UserRoleMappings.AnyAsync(m => m.UserId == reqId && m.User != null && m.User.Status == "HOAT_DONG" &&
            m.Role != null && m.Role.NormalizedName == "KHACH_HANG", ct))
            throw new ConflictException("Người gửi yêu cầu không còn là khách hàng đang hoạt động.");
        var currentSlots = 1 + session.Participants.Count(p => p.Status == "DA_DUYET");
        if (currentSlots >= session.TotalSlots) throw new ConflictException("Phiên đã đủ số lượng thành viên.", 51613);
        
        member.Status = "DA_DUYET";
        member.ApprovedAt = DateTime.Now;

        var venueInfo = FormatVenueDetails(session.Booking);
        var dateInfo = FormatDateTimeDetails(session.Booking);

        // Notify the approved member
        context.Notifications.Add(new Notification
        {
            UserId = reqId,
            Title = "Yêu cầu ghép sân đã được duyệt!",
            Content = $"Chủ phòng đã duyệt bạn vào phiên ghép sân tại {venueInfo} {dateInfo}. Hãy sẵn sàng thi đấu!",
            Type = "GHEP_SAN",
            ActionUrl = "ghep_san.html?tab=my-requests",
            IsRead = false,
            CreatedAt = now
        });

        var isFull = currentSlots + 1 >= session.TotalSlots;
        if (isFull)
        {
            session.Status = "DU_NGUOI";
            var deadline = startAt.AddMinutes(-60);
            session.Booking!.HoldExpiresAt = deadline;

            // Auto-reject remaining pending requests and notify them
            foreach (var pending in session.Participants.Where(r => r.UserId != reqId && r.Status == "CHO_DUYET"))
            {
                pending.Status = "TU_CHOI";
                pending.ApprovedAt = now;

                context.Notifications.Add(new Notification
                {
                    UserId = pending.UserId,
                    Title = "Phiên ghép sân đã đủ người",
                    Content = $"Phiên ghép sân tại {venueInfo} {dateInfo} đã đủ người trước khi yêu cầu của bạn được xét duyệt.",
                    Type = "GHEP_SAN",
                    ActionUrl = "ghep_san.html",
                    IsRead = false,
                    CreatedAt = now
                });
            }

            // Notify all approved members to pay
            var approvedUserIds = session.Participants
                .Where(p => p.Status == "DA_DUYET")
                .Select(p => p.UserId)
                .Distinct()
                .ToList();

            foreach (var approvedId in approvedUserIds)
            {
                context.Notifications.Add(new Notification
                {
                    UserId = approvedId,
                    Title = "Phiên ghép đã chốt danh sách - Vui lòng thanh toán",
                    Content = $"Phiên ghép sân tại {venueInfo} {dateInfo} đã đủ người và chốt danh sách. Vui lòng thanh toán phần chi phí của bạn trong vòng 30 phút.",
                    Type = "GHEP_SAN",
                    ActionUrl = "ghep_san.html?tab=my-requests",
                    IsRead = false,
                    CreatedAt = now
                });
            }

            // Notify host
            context.Notifications.Add(new Notification
            {
                UserId = session.HostUserId,
                Title = "Phiên ghép đã đủ người - Mở cổng thanh toán",
                Content = $"Phiên ghép sân tại {venueInfo} {dateInfo} đã đủ người và tự động chốt danh sách. Vui lòng hoàn tất thanh toán phần chi phí trong vòng 30 phút.",
                Type = "GHEP_SAN",
                ActionUrl = "ghep_san.html?tab=my-sessions",
                IsRead = false,
                CreatedAt = now
            });
        }

        await context.SaveChangesAsync(ct);

        if (isFull)
        {
            await RebuildMatchPaymentAllocationsAsync(session.Id, ct);
        }

        await tx.CommitAsync(ct);
        return new
        {
            success = true,
            message = isFull
                ? "Đã duyệt thành viên. Phiên đã đủ người và chốt danh sách, mở cổng thanh toán VNPAY (thời hạn 30 phút)."
                : "Đã duyệt thành viên.",
            currentSlots = currentSlots + 1,
            totalSlots = session.TotalSlots,
            isFull
        };
    }

    public async Task<object> RejectRequestAsync(int id, int reqId, CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId) throw new UnauthorizedException();
        await using var tx = await context.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        await LockMatch(id, ct);
        var session = await context.MatchSessions.Include(m => m.Participants)
            .Include(m => m.Booking).ThenInclude(b => b!.Court).ThenInclude(c => c!.Facility)
            .FirstOrDefaultAsync(m => m.Id == id, ct);
        if (session is null) throw new NotFoundException("Phiên ghép không tồn tại.");
        var isFacilityOwner = (session.Booking?.Court?.Facility != null && session.Booking.Court.Facility.OwnerId == userId) || currentUser.Roles.Contains("CHU_SAN");
        if (session.HostUserId != userId && !currentUser.Roles.Contains("ADMIN") && !isFacilityOwner)
            throw new ForbiddenException("Chỉ chủ phòng hoặc chủ sân mới có quyền từ chối yêu cầu.");
        if (session.Status is not ("MO" or "DU_NGUOI"))
            throw new ConflictException("Phiên đã chốt, không thể xử lý yêu cầu.", 51614);
        var member = session.Participants.FirstOrDefault(r => r.UserId == reqId);
        if (member is null)
            throw new NotFoundException("Không tìm thấy yêu cầu hoặc thành viên trong phiên.");

        // If member is already approved, delegate to RemoveMember
        if (member.Status == "DA_DUYET")
        {
            try { await tx.RollbackAsync(CancellationToken.None); } catch { }
            return await RemoveMemberAsync(id, reqId, ct);
        }

        if (member.Status != "CHO_DUYET")
            throw new NotFoundException("Không tìm thấy yêu cầu đang chờ duyệt.");
        
        var now = DateTime.Now;
        member.Status = "TU_CHOI";
        member.ApprovedAt = now;

        var venueInfo = FormatVenueDetails(session.Booking);
        var dateInfo = FormatDateTimeDetails(session.Booking);

        context.Notifications.Add(new Notification
        {
            UserId = reqId,
            Title = "Yêu cầu ghép sân không được chấp nhận",
            Content = $"Yêu cầu tham gia phiên ghép sân tại {venueInfo} {dateInfo} của bạn không được chấp nhận.",
            Type = "GHEP_SAN",
            ActionUrl = "ghep_san.html?tab=my-requests",
            IsRead = false,
            CreatedAt = now
        });

        await context.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return new { success = true, message = "Đã từ chối yêu cầu tham gia." };
    }

    public async Task<object> RemoveMemberAsync(int id, int memberUserId, CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId) throw new UnauthorizedException();
        await using var tx = await context.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        await LockMatch(id, ct);
        var session = await context.MatchSessions.Include(m => m.Participants).ThenInclude(p => p.User)
            .Include(m => m.Booking).ThenInclude(b => b!.Court).ThenInclude(c => c!.Facility)
            .FirstOrDefaultAsync(m => m.Id == id, ct);
        if (session is null) throw new NotFoundException("Phiên ghép không tồn tại.");

        var isFacilityOwner = (session.Booking?.Court?.Facility != null && session.Booking.Court.Facility.OwnerId == userId) || currentUser.Roles.Contains("CHU_SAN");
        if (session.HostUserId != userId && !currentUser.Roles.Contains("ADMIN") && !isFacilityOwner)
            throw new ForbiddenException("Chỉ chủ sân hoặc chủ phiên mới có quyền xóa người khỏi phiên ghép.");

        if (session.Status is not ("MO" or "DU_NGUOI"))
            throw new ConflictException("Phiên ghép đã chốt hoặc kết thúc, không thể thay đổi thành viên.", 51614);

        if (memberUserId == session.HostUserId)
            throw new ValidationException("Không thể xóa chủ phiên khỏi phiên ghép.");

        var member = session.Participants.FirstOrDefault(r => r.UserId == memberUserId && r.Status == "DA_DUYET");
        if (member is null)
            throw new NotFoundException("Không tìm thấy thành viên đã được duyệt trong phiên.");

        var now = DateTime.Now;
        member.Status = "DA_ROI_PHONG";
        member.ApprovedAt = now;

        // If session was DU_NGUOI, opening it back up to MO since a slot is freed
        if (session.Status == "DU_NGUOI")
        {
            session.Status = "MO";
        }

        var venueInfo = FormatVenueDetails(session.Booking);
        var dateInfo = FormatDateTimeDetails(session.Booking);
        var remover = await context.UserAccounts.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId, ct);
        var removerRoleName = isFacilityOwner ? "Chủ sân" : (session.HostUserId == userId ? "Chủ phiên" : "Quản trị viên");
        var removerName = remover?.FullName ?? removerRoleName;
        var memberName = member.User?.FullName ?? "Người chơi";

        // Notify removed member
        context.Notifications.Add(new Notification
        {
            UserId = memberUserId,
            Title = "Bạn đã được xóa khỏi phiên ghép sân",
            Content = $"{removerRoleName} ({removerName}) đã xóa bạn khỏi danh sách người chơi phiên ghép tại {venueInfo} {dateInfo}.",
            Type = "GHEP_SAN",
            ActionUrl = "ghep_san.html?tab=my-requests",
            IsRead = false,
            CreatedAt = now
        });

        // If remover was not the host, notify the host
        if (session.HostUserId != userId)
        {
            context.Notifications.Add(new Notification
            {
                UserId = session.HostUserId,
                Title = "Thành viên đã bị xóa khỏi phiên ghép",
                Content = $"{removerRoleName} ({removerName}) đã xóa thành viên {memberName} khỏi phiên ghép sân tại {venueInfo} {dateInfo}.",
                Type = "GHEP_SAN",
                ActionUrl = "ghep_san.html?tab=my-sessions",
                IsRead = false,
                CreatedAt = now
            });
        }

        await context.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        var currentSlots = 1 + session.Participants.Count(p => p.Status == "DA_DUYET");
        return new
        {
            success = true,
            message = $"Đã xóa thành viên {memberName} khỏi phiên ghép sân.",
            currentSlots,
            totalSlots = session.TotalSlots
        };
    }

    public async Task<object> CloseSessionAsync(int id, CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId) throw new UnauthorizedException();
        await using var tx = await context.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        await LockMatch(id, ct);
        var session = await context.MatchSessions.Include(m => m.Booking).ThenInclude(b => b!.Court).ThenInclude(c => c!.Facility).Include(m => m.Participants)
            .FirstOrDefaultAsync(m => m.Id == id, ct);
        if (session is null) throw new NotFoundException("Phiên ghép không tồn tại.");
        if (session.HostUserId != userId) throw new ForbiddenException("Chỉ người tạo phiên mới được chốt danh sách.");
        if (session.Status != "MO") throw new ConflictException("Phiên đã được chốt trước đó hoặc không còn ở trạng thái mở gom người.", 51615);
        if (session.Booking is null) throw new ConflictException("Phiên không có lịch đặt liên kết.", 51616);

        var currentIds = session.Participants.Where(p => p.Status == "DA_DUYET").Select(p => p.UserId).Distinct().ToList();
        var playerIds = new[] { session.HostUserId }.Concat(currentIds).Distinct().ToList();
        if (playerIds.Count < 2)
            throw new ConflictException("Cần tối thiểu 2 người (tính cả chủ kèo) để có thể chốt phiên.", 51617);

        var startAt = session.Booking.UseDate.ToDateTime(TimeOnly.FromTimeSpan(session.Booking.StartTime));
        var now = DateTime.Now;
        var chotDeadline = startAt.AddMinutes(-60);
        if (now > chotDeadline)
        {
            session.Status = "DA_HUY";
            session.Booking.Status = "DA_HUY";
            session.Booking.HoldExpiresAt = null;
            session.Booking.CancellationReason = "Quá thời hạn chốt phiên ghép (phải chốt trước giờ thi đấu tối thiểu 1 tiếng).";
            foreach (var p in session.Participants.Where(p => p.Status is "CHO_DUYET" or "DA_DUYET"))
            {
                p.Status = "DA_HUY";
                p.ApprovedAt = now;
            }
            await context.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            throw new ConflictException("Đã quá thời hạn chốt phiên (phải chốt trước giờ thi đấu tối thiểu 1 tiếng). Phiên ghép đã tự động bị hủy.", 51618);
        }

        var deadline = startAt.AddMinutes(-60);
        session.Booking.HoldExpiresAt = deadline;

        var total = session.Booking.TotalAmount;
        if (total <= 0m) throw new ConflictException("Giá thuê sân chưa được cấu hình hợp lệ; không thể chia tiền.", 51623);
        if (total != decimal.Truncate(total)) throw new ConflictException("Tổng tiền ghép sân phải là số nguyên VND để chia và thanh toán.");

        var venueInfo = FormatVenueDetails(session.Booking);
        var dateInfo = FormatDateTimeDetails(session.Booking);

        // Automatically reject all remaining pending requests and notify them
        foreach (var req in session.Participants.Where(r => r.Status == "CHO_DUYET"))
        {
            req.Status = "TU_CHOI";
            req.ApprovedAt = now;

            context.Notifications.Add(new Notification
            {
                UserId = req.UserId,
                Title = "Phiên ghép sân đã chốt danh sách",
                Content = $"Phiên ghép sân tại {venueInfo} {dateInfo} đã chốt danh sách thành viên thi đấu.",
                Type = "GHEP_SAN",
                ActionUrl = "ghep_san.html",
                IsRead = false,
                CreatedAt = now
            });
        }

        // Notify all approved members: Chủ sân chốt sân!
        var approvedUserIds = session.Participants
            .Where(p => p.Status == "DA_DUYET")
            .Select(p => p.UserId)
            .Distinct()
            .ToList();

        foreach (var approvedId in approvedUserIds)
        {
            context.Notifications.Add(new Notification
            {
                UserId = approvedId,
                Title = "Chủ phòng đã chốt sân - Vui lòng thanh toán",
                Content = $"Chủ phòng đã chốt danh sách phiên ghép tại {venueInfo} {dateInfo}. Vui lòng vào thanh toán phần chi phí của bạn trong vòng 30 phút.",
                Type = "GHEP_SAN",
                ActionUrl = "ghep_san.html?tab=my-requests",
                IsRead = false,
                CreatedAt = now
            });
        }

        // Notify host
        context.Notifications.Add(new Notification
        {
            UserId = session.HostUserId,
            Title = "Đã chốt danh sách phiên ghép sân",
            Content = $"Bạn đã chốt danh sách phiên ghép tại {venueInfo} {dateInfo}. Cổng thanh toán VNPAY đã mở (thời hạn 30 phút).",
            Type = "GHEP_SAN",
            ActionUrl = "ghep_san.html?tab=my-sessions",
            IsRead = false,
            CreatedAt = now
        });

        session.Status = "DU_NGUOI";
        session.Booking.HoldExpiresAt = deadline;
        await context.SaveChangesAsync(ct);

        var count = await RebuildMatchPaymentAllocationsAsync(id, ct);
        await tx.CommitAsync(ct);

        return new
        {
            success = true,
            message = "Đã chốt danh sách và mở cổng thanh toán VNPAY cho từng thành viên. Hạn thanh toán: 30 phút.",
            paymentDeadline = deadline.ToString("O"),
            members = count
        };
    }

    public async Task<int> RebuildMatchPaymentAllocationsAsync(int matchSessionId, CancellationToken ct = default)
    {
        var session = await context.MatchSessions
            .Include(m => m.Booking)
            .Include(m => m.Participants)
            .FirstOrDefaultAsync(m => m.Id == matchSessionId, ct);

        if (session?.Booking == null) return 0;

        var currentIds = session.Participants.Where(p => p.Status == "DA_DUYET").Select(p => p.UserId).Distinct().ToList();
        var playerIds = new[] { session.HostUserId }.Concat(currentIds).Distinct().ToList();
        if (playerIds.Count < 2)
            return 0;

        var startAt = session.Booking.UseDate.ToDateTime(TimeOnly.FromTimeSpan(session.Booking.StartTime));
        var now = DateTime.Now;
        var deadline = session.Booking.HoldExpiresAt ?? startAt.AddMinutes(-60);

        var total = session.Booking.TotalAmount;
        if (total <= 0m || total != decimal.Truncate(total)) return 0;

        // Clean up any unpaid allocations first
        var existingUnpaid = await context.MatchPaymentAllocations
            .Where(a => a.MatchSessionId == matchSessionId && a.Status != "DA_THANH_TOAN")
            .ToListAsync(ct);
        if (existingUnpaid.Count > 0)
        {
            context.MatchPaymentAllocations.RemoveRange(existingUnpaid);
        }

        var baseShare = Math.Floor(total / playerIds.Count);
        var remainder = total - (baseShare * playerIds.Count);
        var ordered = playerIds.OrderBy(x => x == session.HostUserId ? 0 : 1).ThenBy(x => x).ToList();
        for (var i = 0; i < ordered.Count; i++)
        {
            var share = baseShare + (i == 0 ? remainder : 0m);
            context.MatchPaymentAllocations.Add(new MatchPaymentAllocation
            {
                MatchSessionId = session.Id,
                BookingId = session.BookingId,
                UserId = ordered[i],
                Amount = share,
                Status = "CHUA_THANH_TOAN",
                PaymentDeadline = deadline,
                CreatedAt = now
            });
        }
        await context.SaveChangesAsync(ct);
        return ordered.Count;
    }

    public async Task<object> GetSessionPaymentsAsync(int id, CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId) throw new UnauthorizedException();
        var session = await context.MatchSessions.Include(m => m.Booking).AsNoTracking().FirstOrDefaultAsync(m => m.Id == id, ct);
        if (session is null) throw new NotFoundException("Phiên ghép không tồn tại.");
        var isHost = session.HostUserId == userId;
        var isLocked = session.Status is ("DU_NGUOI" or "CHO_THANH_TOAN");
        var now = DateTime.Now;
        var isParticipant = await context.MatchParticipants.AnyAsync(p => p.MatchSessionId == id && p.UserId == userId && p.Status == "DA_DUYET", ct);
        if (!isHost && !isParticipant) throw new ForbiddenException("Bạn không phải thành viên đã được duyệt của phiên này.");

        var allocations = await context.MatchPaymentAllocations.AsNoTracking().Include(a => a.User)
            .Where(a => a.MatchSessionId == id)
            .OrderBy(a => a.UserId == session.HostUserId ? 0 : 1).ThenBy(a => a.UserId)
            .Select(a => new
            {
                id = a.Id,
                userId = a.UserId,
                userName = a.User != null ? a.User.FullName : "Thành viên",
                amount = a.Amount,
                status = a.Status,
                paymentDeadline = a.PaymentDeadline.ToString("O"),
                isCurrentUser = a.UserId == userId,
                canPay = isLocked && a.UserId == userId && a.PaymentDeadline > now
                    && (a.Status == "CHUA_THANH_TOAN" || a.Status == "THAT_BAI" || a.Status == "DANG_THANH_TOAN")
            })
            .ToListAsync(ct);

        var allAllocations = await context.MatchPaymentAllocations.AsNoTracking()
            .Where(a => a.MatchSessionId == id)
            .ToListAsync(ct);
        var unpaidList = allAllocations.Where(a => a.Status != "DA_THANH_TOAN").ToList();
        var unpaidAmount = unpaidList.Sum(a => a.Amount);
        var canPayRemaining = isHost && isLocked && unpaidAmount > 0 && (session.Booking == null || session.Booking.HoldExpiresAt > now);

        return new
        {
            success = true,
            paymentProvider = "VNPAY",
            isLocked,
            sessionStatus = session.Status,
            totalAmount = session.Booking?.TotalAmount ?? 0m,
            unpaidAmount,
            canPayRemaining,
            data = allocations
        };
    }

    public async Task<object> PayRemainingAsync(int id, string? bankCode, string? frontendReturnUrl, CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId) throw new UnauthorizedException();
        var session = await context.MatchSessions.Include(m => m.Booking)
            .FirstOrDefaultAsync(m => m.Id == id, ct);
        if (session is null || session.Booking is null)
            throw new NotFoundException("Phiên ghép sân không tồn tại.");
        if (session.HostUserId != userId)
            throw new ForbiddenException("Chỉ người tạo phiên (Chủ kèo) mới có quyền đóng thay phần còn thiếu.");
        if (session.Status is not ("DU_NGUOI" or "CHO_THANH_TOAN"))
            throw new ConflictException("Phiên chưa chốt danh sách hoặc không trong giai đoạn thu tiền.");
        if (session.Booking.HoldExpiresAt.HasValue && session.Booking.HoldExpiresAt.Value <= DateTime.Now)
            throw new ConflictException("Thời hạn giữ chỗ của phiên ghép đã hết.");

        var unpaid = await context.MatchPaymentAllocations
            .Where(a => a.MatchSessionId == id && a.Status != "DA_THANH_TOAN")
            .ToListAsync(ct);
        if (unpaid.Count == 0)
            throw new ConflictException("Tất cả các thành viên đã thanh toán đủ; không còn khoản nào còn thiếu.");

        return await PaymentService.InitializePaymentAsync(new InitializePaymentRequest(
            MatchSessionId: id,
            BankCode: bankCode,
            FrontendReturnUrl: frontendReturnUrl
        ), ct);
    }

    public async Task<object> DeleteSessionAsync(int id, CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId) throw new UnauthorizedException();
        await using var tx = await context.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        await LockMatch(id, ct);
        var session = await context.MatchSessions.Include(m => m.Booking).ThenInclude(b => b!.Court).ThenInclude(c => c!.Facility).Include(m => m.Participants)
            .FirstOrDefaultAsync(m => m.Id == id, ct);
        if (session is null) throw new NotFoundException("Phiên ghép sân không tồn tại.");
        if (session.HostUserId != userId && !currentUser.Roles.Contains("ADMIN"))
            throw new ForbiddenException("Chỉ người tạo phiên mới có quyền giải tán.");
        if (session.Status is not ("MO" or "DU_NGUOI" or "CHO_THANH_TOAN"))
            throw new ConflictException("Chỉ hủy phiên còn mở hoặc đang thu tiền; không đổi lịch sử phiên đã kết thúc.", 51620);
        if (await context.Payments.AnyAsync(p => p.BookingId == session.BookingId &&
            (p.Status == "DANG_THANH_TOAN" || p.Status == "CHO_XAC_NHAN"), ct))
            throw new ConflictException("Phiên có giao dịch chưa đối soát; chưa thể giải phóng sân.", 51624);
        var anyPaid = await context.MatchPaymentAllocations.AnyAsync(a => a.MatchSessionId == id && a.Status == "DA_THANH_TOAN", ct);
        if (anyPaid) throw new ConflictException("Phiên ghép đã có thành viên thanh toán tiền. Hệ thống ghép sân không hỗ trợ hoàn tiền nên không thể giải tán phiên khi đã có người đóng tiền.", 51621);

        var now = DateTime.Now;
        var venueInfo = FormatVenueDetails(session.Booking);
        var dateInfo = FormatDateTimeDetails(session.Booking);

        var membersToNotify = session.Participants
            .Where(p => p.UserId != userId && p.Status is "DA_DUYET" or "CHO_DUYET")
            .Select(p => p.UserId)
            .Distinct()
            .ToList();

        foreach (var memberId in membersToNotify)
        {
            context.Notifications.Add(new Notification
            {
                UserId = memberId,
                Title = "Phiên ghép sân đã bị giải tán",
                Content = $"Chủ phòng đã giải tán phiên ghép sân tại {venueInfo} {dateInfo}.",
                Type = "GHEP_SAN",
                ActionUrl = "ghep_san.html?tab=my-requests",
                IsRead = false,
                CreatedAt = now
            });
        }

        session.Status = "DA_HUY";
        foreach (var p in session.Participants)
        {
            p.Status = "DA_HUY";
            p.ApprovedAt = now;
        }
        foreach (var a in await context.MatchPaymentAllocations.Where(a => a.MatchSessionId == id && a.Status == "CHUA_THANH_TOAN").ToListAsync(ct))
            a.Status = "DA_HUY";
        if (session.Booking is not null)
        {
            session.Booking.Status = "DA_HUY";
            session.Booking.HoldExpiresAt = null;
            session.Booking.CancellationReason = "Người tạo giải tán phiên ghép sân.";
        }
        await context.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return new { success = true, message = "Đã hủy phiên ghép và giải phóng lịch giữ sân." };
    }

    private static string FormatVenueDetails(Booking? booking)
    {
        if (booking?.Court == null) return "Sân cầu lông";
        var facilityName = booking.Court.Facility?.Name;
        var courtName = booking.Court.Name;
        return string.Join(" – ", new[] { facilityName, courtName }.Where(x => !string.IsNullOrWhiteSpace(x)));
    }

    private static string FormatDateTimeDetails(Booking? booking)
    {
        if (booking == null) return "";
        var dateStr = booking.UseDate.ToString("dd/MM/yyyy");
        var timeStr = $"{booking.StartTime:hh\\:mm} - {booking.EndTime:hh\\:mm}";
        return $"{dateStr} ({timeStr})";
    }

    private async Task<MatchSession?> LoadSession(int id, CancellationToken ct) => await context.MatchSessions
        .AsNoTracking().AsSplitQuery().Include(m => m.HostUser)
        .Include(m => m.Booking).ThenInclude(b => b!.Court).ThenInclude(c => c!.Facility).ThenInclude(f => f!.Area)
        .Include(m => m.Participants).ThenInclude(p => p.User)
        .FirstOrDefaultAsync(m => m.Id == id, ct);

    private async Task LockMatch(int id, CancellationToken ct)
    {
        if (context.Database.IsSqlServer())
        {
            var resource = $"BADMI-MATCH-{id}";
            await context.Database.ExecuteSqlInterpolatedAsync($@"
DECLARE @r int;
EXEC @r=sys.sp_getapplock @Resource={resource}, @LockMode=N'Exclusive', @LockOwner=N'Transaction', @LockTimeout=10000;
IF @r < 0 THROW 51622,N'Phiên ghép đang được xử lý, vui lòng thử lại.',1;", ct);
        }
    }

    private static object FormatSession(MatchSession m, int? currentUserId)
    {
        var activeParticipants = m.Participants.Where(p => p.Status == "DA_DUYET").ToList();
        var currentSlots = Math.Min((int)m.TotalSlots, 1 + activeParticipants.Count);
        var needed = Math.Max(0, m.TotalSlots - currentSlots);
        var isHost = currentUserId.HasValue && m.HostUserId == currentUserId.Value;
        var isApprovedMember = currentUserId.HasValue && activeParticipants.Any(p => p.UserId == currentUserId.Value);
        var canSeeContacts = isHost || isApprovedMember;
        var hostName = m.HostUser?.FullName ?? "Người chơi";
        var hostPhone = canSeeContacts ? m.HostUser?.PhoneNumber : null;
        var venueName = m.Booking?.Court?.Facility?.Name;
        var courtName = m.Booking?.Court?.Name;
        var areaName = m.Booking?.Court?.Facility?.Area?.Name;
        var fullVenue = string.Join(" – ", new[] { venueName, courtName, areaName }.Where(x => !string.IsNullOrWhiteSpace(x)));
        var useDate = m.Booking?.UseDate.ToString("yyyy-MM-dd");
        var startTime = m.Booking?.StartTime.ToString(@"hh\:mm");
        var endTime = m.Booking?.EndTime.ToString(@"hh\:mm");
        var estimated = m.Booking is null || m.TotalSlots == 0 ? (decimal?)null : Math.Round(m.Booking.TotalAmount / m.TotalSlots, 0, MidpointRounding.AwayFromZero);
        var members = new List<object>
        {
            new { id = m.HostUserId, name = hostName, phone = hostPhone, isHost = true, avatar = canSeeContacts ? m.HostUser?.AvatarUrl : null }
        };
        members.AddRange(activeParticipants.Where(p => p.User is not null).Select(p => (object)new
        {
            id = p.UserId, name = p.User!.FullName,
            phone = canSeeContacts ? p.User.PhoneNumber : null,
            isHost = false, avatar = p.User.AvatarUrl
        }));
        var myParticipant = currentUserId.HasValue ? m.Participants.FirstOrDefault(r => r.UserId == currentUserId.Value) : null;

        var status = m.Status;
        if (status == "MO" && m.Booking != null)
        {
            var startAt = m.Booking.UseDate.ToDateTime(TimeOnly.FromTimeSpan(m.Booking.StartTime));
            if (DateTime.Now >= startAt.AddMinutes(-60))
            {
                status = "DA_HUY";
            }
        }

        return new
        {
            id = m.Id, sessionId = m.Id,
            venue = string.IsNullOrWhiteSpace(fullVenue) ? "Thông tin sân đang cập nhật" : fullVenue,
            venueId = m.Booking?.Court?.FacilityId,
            venueName, courtName, areaName,
            date = useDate, matchDate = useDate,
            time = startTime is null || endTime is null ? null : $"{startTime} - {endTime}", startTime, endTime,
            totalSlots = (int)m.TotalSlots, minimumSlots = (int)m.MinimumSlots,
            neededSlots = needed, currentSlots,
            skillLevel = m.RequiredSkill, estimatedFee = estimated,
            totalAmount = m.Booking?.TotalAmount,
            description = m.Description,
            status,
            isHost, myRequestStatus = myParticipant?.Status,
            host = new { id = m.HostUserId, name = hostName, phone = hostPhone, avatar = canSeeContacts ? m.HostUser?.AvatarUrl : null },
            members,
            pendingRequestsCount = m.Participants.Count(r => r.Role == "THANH_VIEN" && r.Status == "CHO_DUYET"),
            acceptedRequestsCount = activeParticipants.Count,
            holdExpiresAt = m.Booking?.HoldExpiresAt?.ToString("O"),
            paymentStatus = (status == "DU_NGUOI" || status == "CHO_THANH_TOAN") ? "CHO_THANH_TOAN" : null
        };
    }

    private async Task CheckAndExpireOpenSessionsAsync(CancellationToken ct = default)
    {
        try
        {
            var now = DateTime.Now;
            var openSessions = await context.MatchSessions
                .Include(m => m.Booking).ThenInclude(b => b!.Court).ThenInclude(c => c!.Facility)
                .Include(m => m.Participants)
                .Where(m => m.Status == "MO" && m.Booking != null)
                .ToListAsync(ct);

            var expiredSessions = openSessions
                .Where(m => (m.Booking!.HoldExpiresAt.HasValue && m.Booking.HoldExpiresAt.Value <= now) ||
                            m.Booking.UseDate.ToDateTime(TimeOnly.FromTimeSpan(m.Booking.StartTime)).AddMinutes(-60) <= now)
                .ToList();

            if (expiredSessions.Count > 0)
            {
                foreach (var s in expiredSessions)
                {
                    s.Status = "DA_HUY";
                    var venueInfo = FormatVenueDetails(s.Booking);
                    var dateInfo = FormatDateTimeDetails(s.Booking);

                    if (s.Booking != null)
                    {
                        s.Booking.Status = "DA_HUY";
                        s.Booking.HoldExpiresAt = null;
                        s.Booking.CancellationReason = "Quá thời hạn hoàn thành phiên ghép (1 tiếng trước giờ đặt sân).";
                    }

                    context.Notifications.Add(new Notification
                    {
                        UserId = s.HostUserId,
                        Title = "Phiên ghép sân đã tự động bị hủy",
                        Content = $"Phiên ghép sân tại {venueInfo} {dateInfo} đã tự động bị hủy do quá thời hạn chốt phiên (1 tiếng 30 phút trước giờ chơi).",
                        Type = "GHEP_SAN",
                        ActionUrl = "ghep_san.html?tab=my-sessions",
                        IsRead = false,
                        CreatedAt = now
                    });

                    foreach (var p in s.Participants.Where(p => p.Status is "CHO_DUYET" or "DA_DUYET"))
                    {
                        p.Status = "DA_HUY";
                        p.ApprovedAt = now;

                        context.Notifications.Add(new Notification
                        {
                            UserId = p.UserId,
                            Title = "Phiên ghép sân đã tự động bị hủy",
                            Content = $"Phiên ghép sân tại {venueInfo} {dateInfo} đã tự động bị hủy do quá thời hạn chốt phiên.",
                            Type = "GHEP_SAN",
                            ActionUrl = "ghep_san.html?tab=my-requests",
                            IsRead = false,
                            CreatedAt = now
                        });
                    }
                }
                await context.SaveChangesAsync(ct);
            }
        }
        catch
        {
            // Non-blocking auto-cancel check
        }
    }

    private static string NormalizeAndValidatePhoneNumber(string rawPhone)
    {
        var phone = rawPhone.Trim();
        var normalized = System.Text.RegularExpressions.Regex.Replace(phone, @"[\s().-]", string.Empty);
        if (normalized.StartsWith("+84")) normalized = "0" + normalized[3..];
        else if (normalized.StartsWith("84") && normalized.Length == 11) normalized = "0" + normalized[2..];
        if (!System.Text.RegularExpressions.Regex.IsMatch(normalized, @"^0(3|5|7|8|9)[0-9]{8}$"))
            throw new ValidationException("Số điện thoại không hợp lệ. Bắt buộc gồm 10 chữ số (đầu số di động Việt Nam).");
        return normalized;
    }
}
