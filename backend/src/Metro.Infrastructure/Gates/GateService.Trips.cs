using Metro.Application.Abstractions.Gates;

namespace Metro.Infrastructure.Gates;

public sealed partial class GateService
{
    public async Task<GateBoardingTripList> BoardingTripsAsync(string actor, string? operatorCode, Guid stationId, CancellationToken ct)
    {
        if (stationId == Guid.Empty) throw new GateException("INVALID_GATE_TRIP_FILTER", 400);
        GateBoardingTripList? trips = null;
        var read = await Transaction(actor, operatorCode, Guid.NewGuid(), null, async s =>
        {
            if (await s.Scalar("SELECT EXISTS(SELECT 1 FROM metro.stations WHERE operator_id=@op AND id=@station)", ct,
                ("station", stationId)) is not true) throw new GateException("GATE_STATION_NOT_FOUND", 404);
            trips = new(await s.Rows<GateBoardingTrip>("""
                SELECT p.id AS "Id", st.id AS "StationId", p.trip_code AS "TripCode", l.code AS "LineCode", p.direction AS "Direction",
                    origin.planned_departure_at AS "PlannedDepartureAt", destination.name AS "DestinationStationName",
                    COALESCE(load.load_status,'NO_DATA') AS "LoadStatus", (a.source='SIMULATION') AS "IsSimulated"
                FROM metro.planned_trips p
                JOIN metro.lines l ON l.operator_id=p.operator_id AND l.id=p.line_id AND l.status='ACTIVE'
                JOIN metro.schedule_versions sv ON sv.operator_id=p.operator_id AND sv.id=p.schedule_version_id
                JOIN metro.service_calendars cal ON cal.operator_id=sv.operator_id AND cal.id=sv.service_calendar_id
                JOIN metro.stations st ON st.operator_id=p.operator_id AND st.id=@station AND st.status='ACTIVE'
                JOIN metro.planned_stop_times origin ON origin.operator_id=p.operator_id AND origin.planned_trip_id=p.id AND origin.station_id=st.id
                JOIN metro.actual_trips a ON a.operator_id=p.operator_id AND a.planned_trip_id=p.id
                JOIN metro.actual_stop_times z ON z.operator_id=a.operator_id AND z.actual_trip_id=a.id AND z.station_id=st.id
                JOIN LATERAL (
                    SELECT ds.name FROM metro.planned_stop_times ds_time
                    JOIN metro.stations ds ON ds.operator_id=ds_time.operator_id AND ds.id=ds_time.station_id
                    WHERE ds_time.operator_id=p.operator_id AND ds_time.planned_trip_id=p.id AND ds_time.sequence_no>origin.sequence_no
                    ORDER BY ds_time.sequence_no DESC LIMIT 1
                ) destination ON true
                LEFT JOIN metro.v_trip_load_status load ON load.operator_id=p.operator_id AND load.planned_trip_id=p.id
                WHERE p.operator_id=@op AND p.boarding_station_id=st.id AND p.boarding_status='OPEN'
                    AND p.service_date=(@now AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
                    AND p.status IN ('READY','IN_SERVICE','DELAYED') AND a.status IN ('READY','IN_SERVICE','DELAYED')
                    AND sv.status='PUBLISHED' AND cal.status='PUBLISHED'
                    AND sv.effective_from<=@now AND (sv.effective_to IS NULL OR sv.effective_to>@now)
                    AND cal.effective_from<=p.service_date AND (cal.effective_to IS NULL OR cal.effective_to>=p.service_date)
                    AND z.actual_arrival_at<=@now AND z.actual_departure_at IS NULL
                    AND NOT EXISTS (SELECT 1 FROM metro.actual_stop_times later
                        WHERE later.operator_id=a.operator_id AND later.actual_trip_id=a.id
                            AND later.sequence_no>z.sequence_no AND later.actual_arrival_at<=@now)
                ORDER BY origin.planned_departure_at, p.trip_code
                """, ct, ("station", stationId)));
            return new(Guid.Empty, "Deny", "TRIP_LIST_ONLY", s.Now, []);
        }, ct);
        return read.Decision == "Pending" || trips is null
            ? throw new GateException("GATE_TRIPS_UNAVAILABLE", 503) : trips;
    }
}
