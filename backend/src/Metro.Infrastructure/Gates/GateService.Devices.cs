using Metro.Application.Abstractions.Gates;

namespace Metro.Infrastructure.Gates;

public sealed partial class GateService
{
    public async Task<GateDeviceList> DevicesAsync(string actor, string? operatorCode, Guid stationId,
        string? action, CancellationToken ct)
    {
        if (stationId == Guid.Empty || action is not (null or "ENTRY" or "EXIT"))
            throw new GateException("INVALID_GATE_DEVICE_FILTER", 400);
        GateDeviceList? devices = null;
        var read = await Transaction(actor, operatorCode, Guid.NewGuid(), null, async s =>
        {
            if (await s.Scalar("SELECT EXISTS(SELECT 1 FROM metro.stations WHERE operator_id=@op AND id=@station)", ct,
                ("station", stationId)) is not true) throw new GateException("GATE_STATION_NOT_FOUND", 404);
            devices = new(await s.Rows<GateDevice>("""
                SELECT id AS "Id", station_id AS "StationId", code AS "Code", name AS "Name",
                    gate_action AS "GateAction", is_simulated AS "IsSimulated"
                FROM metro.gate_devices
                WHERE operator_id=@op AND station_id=@station AND status='ACTIVE'
                    AND (@action::text IS NULL OR gate_action IN ('BOTH', @action::text))
                ORDER BY code
                """, ct, ("station", stationId), ("action", action)));
            return new(Guid.Empty, "Deny", "DEVICE_LIST_ONLY", s.Now, []);
        }, ct);
        return read.Decision == "Pending" || devices is null
            ? throw new GateException("GATE_DEVICES_UNAVAILABLE", 503) : devices;
    }

    private static async Task RequireDevice(GateStore s, GateScanRequest request, CancellationToken ct)
    {
        // Keep the assignment/status stable until this scan commits. Replays are resolved before this check.
        var device = (await s.Rows<DeviceRegistration>("""
            SELECT station_id AS "StationId", status AS "Status", gate_action AS "GateAction"
            FROM metro.gate_devices WHERE operator_id=@op AND code=@device FOR SHARE
            """, ct, ("device", request.DeviceCode))).SingleOrDefault()
            ?? throw new GateException("GATE_DEVICE_NOT_FOUND", 404);
        if (device.StationId != request.StationId) throw new GateException("GATE_DEVICE_STATION_MISMATCH", 409);
        if (device.Status != "ACTIVE") throw new GateException("GATE_DEVICE_UNAVAILABLE", 409);
        if (device.GateAction != "BOTH" && device.GateAction != request.Action)
            throw new GateException("GATE_DEVICE_ACTION_MISMATCH", 409);
    }

    private sealed record DeviceRegistration(Guid StationId, string Status, string GateAction);
}
