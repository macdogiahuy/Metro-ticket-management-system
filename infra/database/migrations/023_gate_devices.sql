-- Registered gate inventory. Historical AFC events keep their original device_code.
CREATE TABLE metro.gate_devices (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    operator_id uuid NOT NULL REFERENCES metro.operators(id),
    station_id uuid NOT NULL,
    code varchar(80) NOT NULL,
    name varchar(160) NOT NULL,
    gate_action varchar(8) NOT NULL DEFAULT 'BOTH',
    status varchar(16) NOT NULL DEFAULT 'ACTIVE',
    is_simulated boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (operator_id, code),
    FOREIGN KEY (operator_id, station_id) REFERENCES metro.stations(operator_id, id),
    CHECK (code = btrim(code) AND length(code) > 0 AND code !~ '[[:cntrl:]]'),
    CHECK (length(btrim(name)) > 0),
    CHECK (gate_action IN ('ENTRY', 'EXIT', 'BOTH')),
    CHECK (status IN ('ACTIVE', 'DISABLED', 'MAINTENANCE'))
);
CREATE INDEX ix_gate_devices_station_active
    ON metro.gate_devices(operator_id, station_id, gate_action, code) WHERE status = 'ACTIVE';

COMMENT ON TABLE metro.gate_devices IS 'Gate inventory by operator and station; simulated devices must be explicitly marked.';
