-- Extend BE-04; preserve requests, private attachments, decisions and ticket snapshots.
ALTER TABLE metro.profile_eligibility_requests
    ADD COLUMN deleted_at timestamptz,
    ADD COLUMN verification_source text NOT NULL DEFAULT 'MANUAL'
        CHECK (verification_source IN ('MANUAL','REGISTRY'));

DO $category_checks$
DECLARE item record;
BEGIN
    FOR item IN SELECT conname FROM pg_constraint
        WHERE conrelid = 'metro.profile_eligibility_requests'::regclass AND contype = 'c'
          AND pg_get_constraintdef(oid) LIKE '%category%'
    LOOP
        EXECUTE format('ALTER TABLE metro.profile_eligibility_requests DROP CONSTRAINT %I', item.conname);
    END LOOP;
END;
$category_checks$;

ALTER TABLE metro.profile_eligibility_requests
    ADD CONSTRAINT ck_profile_eligibility_category CHECK
        (category IN ('STUDENT','ELDERLY','CHILD_UNDER_6','DISABILITY','PRIORITY','OTHER')),
    DROP CONSTRAINT ck_profile_eligibility_decision,
    ADD CONSTRAINT ck_profile_eligibility_decision CHECK (
        (status = 'PENDING' AND decided_at IS NULL AND decided_by_user_id IS NULL)
        OR (status <> 'PENDING' AND decided_at IS NOT NULL AND
            (decided_by_user_id IS NOT NULL OR verification_source = 'REGISTRY'))),
    ADD CONSTRAINT ck_profile_eligibility_deleted CHECK (deleted_at IS NULL OR status = 'REVOKED');

CREATE INDEX ix_profile_eligibility_active ON metro.profile_eligibility_requests(user_id, valid_to)
    WHERE deleted_at IS NULL AND status IN ('PENDING','NEEDS_INFO','VERIFIED');
COMMENT ON COLUMN metro.profile_eligibility_requests.deleted_at IS
    'Owner soft deletion. Revokes future eligibility; issued ticket and order snapshots are retained.';

-- Reuse both existing free-issuance paths. Once a child has entered BE-04,
-- deleting/rejecting that profile must not fall back to a legacy guardian link.
CREATE FUNCTION metro.require_child_profile_for_new_free_order() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, metro, public AS $child_profile$
DECLARE request record; has_profile boolean := false; approved boolean := false;
BEGIN
    IF OLD.free_confirmed_at IS NOT NULL OR NEW.free_confirmed_at IS NULL THEN RETURN NEW; END IF;
    -- Row locks serialize deletion with confirmation without changing the existing
    -- beneficiary/order advisory-lock order. Already confirmed orders are untouched.
    FOR request IN SELECT * FROM metro.profile_eligibility_requests
        WHERE user_id=NEW.beneficiary_user_id AND category='CHILD_UNDER_6' FOR SHARE
    LOOP
        has_profile := true;
        IF request.category='CHILD_UNDER_6' AND request.status='VERIFIED' AND request.deleted_at IS NULL
            AND request.valid_from <= (clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
            AND (request.valid_to IS NULL OR request.valid_to >= (clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date)
        THEN approved := true; END IF;
    END LOOP;
    IF has_profile AND NOT approved THEN
        RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='CHILD_PROFILE_REQUIRED';
    END IF;
    RETURN NEW;
END;
$child_profile$;
CREATE TRIGGER trg_require_child_profile_for_new_free_order
    BEFORE UPDATE OF free_confirmed_at ON metro.orders FOR EACH ROW
    EXECUTE FUNCTION metro.require_child_profile_for_new_free_order();
