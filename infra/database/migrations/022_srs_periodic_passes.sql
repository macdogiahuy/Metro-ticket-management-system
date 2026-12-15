-- Activate the simulated catalog using the SRS BR-002/003/017 pass definitions.
-- Product IDs and historical fare versions retain their existing references.
LOCK TABLE metro.ticket_products, metro.eligibility_policies,
    metro.fare_policy_versions, metro.fare_matrix_entries IN SHARE ROW EXCLUSIVE MODE;

DO $periodic_passes$
DECLARE
    v_operator uuid;
    v_previous metro.fare_policy_versions%ROWTYPE;
    v_policy_id uuid := gen_random_uuid();
    v_now timestamptz := clock_timestamp();
    v_version integer;
BEGIN
    SELECT id INTO v_operator FROM metro.operators WHERE code = 'DEMO-METRO';
    IF v_operator IS NULL THEN
        RETURN;
    END IF;

    IF EXISTS (
        SELECT 1 FROM metro.ticket_products old_product
        JOIN metro.ticket_products new_product
          ON new_product.operator_id = old_product.operator_id
         AND new_product.code = substring(old_product.code FROM 6)
        WHERE old_product.operator_id = v_operator
          AND old_product.code IN ('DEMO-DAY', 'DEMO-WEEK', 'DEMO-MONTH')
    ) THEN
        RAISE EXCEPTION 'Legacy and canonical periodic products coexist; reconcile product identities before activation';
    END IF;

    UPDATE metro.eligibility_policies
    SET eligible_product_codes = array_replace(array_replace(array_replace(
        eligible_product_codes, 'DEMO-DAY', 'DAY'), 'DEMO-WEEK', 'WEEK'), 'DEMO-MONTH', 'MONTH'),
        updated_at = v_now
    WHERE operator_id = v_operator
      AND eligible_product_codes && ARRAY['DEMO-DAY', 'DEMO-WEEK', 'DEMO-MONTH'];

    UPDATE metro.ticket_products
    SET code = substring(code FROM 6), updated_at = v_now
    WHERE operator_id = v_operator AND code IN ('DEMO-DAY', 'DEMO-WEEK', 'DEMO-MONTH');

    INSERT INTO metro.ticket_products
        (operator_id, code, name, product_type, duration_value, duration_unit, expiry_rule, created_by_user_id)
    VALUES
        (v_operator, 'DAY', 'Vé ngày', 'DAY', 1, 'DAY', 'NEXT_LOCAL_MIDNIGHT', 'demo-admin'),
        (v_operator, 'WEEK', 'Vé tuần', 'WEEK', 7, 'DAY', 'NEXT_LOCAL_MIDNIGHT', 'demo-admin'),
        (v_operator, 'MONTH', 'Vé tháng', 'MONTH', 30, 'DAY', 'NEXT_LOCAL_MIDNIGHT', 'demo-admin')
    ON CONFLICT (operator_id, code) DO NOTHING;

    IF EXISTS (
        SELECT 1 FROM metro.ticket_products
        WHERE operator_id = v_operator AND code IN ('DAY', 'WEEK', 'MONTH') AND product_type <> code
    ) THEN
        RAISE EXCEPTION 'Canonical periodic product code must match its product type';
    END IF;

    UPDATE metro.ticket_products
    SET name = CASE code WHEN 'DAY' THEN 'Vé ngày' WHEN 'WEEK' THEN 'Vé tuần' ELSE 'Vé tháng' END,
        duration_value = CASE code WHEN 'DAY' THEN 1 WHEN 'WEEK' THEN 7 ELSE 30 END,
        duration_unit = 'DAY', expiry_rule = 'NEXT_LOCAL_MIDNIGHT',
        capacity_controlled = false, status = 'ACTIVE', updated_at = v_now
    WHERE operator_id = v_operator AND code IN ('DAY', 'WEEK', 'MONTH');

    SELECT * INTO v_previous FROM metro.fare_policy_versions
    WHERE operator_id = v_operator AND scope_key = 'DEMO-NETWORK' AND status = 'PUBLISHED'
      AND effective_from <= v_now AND (effective_to IS NULL OR effective_to > v_now)
    ORDER BY version DESC LIMIT 1;
    IF NOT FOUND THEN
        RETURN;
    END IF;

    IF 3 = (
        SELECT count(*) FROM metro.fare_matrix_entries entry
        JOIN metro.ticket_products product ON product.id = entry.ticket_product_id
        JOIN (VALUES ('DAY', 30000), ('WEEK', 150000), ('MONTH', 500000)) price(code, amount)
          ON price.code = product.code AND price.amount = entry.amount_minor
        WHERE entry.fare_policy_version_id = v_previous.id
          AND entry.line_id IS NULL AND entry.origin_station_id IS NULL AND entry.destination_station_id IS NULL
          AND entry.payment_channel = 'ANY' AND entry.eligibility_group = 'ORDINARY' AND entry.sellable
    ) THEN
        RETURN;
    END IF;

    SELECT coalesce(max(version), 0) + 1 INTO v_version FROM metro.fare_policy_versions
    WHERE operator_id = v_operator AND scope_key = v_previous.scope_key;

    INSERT INTO metro.fare_policy_versions
        (id, operator_id, code, version, scope_key, status, currency, effective_from, effective_to,
         created_by_user_id, decision_reason)
    VALUES
        (v_policy_id, v_operator, 'SRS-PASSES-' || v_policy_id::text, v_version, v_previous.scope_key,
         'DRAFT', 'VND', v_now, v_previous.effective_to, v_previous.created_by_user_id,
         'Simulation data activation requested by the operator: SRS v1.2 BR-017 periodic prices.');

    INSERT INTO metro.fare_matrix_entries
        (operator_id, fare_policy_version_id, ticket_product_id, line_id, origin_station_id,
         destination_station_id, payment_channel, eligibility_group, amount_minor, sellable)
    SELECT entry.operator_id, v_policy_id, entry.ticket_product_id, entry.line_id, entry.origin_station_id,
        entry.destination_station_id, entry.payment_channel, entry.eligibility_group, entry.amount_minor, entry.sellable
    FROM metro.fare_matrix_entries entry
    JOIN metro.ticket_products product ON product.id = entry.ticket_product_id
    WHERE entry.fare_policy_version_id = v_previous.id AND product.code NOT IN ('DAY', 'WEEK', 'MONTH');

    INSERT INTO metro.fare_matrix_entries
        (operator_id, fare_policy_version_id, ticket_product_id, payment_channel, eligibility_group, amount_minor)
    SELECT v_operator, v_policy_id, product.id, 'ANY', 'ORDINARY', price.amount
    FROM (VALUES ('DAY', 30000), ('WEEK', 150000), ('MONTH', 500000)) price(code, amount)
    JOIN metro.ticket_products product ON product.operator_id = v_operator AND product.code = price.code;

    UPDATE metro.fare_policy_versions
    SET status = 'SUPERSEDED', effective_to = v_now, updated_at = v_now WHERE id = v_previous.id;
    UPDATE metro.fare_policy_versions
    SET status = 'PUBLISHED', published_at = v_now, updated_at = v_now WHERE id = v_policy_id;
END $periodic_passes$;
