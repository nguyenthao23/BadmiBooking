using BadmiBooking.Api.Data;
using BadmiBooking.Api.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace BadmiBooking.Api.Infrastructure;

/// <summary>Runs existing SQL expiry/completion rules independently of browser activity.</summary>
public sealed class BookingLifecycleHostedService(
    IServiceScopeFactory scopeFactory,
    ILogger<BookingLifecycleHostedService> logger) : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromMinutes(1);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Run once shortly after application start, then once per minute.
        await Task.Delay(TimeSpan.FromSeconds(5), stoppingToken);
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await using var scope = scopeFactory.CreateAsyncScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                db.Database.SetCommandTimeout(TimeSpan.FromSeconds(120));
                if (db.Database.IsSqlServer())
                {
                    await db.Database.ExecuteSqlRawAsync("EXEC dbo.usp_CapNhatLichDaHoanThanh;", stoppingToken);
                    await db.Database.ExecuteSqlRawAsync("EXEC dbo.usp_CapNhatPhienGhepHetHan;", stoppingToken);
                    await db.Database.ExecuteSqlRawAsync("EXEC dbo.usp_GiaiPhongGiuChoQuaHan;", stoppingToken);
                }

                // Fallback auto-cancellation for match sessions past 1h cutoff
                var now = DateTime.Now;
                var openSessions = await db.MatchSessions
                    .Include(m => m.Booking)
                    .Include(m => m.Participants)
                    .Where(m => m.Status == "MO" && m.Booking != null)
                    .ToListAsync(stoppingToken);

                var expiredSessions = openSessions
                    .Where(m => (m.Booking!.HoldExpiresAt.HasValue && m.Booking.HoldExpiresAt.Value <= now) ||
                                m.Booking.UseDate.ToDateTime(TimeOnly.FromTimeSpan(m.Booking.StartTime)).AddMinutes(-60) <= now)
                    .ToList();

                if (expiredSessions.Count > 0)
                {
                    foreach (var s in expiredSessions)
                    {
                        s.Status = "DA_HUY";
                        if (s.Booking != null)
                        {
                            s.Booking.Status = "DA_HUY";
                            s.Booking.HoldExpiresAt = null;
                            s.Booking.CancellationReason = "Quá thời hạn hoàn thành phiên ghép (1 tiếng trước giờ đặt sân).";
                        }
                        foreach (var p in s.Participants.Where(p => p.Status is "CHO_DUYET" or "DA_DUYET"))
                        {
                            p.Status = "DA_HUY";
                            p.ApprovedAt = now;
                        }
                    }
                    await db.SaveChangesAsync(stoppingToken);
                }

                // Tự động duyệt các đơn đặt sân đã thanh toán sau 20 phút chủ sân không thao tác
                var autoApproveBookings = await db.Bookings
                    .Include(b => b.Court)
                    .Where(b => b.Status == "CHO_XAC_NHAN" && b.PaymentStatus == "DA_THANH_TOAN" &&
                                b.OwnerConfirmationExpiresAt.HasValue && b.OwnerConfirmationExpiresAt.Value <= now)
                    .ToListAsync(stoppingToken);

                if (autoApproveBookings.Count > 0)
                {
                    foreach (var b in autoApproveBookings)
                    {
                        b.Status = "DA_XAC_NHAN";
                        b.OwnerConfirmationExpiresAt = null;
                        db.BookingStatusHistories.Add(new BookingStatusHistory
                        {
                            BookingId = b.Id,
                            PreviousStatus = "CHO_XAC_NHAN",
                            NewStatus = "DA_XAC_NHAN",
                            Reason = "Hệ thống tự động duyệt đơn sau 20 phút chủ sân không thao tác.",
                            ChangedAt = now
                        });

                        if (b.UserId.HasValue)
                        {
                            db.Notifications.Add(new Notification
                            {
                                UserId = b.UserId.Value,
                                Title = "Đơn đặt sân đã được tự động duyệt!",
                                Content = $"Đơn đặt sân {b.Code ?? $"#{b.Id}"} tại {b.Court?.Name ?? "sân"} đã được hệ thống tự động xác nhận sau 20 phút.",
                                Type = "DAT_SAN",
                                CreatedAt = now
                            });
                        }

                        var matchSessions = await db.MatchSessions
                            .Include(m => m.Participants)
                            .Where(m => m.BookingId == b.Id && m.Status != "DA_HUY" && m.Status != "HET_HAN")
                            .ToListAsync(stoppingToken);
                        foreach (var ms in matchSessions)
                        {
                            ms.Status = "DA_XAC_NHAN";
                            var participantUserIds = ms.Participants
                                .Where(p => p.Status == "DA_DUYET")
                                .Select(p => p.UserId)
                                .Concat(new[] { ms.HostUserId })
                                .Distinct()
                                .ToList();
                            foreach (var uid in participantUserIds)
                            {
                                db.Notifications.Add(new Notification
                                {
                                    UserId = uid,
                                    Title = "Phiên ghép sân đã được tự động duyệt!",
                                    Content = $"Phiên ghép sân tại {b.Court?.Name ?? "sân"} đã được hệ thống tự động duyệt sau 20 phút. Sẵn sàng thi đấu!",
                                    Type = "GHEP_SAN",
                                    ActionUrl = "ghep_san.html?tab=my-sessions",
                                    CreatedAt = now
                                });
                            }
                        }
                    }
                    await db.SaveChangesAsync(stoppingToken);
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                // Keep the API alive if the procedure has not yet been applied to this database.
                logger.LogError(ex, "Không thể chạy tác vụ vòng đời lịch đặt. Kiểm tra thủ tục dbo.usp_CapNhatLichDaHoanThanh trong BadmiBook.");
            }

            try { await Task.Delay(Interval, stoppingToken); }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
        }
    }
}
