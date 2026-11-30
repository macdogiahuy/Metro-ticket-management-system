-- Metro map support: line display colour and verified railway geometry.
-- No PostGIS dependency: geometry is stored as validated GeoJSON LineString so the
-- backend can return it directly to VietMap GL JS addSource/addLayer.
-- Station coordinates already live in metro.stations (migration 002).

ALTER TABLE metro.lines ADD COLUMN IF NOT EXISTS color varchar(16);

DO $map_color$
BEGIN
  ALTER TABLE metro.lines DROP CONSTRAINT IF EXISTS lines_color_check;
  ALTER TABLE metro.lines ADD CONSTRAINT lines_color_check
    CHECK (color IS NULL OR color ~ '^#[0-9A-Fa-f]{6}$');
END $map_color$;

CREATE TABLE IF NOT EXISTS metro.line_geometries (
    operator_id uuid NOT NULL,
    line_id uuid NOT NULL,
    direction smallint NOT NULL CHECK (direction IN (0, 1)),
    geometry jsonb NOT NULL CHECK (jsonb_typeof(geometry) = 'object'),
    source text NOT NULL DEFAULT 'VERIFIED_IMPORT'
        CHECK (source IN ('VERIFIED_IMPORT', 'MANUAL_VALIDATED')),
    notes text,
    updated_by_user_id text REFERENCES public."AspNetUsers" ("Id"),
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (operator_id, line_id, direction),
    FOREIGN KEY (operator_id, line_id) REFERENCES metro.lines (operator_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_line_geometries_line
    ON metro.line_geometries (operator_id, line_id);

-- Reuse the existing catalog revision namespace: geometry changes invalidate
-- cached /api/v1/metro/* overviews together with the rest of the catalog.
CREATE OR REPLACE FUNCTION metro.bump_operation_revision_for_geometry()
RETURNS trigger
LANGUAGE plpgsql
AS $map_revision$
BEGIN
    INSERT INTO metro.operation_revisions (operator_id, revision)
    VALUES (COALESCE(NEW.operator_id, OLD.operator_id), 1)
    ON CONFLICT (operator_id) DO UPDATE SET revision = metro.operation_revisions.revision + 1;
    RETURN NULL;
END $map_revision$;

DROP TRIGGER IF EXISTS trg_line_geometries_revision ON metro.line_geometries;
CREATE TRIGGER trg_line_geometries_revision
    AFTER INSERT OR UPDATE OR DELETE ON metro.line_geometries
    FOR EACH ROW EXECUTE FUNCTION metro.bump_operation_revision_for_geometry();
