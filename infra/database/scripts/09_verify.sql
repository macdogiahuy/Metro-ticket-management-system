\set ON_ERROR_STOP on
SET search_path = metro, public, pg_catalog;

DO $verify$
DECLARE
    v_missing text;
BEGIN
    IF current_setting('server_version_num')::integer < 170000 THEN
        RAISE EXCEPTION 'PostgreSQL 17 or newer is required';
    END IF;
    IF current_setting('server_encoding') <> 'UTF8' THEN
        RAISE EXCEPTION 'UTF8 server encoding is required';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM metro.schema_migrations WHERE version = 12) THEN
        RAISE EXCEPTION 'Migration 012 is not installed';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM metro.schema_migrations WHERE version = 19)
       OR (SELECT count(*) FROM information_schema.columns
           WHERE table_schema='metro' AND table_name='profile_eligibility_requests'
             AND column_name IN ('deleted_at','verification_source')) <> 2 THEN
        RAISE EXCEPTION 'Missing CCCD/profile verification migration 019';
    END IF;

    IF to_regclass('metro.ticket_issuance_jobs') IS NULL OR to_regclass('metro.ticket_issue_requests') IS NULL THEN
        RAISE EXCEPTION 'Missing BE-09 durable issuance tables';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM metro.schema_migrations WHERE version = 13)
       OR to_regclass('metro.booking_requests') IS NULL THEN
        RAISE EXCEPTION 'Missing BE-07 booking migration 013';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM metro.schema_migrations WHERE version=14 AND name='014_service_operations.sql')
       OR to_regclass('metro.operations_requests') IS NULL OR to_regclass('metro.operation_revisions') IS NULL
       OR to_regclass('metro.service_disruptions') IS NULL THEN
        RAISE EXCEPTION 'Missing BE-14 service operations migration 014';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM metro.schema_migrations WHERE version=15 AND name='015_gate_validation.sql')
       OR to_regclass('metro.gate_requests') IS NULL OR to_regclass('metro.gate_changes') IS NULL
       OR to_regclass('metro.gate_resolutions') IS NULL OR to_regclass('metro.gate_undo_authorizations') IS NULL THEN
        RAISE EXCEPTION 'Missing BE-10 gate migration 015';
    END IF;
    IF NOT EXISTS(SELECT 1 FROM metro.schema_migrations WHERE version=16 AND name='016_gate_qr_support.sql')
       OR to_regclass('metro.gate_qr_intents') IS NULL OR to_regclass('metro.gate_qr_verifications') IS NULL
       OR to_regclass('metro.gate_email_outbox') IS NULL THEN
        RAISE EXCEPTION 'Missing BE-10 QR support migration 016';
    END IF;
    IF NOT EXISTS(SELECT 1 FROM metro.schema_migrations WHERE version=17 AND name='017_gate_support_review.sql') THEN
        RAISE EXCEPTION 'Missing BE-10 support review migration 017';
    END IF;
    IF NOT EXISTS(SELECT 1 FROM metro.schema_migrations WHERE version=20 AND name='020_reference_content.sql')
       OR (SELECT count(*) FROM information_schema.tables WHERE table_schema='metro' AND table_name IN (
            'amenity_types','station_amenities','station_exits','station_images',
            'bus_routes','station_bus_routes','poi_categories','pois','station_pois')) <> 9 THEN
        RAISE EXCEPTION 'Missing published reference content migration 020';
    END IF;
    IF (SELECT count(*) FROM information_schema.columns WHERE table_schema='metro' AND table_name='payments'
        AND column_name IN ('attempt_number','checkout_url')) <> 2
       OR to_regclass('metro.uq_booking_payment_attempt') IS NULL THEN
        RAISE EXCEPTION 'Missing BE-07 immutable payment attempt metadata';
    END IF;

    SELECT string_agg(name, ', ') INTO v_missing
    FROM (VALUES
        ('hold_trip_capacity'), ('confirm_capacity_hold'), ('release_capacity_hold'),
        ('expire_capacity_holds'), ('confirm_payment_and_issue_tickets'),
        ('cancel_unpaid_order'), ('revoke_unused_ticket'),
        ('issue_free_order'), ('apply_ticket_change'),
        ('confirm_accessibility_request'), ('release_accessibility_capacity'),
        ('mark_overdue_lost_items'), ('validate_load_profile'),
        ('enforce_single_passenger_item')
    ) required(name)
    WHERE to_regprocedure('metro.' || name || CASE name
        WHEN 'hold_trip_capacity' THEN '(uuid,uuid,character varying,timestamp with time zone)'
        WHEN 'confirm_capacity_hold' THEN '(uuid,uuid)'
        WHEN 'release_capacity_hold' THEN '(uuid,uuid,text,text)'
        WHEN 'expire_capacity_holds' THEN '(integer)'
        WHEN 'confirm_payment_and_issue_tickets' THEN '(uuid,uuid,text,character varying,character,bigint,character,boolean)'
        WHEN 'cancel_unpaid_order' THEN '(uuid,uuid,text,text)'
        WHEN 'revoke_unused_ticket' THEN '(uuid,uuid,text)'
        WHEN 'issue_free_order' THEN '(uuid,uuid,text,text)'
        WHEN 'apply_ticket_change' THEN '(uuid,uuid,text)'
        WHEN 'confirm_accessibility_request' THEN '(uuid,uuid,text)'
        WHEN 'release_accessibility_capacity' THEN '(uuid,uuid)'
        WHEN 'mark_overdue_lost_items' THEN '(uuid,integer)'
        WHEN 'validate_load_profile' THEN '(uuid,uuid)'
        WHEN 'enforce_single_passenger_item' THEN '()'
    END) IS NULL;
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Missing transactional functions: %', v_missing;
    END IF;

    SELECT string_agg(name, ', ') INTO v_missing
    FROM (VALUES
        ('trip_suggestions'), ('order_versions'), ('purchase_consents'),
        ('guardian_links'), ('load_observations'), ('trip_eta_updates'),
        ('ticket_change_requests'), ('lost_reports'), ('found_items'),
        ('profile_eligibility_requests'),
        ('profile_eligibility_attachments'), ('profile_eligibility_decisions'),
        ('profile_eligibility_purge_queue'),
        ('lost_item_claims'), ('lost_item_handovers'),
        ('station_support_capacities'), ('accessibility_requests'),
        ('accessibility_request_events'), ('data_quality_days'),
        ('notification_deliveries')
    ) required(name)
    WHERE to_regclass('metro.' || name) IS NULL;
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Missing SRS v1.2 tables: %', v_missing;
    END IF;

    SELECT string_agg(name, ', ') INTO v_missing
    FROM (VALUES
        ('ck_profile_eligibility_status'), ('ck_profile_eligibility_decision')
    ) required(name)
    WHERE NOT EXISTS (
        SELECT 1 FROM pg_constraint c
        WHERE c.conrelid = 'metro.profile_eligibility_requests'::regclass
          AND c.conname = required.name AND c.contype = 'c' AND c.convalidated
    );
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Missing or unvalidated profile workflow checks: %', v_missing;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'metro' AND t.relname = 'tickets'
          AND c.conname = 'ex_tickets_no_overlapping_validity'
    ) THEN
        RAISE EXCEPTION 'Missing ticket validity overlap constraint';
    END IF;

    IF (SELECT count(*) FROM pg_trigger t
        JOIN pg_class c ON c.oid=t.tgrelid
        JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='metro' AND t.tgname LIKE 'trg_%_retain_history' AND NOT t.tgisinternal) <> 25 THEN
        RAISE EXCEPTION 'Expected 25 reconciliation retention triggers';
    END IF;

    IF EXISTS (
        SELECT 1 FROM metro.trip_capacity_segments
        WHERE held_count < 0 OR confirmed_count < 0 OR held_count + confirmed_count > permitted_capacity
    ) THEN
        RAISE EXCEPTION 'Capacity counters violate permitted capacity';
    END IF;

    IF EXISTS (
        SELECT operator_id, order_id FROM metro.payments
        WHERE status IN ('SUCCEEDED','PARTIALLY_REFUNDED','REFUNDED')
        GROUP BY operator_id, order_id HAVING count(*) > 1
    ) THEN
        RAISE EXCEPTION 'More than one successful payment exists for an order';
    END IF;
END;
$verify$;

SELECT version, name, applied_at, applied_by
FROM metro.schema_migrations
ORDER BY version;

SELECT 'database verification passed' AS result;
