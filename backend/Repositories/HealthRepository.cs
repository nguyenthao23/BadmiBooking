using BadmiBooking.Api.Data;
using BadmiBooking.Api.Exceptions;
using BadmiBooking.Api.Repositories.Interfaces;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;

namespace BadmiBooking.Api.Repositories;

public sealed class HealthRepository(AppDbContext context, ILogger<HealthRepository> logger) : IHealthRepository
{
    public Task<string?> GetDatabaseNameAsync(CancellationToken ct) => CheckAsync(false, ct);
    public Task<string?> GetReadyDatabaseNameAsync(CancellationToken ct) => CheckAsync(true, ct);

    private async Task<string?> CheckAsync(bool checkSchema, CancellationToken ct)
    {
        // Configuration/model errors stay 500; they must not masquerade as DB outages.
        var settings = new SqlConnectionStringBuilder(context.Database.GetConnectionString());
        settings.ConnectTimeout = 5;
        settings.ConnectRetryCount = 0;
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(5));
        try
        {
            await using var connection = new SqlConnection(settings.ConnectionString);
            await connection.OpenAsync(timeout.Token);
            await using var command = connection.CreateCommand();
            command.CommandTimeout = 5;
            command.CommandText = "SELECT DB_NAME();";
            var database = Convert.ToString(await command.ExecuteScalarAsync(timeout.Token));
            if (!string.Equals(database, settings.InitialCatalog, StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("Health probe connected to a different database than configured.");
            if (checkSchema)
            {
                command.CommandText = """
                    SELECT s.name + '.' + t.name + '.' + c.name
                    FROM sys.tables t JOIN sys.schemas s ON s.schema_id=t.schema_id
                    JOIN sys.columns c ON c.object_id=t.object_id
                    UNION ALL SELECT s.name + '.' + p.name
                    FROM sys.procedures p JOIN sys.schemas s ON s.schema_id=p.schema_id
                    UNION ALL SELECT s.name + '.' + tr.name
                    FROM sys.triggers tr JOIN sys.objects o ON o.object_id=tr.parent_id
                    JOIN sys.schemas s ON s.schema_id=o.schema_id WHERE tr.is_disabled=0
                    UNION ALL SELECT 'dbo.LICH_DAT.ChiTietGiaJSON:nvarchar(max)'
                    FROM sys.columns WHERE object_id=OBJECT_ID('dbo.LICH_DAT') AND name='ChiTietGiaJSON'
                        AND system_type_id=231 AND max_length=-1;
                    """;
                var actual = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                await using var reader = await command.ExecuteReaderAsync(timeout.Token);
                while (await reader.ReadAsync(timeout.Token)) actual.Add(reader.GetString(0));
                var expected = context.Model.GetEntityTypes().Where(e => e.GetTableName() != null)
                    .SelectMany(e =>
                    {
                        var table = StoreObjectIdentifier.Table(e.GetTableName()!, e.GetSchema());
                        return e.GetProperties().Select(p => $"{e.GetSchema() ?? "dbo"}.{e.GetTableName()}.{p.GetColumnName(table)}");
                    })
                    .Concat(new[] { "dbo.usp_CapNhatLichDaHoanThanh", "dbo.usp_CapNhatPhienGhepHetHan", "dbo.usp_GiaiPhongGiuChoQuaHan",
                        "dbo.LICH_DAT.ChiTietGiaJSON:nvarchar(max)", "dbo.trg_LICH_DAT_LichSuTrangThai",
                        "dbo.trg_THANH_TOAN_DongBoTrangThaiLich",
                        "dbo.trg_PHIEN_GHEP_SAN_KiemTraNguoiTao", "dbo.trg_THAM_GIA_GHEP_SAN_KiemTraDieuKienVaSucChua",
                        "dbo.trg_DANH_GIA_KiemTraNguoiDatVaHoanThanh", "dbo.trg_CO_SO_SAN_NganThemTrungChuMoi" });
                var missing = expected.Distinct(StringComparer.OrdinalIgnoreCase).Except(actual, StringComparer.OrdinalIgnoreCase).ToArray();
                if (missing.Length > 0)
                {
                    logger.LogError("Database schema incompatible. Missing objects: {MissingObjects}", string.Join(", ", missing));
                    throw new DatabaseUnavailableException("Kết nối DB thành công nhưng schema/thủ tục chưa đủ cho source hiện tại. Xem log và hướng dẫn SQL; không chạy seed lại.", "DB_SCHEMA_INCOMPATIBLE");
                }
            }
            return database;
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            logger.LogWarning("SQL health probe exceeded 5 seconds. Server={Server}; Database={Database}", settings.DataSource, settings.InitialCatalog);
            throw new DatabaseUnavailableException(code: "DB_TIMEOUT");
        }
        catch (SqlException ex)
        {
            var code = SqlHealthFailure.CodeFor(ex.Number);
            logger.LogError("SQL health probe failed. Server={Server}; Database={Database}; Code={Code}; SqlErrorNumber={SqlErrorNumber}; ClientConnectionId={ClientConnectionId}",
                settings.DataSource, settings.InitialCatalog, code, ex.Number, ex.ClientConnectionId);
            throw new DatabaseUnavailableException(code: code, sqlErrorNumber: ex.Number);
        }
    }
}

public static class SqlHealthFailure
{
    public static string CodeFor(int number) => number switch
    {
        18456 or 18452 => "DB_AUTHENTICATION_FAILED",
        4060 or 916 => "DB_NOT_ACCESSIBLE",
        -2 => "DB_TIMEOUT",
        20 or 26 or 40 or 53 or 64 or 233 or 258 or 10060 or 10061 or 11001 or -1 => "DB_CONNECTION_FAILED",
        _ => "DB_SQL_ERROR"
    };
}
