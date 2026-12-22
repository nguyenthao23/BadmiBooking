using BadmiBooking.Api.Data;
using BadmiBooking.Api.Domain.Entities;
using BadmiBooking.Api.Dtos;
using BadmiBooking.Api.Exceptions;
using BadmiBooking.Api.Repositories.Interfaces;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace BadmiBooking.Api.Repositories;

public sealed class PublicDataRepository(AppDbContext context) : IPublicDataRepository
{
    public async Task<IReadOnlyList<ReviewableBookingResponse>> GetReviewableBookingsAsync(int venueId, int userId, CancellationToken ct)
    {
        var candidates = await context.Bookings.AsNoTracking()
            .Include(b => b.Court)
            .Where(b => b.UserId == userId && b.Court != null && b.Court.FacilityId == venueId &&
                        b.Status == "DA_HOAN_THANH" && !context.Reviews.Any(r => r.BookingId == b.Id))
            .OrderByDescending(b => b.UseDate).ThenByDescending(b => b.StartTime)
            .Select(b => new { b.Id, b.UseDate, b.StartTime, b.EndTime, CourtName = b.Court!.Name, b.Code })
            .ToListAsync(ct);

        var now = DateTime.Now;
        var result = candidates
            .Where(b => b.UseDate.ToDateTime(TimeOnly.FromTimeSpan(b.EndTime)) <= now)
            .Select(b => new ReviewableBookingResponse(
                b.Id, b.Code ?? $"BB-{b.UseDate:yyyyMMdd}-{b.Id}", b.UseDate.ToString("yyyy-MM-dd"),
                b.StartTime.ToString(@"hh\:mm"), b.EndTime.ToString(@"hh\:mm"), b.CourtName)).ToList();
        return result;
    }

    public async Task<IReadOnlyList<IReadOnlyDictionary<string, object?>>> GetAreasAsync(CancellationToken ct)
    {
        var raw = await context.Areas
            .AsNoTracking()
            .Where(a => a.Status)
            .OrderBy(a => a.Name)
            .Select(a => new
            {
                a.Id,
                a.Name,
                VenueCount = a.Facilities.Count(f => f.ApprovalStatus == "DA_DUYET" && f.OperatingStatus == "HOAT_DONG")
            })
            .ToListAsync(ct);

        return raw
            .Select(a => (IReadOnlyDictionary<string, object?>)new Dictionary<string, object?>
            {
                ["id"] = a.Id,
                ["name"] = a.Name,
                ["venueCount"] = a.VenueCount,
                ["MaKhuVuc"] = a.Id,
                ["TenKhuVuc"] = a.Name
            })
            .ToList();
    }

    public async Task<(IReadOnlyList<IReadOnlyDictionary<string, object?>> Items, int Total)> GetVenuesAsync(
        int? areaId,
        string? keyword,
        int page,
        int pageSize,
        CancellationToken ct)
    {
        if (context.Database.IsSqlServer())
        {
            await context.Database.OpenConnectionAsync(ct);
            var connection = context.Database.GetDbConnection();
            await using var cmd = connection.CreateCommand();
            cmd.CommandText = "dbo.usp_XemDanhSachCoSoCongKhai";
            cmd.CommandType = System.Data.CommandType.StoredProcedure;
            cmd.CommandTimeout = 60;
            cmd.Parameters.Add(new SqlParameter("@MaKhuVuc", System.Data.SqlDbType.Int) { Value = (object?)areaId ?? DBNull.Value });
            cmd.Parameters.Add(new SqlParameter("@TuKhoa", System.Data.SqlDbType.NVarChar, 200) { Value = (object?)keyword?.Trim() ?? DBNull.Value });
            cmd.Parameters.Add(new SqlParameter("@Trang", System.Data.SqlDbType.Int) { Value = page });
            cmd.Parameters.Add(new SqlParameter("@KichThuocTrang", System.Data.SqlDbType.Int) { Value = pageSize });

            var spItems = new List<IReadOnlyDictionary<string, object?>>();
            var spTotal = 0;
            await using var reader = await cmd.ExecuteReaderAsync(ct);
            while (await reader.ReadAsync(ct))
            {
                if (spTotal == 0 && reader["TotalCount"] != DBNull.Value)
                {
                    spTotal = Convert.ToInt32(reader["TotalCount"]);
                }

                var venueId = Convert.ToInt32(reader["MaCoSo"]);
                var name = reader["TenCoSo"]?.ToString() ?? "";
                var address = reader["DiaChiChiTiet"]?.ToString();
                var phone = reader["SoDienThoai"]?.ToString();
                var desc = reader["MoTa"]?.ToString();
                var image = reader["HinhAnh"]?.ToString();
                var rowAreaId = reader["MaKhuVuc"] != DBNull.Value ? (int?)Convert.ToInt32(reader["MaKhuVuc"]) : null;
                var areaName = reader["TenKhuVuc"]?.ToString();
                var avgRating = reader["SoSaoTrungBinh"] != DBNull.Value ? (decimal?)Convert.ToDecimal(reader["SoSaoTrungBinh"]) : null;
                var reviewCount = reader["SoLuotDanhGia"] != DBNull.Value ? Convert.ToInt64(reader["SoLuotDanhGia"]) : 0L;
                var courtsCount = reader["SoSan"] != DBNull.Value ? Convert.ToInt32(reader["SoSan"]) : 0;
                var minPrice = reader["GiaThapNhat"] != DBNull.Value ? (decimal?)Convert.ToDecimal(reader["GiaThapNhat"]) : null;
                var maxPrice = reader["GiaCaoNhat"] != DBNull.Value ? (decimal?)Convert.ToDecimal(reader["GiaCaoNhat"]) : null;

                spItems.Add(new Dictionary<string, object?>
                {
                    ["id"] = venueId,
                    ["name"] = name,
                    ["address"] = address,
                    ["phoneNumber"] = phone,
                    ["description"] = desc,
                    ["imageUrl"] = image,
                    ["areaId"] = rowAreaId,
                    ["areaName"] = areaName,
                    ["priceMin"] = minPrice,
                    ["priceMax"] = maxPrice,
                    ["ratingAverage"] = avgRating,
                    ["totalReviews"] = reviewCount,
                    ["courtsCount"] = courtsCount,
                    ["amenities"] = new List<string>(),
                    ["operatingHours"] = null,

                    // Vietnamese legacy keys
                    ["MaCoSo"] = venueId,
                    ["TenCoSo"] = name,
                    ["DiaChiChiTiet"] = address,
                    ["SoDienThoai"] = phone,
                    ["MoTa"] = desc,
                    ["HinhAnh"] = image,
                    ["TenKhuVuc"] = areaName,
                    ["SoSaoTrungBinh"] = avgRating,
                    ["SoLuotDanhGia"] = reviewCount,
                    ["SoSan"] = courtsCount,
                    ["GiaThapNhat"] = minPrice
                });
            }
            return (spItems, spTotal);
        }

        var query = context.Facilities
            .AsNoTracking()
            .Include(f => f.Area)
            .Include(f => f.Courts)
            .Where(f => f.ApprovalStatus == "DA_DUYET" &&
                        f.OperatingStatus == "HOAT_DONG" &&
                        (f.Area == null || f.Area.Status));

        if (areaId.HasValue)
        {
            query = query.Where(f => f.AreaId == areaId.Value);
        }

        if (!string.IsNullOrWhiteSpace(keyword))
        {
            var trimmed = keyword.Trim();
            query = query.Where(f => f.Name.Contains(trimmed) || f.Address.Contains(trimmed));
        }

        var total = await query.CountAsync(ct);

        var facilities = await query
            .OrderBy(f => f.Name)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(f => new
            {
                f.Id,
                f.Name,
                f.Address,
                f.PhoneNumber,
                f.Description,
                f.ImageUrl,
                f.AreaId,
                AreaName = f.Area != null ? f.Area.Name : null,
                ActiveCourtsCount = f.Courts.Count(c => c.Status == "HOAT_DONG"),
                MinDayPrice = f.Courts.Where(c => c.Status == "HOAT_DONG").Select(c => (decimal?)c.DayPrice).Min(),
                MaxDayPrice = f.Courts.Where(c => c.Status == "HOAT_DONG").Select(c => (decimal?)c.NightPrice).Max()
            })
            .ToListAsync(ct);

        var facilityIds = facilities.Select(f => f.Id).ToList();

        var rawReviews = await context.Reviews
            .AsNoTracking()
            .Where(r => r.Booking != null &&
                        r.Booking.Court != null &&
                        facilityIds.Contains(r.Booking.Court.FacilityId) &&
                        r.Status == "HIEN_THI")
            .Select(r => new
            {
                FacilityId = r.Booking!.Court!.FacilityId,
                Rating = (double)r.Rating
            })
            .ToListAsync(ct);

        var reviewStats = rawReviews
            .GroupBy(r => r.FacilityId)
            .ToDictionary(
                g => g.Key,
                g => new
                {
                    FacilityId = g.Key,
                    AvgRating = Math.Round((decimal)g.Average(r => r.Rating), 1),
                    ReviewCount = (long)g.Count()
                });

        var items = new List<IReadOnlyDictionary<string, object?>>();

        foreach (var f in facilities)
        {
            reviewStats.TryGetValue(f.Id, out var stat);

            var actualAmenities = new List<string>();
            var minPrice = f.MinDayPrice;
            var maxPrice = f.MaxDayPrice;
            var avgRating = stat?.AvgRating;
            var reviewCount = stat?.ReviewCount ?? 0L;

            items.Add(new Dictionary<string, object?>
            {
                // camelCase keys
                ["id"] = f.Id,
                ["name"] = f.Name,
                ["address"] = f.Address,
                ["phoneNumber"] = f.PhoneNumber,
                ["description"] = f.Description,
                ["imageUrl"] = f.ImageUrl,
                ["areaId"] = f.AreaId,
                ["areaName"] = f.AreaName,
                ["priceMin"] = minPrice,
                ["priceMax"] = maxPrice,
                ["ratingAverage"] = avgRating,
                ["totalReviews"] = reviewCount,
                ["courtsCount"] = f.ActiveCourtsCount,
                ["amenities"] = actualAmenities,
                ["operatingHours"] = null,

                // Vietnamese legacy keys
                ["MaCoSo"] = f.Id,
                ["TenCoSo"] = f.Name,
                ["DiaChiChiTiet"] = f.Address,
                ["SoDienThoai"] = f.PhoneNumber,
                ["MoTa"] = f.Description,
                ["HinhAnh"] = f.ImageUrl,
                ["TenKhuVuc"] = f.AreaName,
                ["SoSaoTrungBinh"] = avgRating,
                ["SoLuotDanhGia"] = reviewCount,
                ["SoSan"] = f.ActiveCourtsCount,
                ["GiaThapNhat"] = minPrice
            });
        }

        return (items, total);
    }

    public async Task<IReadOnlyDictionary<string, object?>?> GetVenueByIdAsync(int venueId, CancellationToken ct)
    {
        var f = await context.Facilities
            .AsNoTracking()
            .Include(f => f.Area)
            .Include(f => f.Courts)
            .FirstOrDefaultAsync(f => f.Id == venueId &&
                                      f.ApprovalStatus == "DA_DUYET" &&
                                      f.OperatingStatus == "HOAT_DONG" &&
                                      (f.Area == null || f.Area.Status), ct);

        if (f is null) return null;

        var ratings = await context.Reviews
            .AsNoTracking()
            .Where(r => r.Booking != null &&
                        r.Booking.Court != null &&
                        r.Booking.Court.FacilityId == venueId &&
                        r.Status == "HIEN_THI")
            .Select(r => (double)r.Rating)
            .ToListAsync(ct);

        var reviewStat = ratings.Count > 0 ? new
        {
            AvgRating = Math.Round((decimal)ratings.Average(), 1),
            ReviewCount = (long)ratings.Count
        } : null;

        var amenities = new List<string>();

        var images = new List<string>();
        if (!string.IsNullOrWhiteSpace(f.ImageUrl))
        {
            images.Add(f.ImageUrl);
        }

        var activeCourts = f.Courts.Where(c => c.Status == "HOAT_DONG").ToList();
        var minPrice = activeCourts.Select(c => (decimal?)c.DayPrice).Min();
        var maxPrice = activeCourts.Select(c => (decimal?)c.NightPrice).Max();

        var standardCourts = activeCourts.Where(c => !((!string.IsNullOrWhiteSpace(c.CourtType) && c.CourtType.ToUpper().Contains("VIP")) || (!string.IsNullOrWhiteSpace(c.Name) && c.Name.ToUpper().Contains("VIP")))).ToList();
        var vipCourts = activeCourts.Where(c => (!string.IsNullOrWhiteSpace(c.CourtType) && c.CourtType.ToUpper().Contains("VIP")) || (!string.IsNullOrWhiteSpace(c.Name) && c.Name.ToUpper().Contains("VIP"))).ToList();

        var standardDayPrice = standardCourts.Count > 0 ? standardCourts.Min(c => c.DayPrice) : 80000m;
        var standardNightPrice = standardCourts.Count > 0 ? standardCourts.Min(c => c.NightPrice) : 120000m;
        var vipDayPrice = vipCourts.Count > 0 ? vipCourts.Min(c => c.DayPrice) : 120000m;
        var vipNightPrice = vipCourts.Count > 0 ? vipCourts.Min(c => c.NightPrice) : 160000m;
        var peakHour = f.PriceCutoffTime > TimeSpan.Zero ? f.PriceCutoffTime.ToString(@"hh\:mm") : "17:00";
        var cleanDesc = f.Description ?? string.Empty;

        var openTimes = await context.OperatingHours.AsNoTracking()
            .Where(h => h.FacilityId == venueId && !h.IsClosed)
            .Select(h => new { h.OpenTime, h.CloseTime })
            .ToListAsync(ct);
        var operatingHours = openTimes.Count == 0 ? null :
            $"{openTimes.Min(h => h.OpenTime):hh\\:mm} - {openTimes.Max(h => h.CloseTime):hh\\:mm}";

        return new Dictionary<string, object?>
        {
            // camelCase
            ["id"] = f.Id,
            ["name"] = f.Name,
            ["address"] = f.Address,
            ["phoneNumber"] = f.PhoneNumber,
            ["description"] = cleanDesc,
            ["imageUrl"] = f.ImageUrl,
            ["areaId"] = f.AreaId,
            ["areaName"] = f.Area?.Name,
            ["ratingAverage"] = reviewStat?.AvgRating,
            ["totalReviews"] = reviewStat?.ReviewCount ?? 0L,
            ["courtsCount"] = activeCourts.Count,
            ["priceMin"] = minPrice,
            ["priceMax"] = maxPrice,
            ["operatingHours"] = operatingHours,
            ["amenities"] = amenities,
            ["images"] = images,
            ["peakHourStart"] = peakHour,
            ["standardDayPrice"] = standardDayPrice,
            ["standardNightPrice"] = standardNightPrice,
            ["vipDayPrice"] = vipDayPrice,
            ["vipNightPrice"] = vipNightPrice,
            ["hasStandardCourts"] = standardCourts.Count > 0,
            ["hasVipCourts"] = vipCourts.Count > 0,

            // Vietnamese legacy
            ["MaCoSo"] = f.Id,
            ["TenCoSo"] = f.Name,
            ["DiaChiChiTiet"] = f.Address,
            ["SoDienThoai"] = f.PhoneNumber,
            ["MoTa"] = cleanDesc,
            ["HinhAnh"] = f.ImageUrl,
            ["MaKhuVuc"] = f.AreaId,
            ["TenKhuVuc"] = f.Area?.Name,
            ["SoSaoTrungBinh"] = reviewStat?.AvgRating,
            ["SoLuotDanhGia"] = reviewStat?.ReviewCount ?? 0L,
            ["SoSan"] = activeCourts.Count,
            ["GiaThapNhat"] = minPrice
        };
    }

    public async Task<IReadOnlyList<IReadOnlyDictionary<string, object?>>> GetCourtsByVenueAsync(int venueId, CancellationToken ct)
    {
        if (context.Database.IsSqlServer())
        {
            try
            {
                await context.Database.OpenConnectionAsync(ct);
                var connection = context.Database.GetDbConnection();
                await using var cmd = connection.CreateCommand();
                cmd.CommandText = "dbo.usp_XemSanCongKhaiCuaCoSo";
                cmd.CommandType = System.Data.CommandType.StoredProcedure;
                cmd.CommandTimeout = 60;
                cmd.Parameters.Add(new SqlParameter("@MaCoSo", System.Data.SqlDbType.Int) { Value = venueId });

                var list = new List<IReadOnlyDictionary<string, object?>>();
                await using var reader = await cmd.ExecuteReaderAsync(ct);
                while (await reader.ReadAsync(ct))
                {
                    var courtId = Convert.ToInt32(reader["MaSan"]);
                    var name = reader["TenSan"]?.ToString() ?? "";
                    var courtType = reader["LoaiSan"] != DBNull.Value ? reader["LoaiSan"].ToString() : (name.ToUpper().Contains("VIP") ? "VIP" : "TIEU_CHUAN");
                    var dayPrice = Convert.ToDecimal(reader["GiaBanNgay"]);
                    var nightPrice = Convert.ToDecimal(reader["GiaBuoiToi"]);
                    var status = reader["TrangThai"]?.ToString() ?? "HOAT_DONG";
                    var note = reader["GhiChu"] != DBNull.Value ? reader["GhiChu"].ToString() : null;

                    list.Add(new Dictionary<string, object?>
                    {
                        ["id"] = courtId,
                        ["name"] = name,
                        ["courtType"] = courtType,
                        ["courtId"] = courtId,
                        ["facilityId"] = venueId,
                        ["dayPrice"] = dayPrice,
                        ["nightPrice"] = nightPrice,
                        ["status"] = status,
                        ["note"] = note,

                        // Vietnamese legacy
                        ["MaSan"] = courtId,
                        ["MaCoSo"] = venueId,
                        ["TenSan"] = name,
                        ["LoaiSan"] = courtType,
                        ["GiaBanNgay"] = dayPrice,
                        ["GiaBuoiToi"] = nightPrice,
                        ["TrangThai"] = status,
                        ["GhiChu"] = note
                    });
                }
                return list;
            }
            catch (SqlException ex) when (ex.Number == 51521)
            {
                throw new ConflictException(ex.Message, 51521);
            }
        }

        var facilityExists = await context.Facilities
            .AsNoTracking()
            .AnyAsync(f => f.Id == venueId && f.ApprovalStatus == "DA_DUYET" && f.OperatingStatus == "HOAT_DONG", ct);

        if (!facilityExists)
            throw new ConflictException("Cơ sở không tồn tại hoặc không được công khai.", 51521);

        var rawCourts = await context.Courts
            .AsNoTracking()
            .Where(c => c.FacilityId == venueId && c.Status == "HOAT_DONG")
            .OrderBy(c => c.DisplayOrder)
            .ThenBy(c => c.Id)
            .Select(c => new
            {
                c.Id,
                c.FacilityId,
                c.Name,
                c.CourtType,
                c.DayPrice,
                c.NightPrice,
                c.Status,
                c.Note
            })
            .ToListAsync(ct);

        return rawCourts
            .Select(c => (IReadOnlyDictionary<string, object?>)new Dictionary<string, object?>
            {
                ["id"] = c.Id,
                ["name"] = c.Name,
                ["courtType"] = c.CourtType,
                ["courtId"] = c.Id,
                ["facilityId"] = c.FacilityId,
                ["dayPrice"] = c.DayPrice,
                ["nightPrice"] = c.NightPrice,
                ["status"] = c.Status,
                ["note"] = c.Note,

                // Vietnamese legacy
                ["MaSan"] = c.Id,
                ["MaCoSo"] = c.FacilityId,
                ["TenSan"] = c.Name,
                ["LoaiSan"] = c.CourtType,
                ["GiaBanNgay"] = c.DayPrice,
                ["GiaBuoiToi"] = c.NightPrice,
                ["TrangThai"] = c.Status,
                ["GhiChu"] = c.Note
            })
            .ToList();
    }

    public async Task<IReadOnlyList<IReadOnlyDictionary<string, object?>>> GetAllCourtsAsync(CancellationToken ct)
    {
        var rawCourts = await context.Courts
            .AsNoTracking()
            .Include(c => c.Facility)
            .Where(c => c.Status == "HOAT_DONG" && c.Facility != null &&
                        c.Facility.ApprovalStatus == "DA_DUYET" &&
                        c.Facility.OperatingStatus == "HOAT_DONG")
            .OrderBy(c => c.FacilityId)
            .ThenBy(c => c.DisplayOrder)
            .ThenBy(c => c.Id)
            .Select(c => new
            {
                c.Id,
                c.FacilityId,
                VenueName = c.Facility!.Name,
                c.Name,
                c.CourtType,
                c.DayPrice,
                c.NightPrice,
                c.Status,
                c.Note
            })
            .ToListAsync(ct);

        return rawCourts
            .Select(c => (IReadOnlyDictionary<string, object?>)new Dictionary<string, object?>
            {
                ["id"] = c.Id,
                ["name"] = c.Name,
                ["venueName"] = c.VenueName,
                ["courtType"] = c.CourtType,
                ["courtId"] = c.Id,
                ["facilityId"] = c.FacilityId,
                ["venueId"] = c.FacilityId,
                ["dayPrice"] = c.DayPrice,
                ["nightPrice"] = c.NightPrice,
                ["status"] = c.Status,
                ["note"] = c.Note,

                // Vietnamese legacy
                ["MaSan"] = c.Id,
                ["MaCoSo"] = c.FacilityId,
                ["TenSan"] = c.Name,
                ["TenCoSo"] = c.VenueName,
                ["LoaiSan"] = c.CourtType,
                ["GiaBanNgay"] = c.DayPrice,
                ["GiaBuoiToi"] = c.NightPrice,
                ["TrangThai"] = c.Status,
                ["GhiChu"] = c.Note
            })
            .ToList();
    }

    public async Task<IReadOnlyList<IReadOnlyDictionary<string, object?>>> GetCourtAvailabilityAsync(
        int courtId,
        DateOnly date,
        CancellationToken ct)
    {
        if (date < DateOnly.FromDateTime(DateTime.Today))
            throw new ConflictException("Ngày xem khung giờ không hợp lệ.", 51522);

        if (context.Database.IsSqlServer())
        {
            try
            {
                await context.Database.OpenConnectionAsync(ct);
                var connection = context.Database.GetDbConnection();
                await using var cmd = connection.CreateCommand();
                cmd.CommandText = "dbo.usp_XemKhungGioSanTrongNgay";
                cmd.CommandType = System.Data.CommandType.StoredProcedure;
                cmd.CommandTimeout = 60;
                cmd.Parameters.Add(new SqlParameter("@MaSan", System.Data.SqlDbType.Int) { Value = courtId });
                cmd.Parameters.Add(new SqlParameter("@Ngay", System.Data.SqlDbType.Date) { Value = date.ToDateTime(TimeOnly.MinValue) });

                var spSlots = new List<IReadOnlyDictionary<string, object?>>();
                await using var reader = await cmd.ExecuteReaderAsync(ct);
                while (await reader.ReadAsync(ct))
                {
                    var startT = reader["GioBatDau"] is TimeSpan st ? st.ToString(@"hh\:mm") : reader["GioBatDau"].ToString()!.Substring(0, 5);
                    var endT = reader["GioKetThuc"] is TimeSpan et ? et.ToString(@"hh\:mm") : reader["GioKetThuc"].ToString()!.Substring(0, 5);
                    var slotStatus = reader["TrangThaiSlot"].ToString()!;
                    var isAvail = slotStatus == "AVAILABLE";
                    var price = Convert.ToDecimal(reader["Gia"]);
                    var loaiGia = reader["LoaiGia"].ToString()!;

                    spSlots.Add(new Dictionary<string, object?>
                    {
                        ["time"] = startT,
                        ["startTime"] = startT,
                        ["endTime"] = endT,
                        ["isAvailable"] = isAvail,
                        ["status"] = slotStatus,
                        ["price"] = price,
                        ["GioBatDau"] = startT,
                        ["GioKetThuc"] = endT,
                        ["ConTrong"] = isAvail,
                        ["LoaiGia"] = loaiGia,
                        ["KhungGio"] = $"{startT} - {endT}",
                        ["TrangThai"] = isAvail ? "TRONG" : "DA_DAT",
                        ["Gia"] = price
                    });
                }
                return spSlots;
            }
            catch (SqlException ex) when (ex.Number is >= 51520 and <= 51529)
            {
                throw new ConflictException(ex.Message, ex.Number);
            }
        }

        var court = await context.Courts
            .AsNoTracking()
            .Include(c => c.Facility)
            .FirstOrDefaultAsync(c => c.Id == courtId &&
                                      c.Status == "HOAT_DONG" &&
                                      c.Facility != null &&
                                      c.Facility.ApprovalStatus == "DA_DUYET" &&
                                      c.Facility.OperatingStatus == "HOAT_DONG", ct);

        if (court is null || court.Facility is null)
            throw new ConflictException("Sân không tồn tại hoặc không được công khai.", 51523);

        var dayOfWeek = (byte)(((int)date.DayOfWeek == 0 ? 7 : (int)date.DayOfWeek));
        var opHour = await context.OperatingHours
            .AsNoTracking()
            .FirstOrDefaultAsync(h => h.FacilityId == court.FacilityId && h.DayOfWeek == dayOfWeek, ct);

        if (opHour is null || opHour.IsClosed)
            throw new ConflictException("Cơ sở đóng cửa vào ngày đã chọn.", 51524);

        var lockedSlots = await context.LockedSlots
            .AsNoTracking()
            .Where(k => k.CourtId == courtId && k.Date == date)
            .ToListAsync(ct);

        var nowLocal = DateTime.Now;
        var bookings = await context.Bookings
            .AsNoTracking()
            .Where(b => b.CourtId == courtId && b.UseDate == date &&
                (b.Status == "DA_XAC_NHAN" ||
                 (b.Status == "CHO_XAC_NHAN" && (b.PaymentStatus == "CHO_XAC_NHAN" || b.PaymentStatus == "DANG_THANH_TOAN" ||
                  b.PaymentStatus == "DA_THANH_TOAN" || b.PaymentStatus == "CHO_HOAN_TIEN" || b.HoldExpiresAt == null || b.HoldExpiresAt > nowLocal))))
            .ToListAsync(ct);

        var slots = new List<IReadOnlyDictionary<string, object?>>();

        var openTime = opHour.OpenTime;
        var closeTime = opHour.CloseTime;
        var slotDuration = TimeSpan.FromMinutes(30);

        var eveningCutoff = (court.Facility?.PriceCutoffTime > TimeSpan.Zero) ? court.Facility.PriceCutoffTime : new TimeSpan(17, 0, 0);
        var cutoffLabel = $"{eveningCutoff.Hours:D2}:{eveningCutoff.Minutes:D2}";

        for (var time = openTime; time + slotDuration <= closeTime; time += slotDuration)
        {
            var nextTime = time + slotDuration;
            var isTooSoon = date == DateOnly.FromDateTime(nowLocal) && time < nowLocal.TimeOfDay.Add(TimeSpan.FromMinutes(30));
            var isLocked = lockedSlots.Any(l => l.StartTime < nextTime && l.EndTime > time) || isTooSoon;
            var isBooked = bookings.Any(b => b.StartTime < nextTime && b.EndTime > time);

            var status = isLocked ? "LOCKED" : (isBooked ? "BOOKED" : "AVAILABLE");
            var isNight = time >= eveningCutoff;
            var price = isNight ? court.NightPrice : court.DayPrice;

            var timeStr = $"{time.Hours:D2}:{time.Minutes:D2}";
            var nextTimeStr = $"{nextTime.Hours:D2}:{nextTime.Minutes:D2}";

            slots.Add(new Dictionary<string, object?>
            {
                ["time"] = timeStr,
                ["startTime"] = timeStr,
                ["endTime"] = nextTimeStr,
                ["isAvailable"] = status == "AVAILABLE",
                ["status"] = status,
                ["price"] = price,
                ["GioBatDau"] = timeStr,
                ["GioKetThuc"] = nextTimeStr,
                ["ConTrong"] = status == "AVAILABLE",
                ["LoaiGia"] = isNight ? $"TOI_TU_{cutoffLabel}" : $"BAN_NGAY_TRUOC_{cutoffLabel}",
                // Legacy
                ["KhungGio"] = $"{timeStr} - {nextTimeStr}",
                ["TrangThai"] = status == "AVAILABLE" ? "TRONG" : "DA_DAT",
                ["Gia"] = price
            });
        }

        return slots;
    }

    public async Task<IReadOnlyList<IReadOnlyDictionary<string, object?>>> GetVenueReviewsAsync(int venueId, CancellationToken ct)
    {
        var rawReviews = await context.Reviews
            .AsNoTracking()
            .Where(r => r.Booking != null &&
                        r.Booking.Court != null &&
                        r.Booking.Court.FacilityId == venueId &&
                        r.Status == "HIEN_THI")
            .OrderByDescending(r => r.CreatedAt)
            .Select(r => new
            {
                r.Id,
                r.Rating,
                r.Comment,
                r.CreatedAt,
                UserName = r.User != null ? r.User.FullName : "Người dùng"
            })
            .ToListAsync(ct);

        return rawReviews
            .Select(r => (IReadOnlyDictionary<string, object?>)new Dictionary<string, object?>
            {
                ["id"] = r.Id,
                ["rating"] = (int)r.Rating,
                ["comment"] = r.Comment,
                ["createdAt"] = r.CreatedAt.ToString("O"),
                ["userName"] = r.UserName,
                // Legacy
                ["MaDanhGia"] = r.Id,
                ["SoSao"] = r.Rating,
                ["NoiDung"] = r.Comment,
                ["ThoiGian"] = r.CreatedAt,
                ["HoTen"] = r.UserName
            })
            .ToList();
    }

    public async Task<ReviewResponse> CreateReviewAsync(
        int venueId,
        int userId,
        int rating,
        string? comment,
        int? bookingId,
        CancellationToken ct)
    {
        if (rating is < 1 or > 5)
            throw new ValidationException("Số sao đánh giá phải từ 1 đến 5.");

        var trimmedComment = comment?.Trim();
        if (trimmedComment is { Length: > 1500 })
            throw new ValidationException("Nội dung đánh giá không được vượt quá 1500 ký tự.");

        var facilityExists = await context.Facilities.AnyAsync(f => f.Id == venueId, ct);
        if (!facilityExists)
            throw new NotFoundException("Cơ sở sân không tồn tại.");

        if (bookingId is null || bookingId <= 0)
            throw new ValidationException("Vui lòng chọn đơn đặt đã hoàn thành để đánh giá.");

        var booking = await context.Bookings.Include(b => b.Court)
            .FirstOrDefaultAsync(b => b.Id == bookingId.Value && b.UserId == userId, ct);
        if (booking is null)
            throw new ForbiddenException("Đơn đặt không tồn tại hoặc không thuộc tài khoản của bạn.");
        if (booking.Court?.FacilityId != venueId)
            throw new ValidationException("Đơn đặt không thuộc cơ sở đang được đánh giá.");
        if (booking.Status != "DA_HOAN_THANH" ||
            booking.UseDate.ToDateTime(TimeOnly.FromTimeSpan(booking.EndTime)) > DateTime.Now)
            throw new ValidationException("Chỉ có thể đánh giá sau khi đã sử dụng và hoàn thành lượt đặt sân.");
        if (await context.Reviews.AnyAsync(r => r.BookingId == bookingId.Value, ct))
            throw new ConflictException("Đơn đặt này đã được dùng để đánh giá.", 51530);

        var user = await context.UserAccounts.FindAsync([userId], ct);
        var review = new Review
        {
            BookingId = bookingId.Value,
            UserId = userId,
            Rating = (byte)rating,
            Comment = trimmedComment,
            Status = "HIEN_THI",
            IsVisible = true,
            CreatedAt = DateTime.Now
        };

        context.Reviews.Add(review);
        await context.SaveChangesAsync(ct);

        return new ReviewResponse(
            review.Id,
            review.Rating,
            review.Comment,
            user?.FullName ?? "Người chơi",
            review.CreatedAt);
    }
}
