-- Reference content published by the operator website: station amenities, exits and
-- images, city bus routes and their station links, and nearby points of interest.
-- These are read-only catalog data for the passenger app; they hold no passenger,
-- ticket or transaction records. All rows are operator-scoped so catalog caching and
-- access control stay consistent with metro.lines / metro.stations.

CREATE TABLE IF NOT EXISTS metro.amenity_types (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    operator_id uuid NOT NULL REFERENCES metro.operators (id),
    code varchar(50) NOT NULL,
    name text NOT NULL,
    sort_order smallint NOT NULL DEFAULT 0,
    status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'HIDDEN')),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (operator_id, id),
    UNIQUE (operator_id, code)
);

CREATE TABLE IF NOT EXISTS metro.station_amenities (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    operator_id uuid NOT NULL,
    station_id uuid NOT NULL,
    amenity_type_id uuid NOT NULL,
    is_available boolean NOT NULL,
    note text,
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (operator_id, id),
    UNIQUE (operator_id, station_id, amenity_type_id),
    FOREIGN KEY (operator_id, station_id) REFERENCES metro.stations (operator_id, id) ON DELETE CASCADE,
    FOREIGN KEY (operator_id, amenity_type_id) REFERENCES metro.amenity_types (operator_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS metro.station_exits (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    operator_id uuid NOT NULL,
    station_id uuid NOT NULL,
    exit_code varchar(10) NOT NULL,
    name text NOT NULL,
    sort_order smallint NOT NULL DEFAULT 0,
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (operator_id, id),
    UNIQUE (operator_id, station_id, exit_code),
    FOREIGN KEY (operator_id, station_id) REFERENCES metro.stations (operator_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS metro.station_images (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    operator_id uuid NOT NULL,
    station_id uuid NOT NULL,
    url text NOT NULL CHECK (url ~ '^https://'),
    alt_text text,
    sort_order smallint NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (operator_id, id),
    UNIQUE (operator_id, station_id, url),
    FOREIGN KEY (operator_id, station_id) REFERENCES metro.stations (operator_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS metro.bus_routes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    operator_id uuid NOT NULL REFERENCES metro.operators (id),
    code varchar(20) NOT NULL,
    name text NOT NULL,
    status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'RETIRED')),
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (operator_id, id),
    UNIQUE (operator_id, code)
);

CREATE TABLE IF NOT EXISTS metro.station_bus_routes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    operator_id uuid NOT NULL,
    station_id uuid NOT NULL,
    bus_route_id uuid NOT NULL,
    direction_note text,
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (operator_id, id),
    UNIQUE (operator_id, station_id, bus_route_id),
    FOREIGN KEY (operator_id, station_id) REFERENCES metro.stations (operator_id, id) ON DELETE CASCADE,
    FOREIGN KEY (operator_id, bus_route_id) REFERENCES metro.bus_routes (operator_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS metro.poi_categories (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    operator_id uuid NOT NULL REFERENCES metro.operators (id),
    code varchar(50) NOT NULL,
    name text NOT NULL,
    icon_url text CHECK (icon_url IS NULL OR icon_url ~ '^https://'),
    sort_order smallint NOT NULL DEFAULT 0,
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (operator_id, id),
    UNIQUE (operator_id, code)
);

CREATE TABLE IF NOT EXISTS metro.pois (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    operator_id uuid NOT NULL REFERENCES metro.operators (id),
    category_id uuid,
    slug varchar(120) NOT NULL CHECK (slug ~ '^[a-z0-9-]+$'),
    name text NOT NULL,
    address text,
    thumbnail_url text CHECK (thumbnail_url IS NULL OR thumbnail_url ~ '^https://'),
    opening_hours jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(opening_hours) = 'array'),
    status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'HIDDEN')),
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (operator_id, id),
    UNIQUE (operator_id, slug),
    FOREIGN KEY (operator_id, category_id) REFERENCES metro.poi_categories (operator_id, id)
);

CREATE TABLE IF NOT EXISTS metro.station_pois (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    operator_id uuid NOT NULL,
    station_id uuid NOT NULL,
    poi_id uuid NOT NULL,
    sort_order smallint NOT NULL DEFAULT 0,
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (operator_id, id),
    UNIQUE (operator_id, station_id, poi_id),
    FOREIGN KEY (operator_id, station_id) REFERENCES metro.stations (operator_id, id) ON DELETE CASCADE,
    FOREIGN KEY (operator_id, poi_id) REFERENCES metro.pois (operator_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_station_amenities_station
    ON metro.station_amenities (operator_id, station_id);
CREATE INDEX IF NOT EXISTS ix_station_exits_station
    ON metro.station_exits (operator_id, station_id);
CREATE INDEX IF NOT EXISTS ix_station_images_station
    ON metro.station_images (operator_id, station_id, sort_order);
CREATE INDEX IF NOT EXISTS ix_station_bus_routes_route
    ON metro.station_bus_routes (operator_id, bus_route_id);
CREATE INDEX IF NOT EXISTS ix_pois_category
    ON metro.pois (operator_id, category_id);
CREATE INDEX IF NOT EXISTS ix_station_pois_poi
    ON metro.station_pois (operator_id, poi_id);

-- Reference content changes are catalog changes: bump the same revision consumed by
-- /api/v1/metro/* so cached station and map overviews are rebuilt.
CREATE OR REPLACE FUNCTION metro.bump_operation_revision_for_content()
RETURNS trigger
LANGUAGE plpgsql
AS $content_revision$
DECLARE
    target_operator uuid := COALESCE(NEW.operator_id, OLD.operator_id);
BEGIN
    INSERT INTO metro.operation_revisions (operator_id, revision)
    VALUES (target_operator, 1)
    ON CONFLICT (operator_id) DO UPDATE SET revision = metro.operation_revisions.revision + 1;
    RETURN NULL;
END $content_revision$;

DO $content_triggers$
DECLARE
    target text;
BEGIN
    FOREACH target IN ARRAY ARRAY[
        'amenity_types', 'station_amenities', 'station_exits', 'station_images',
        'bus_routes', 'station_bus_routes', 'poi_categories', 'pois', 'station_pois'
    ] LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trg_%s_revision ON metro.%I', target, target);
        EXECUTE format(
            'CREATE TRIGGER trg_%s_revision AFTER INSERT OR UPDATE OR DELETE ON metro.%I '
            'FOR EACH ROW EXECUTE FUNCTION metro.bump_operation_revision_for_content()',
            target, target);
    END LOOP;
END $content_triggers$;
