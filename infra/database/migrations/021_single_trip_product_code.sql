-- Keep the product identity so existing fares, orders and tickets retain their links.
LOCK TABLE metro.ticket_products, metro.eligibility_policies IN SHARE ROW EXCLUSIVE MODE;

DO $single_trip_product$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM metro.ticket_products old_product
        JOIN metro.ticket_products new_product
          ON new_product.operator_id = old_product.operator_id
         AND new_product.code = 'SINGLE_TRIP'
        WHERE old_product.code = 'DEMO-SINGLE'
    ) THEN
        RAISE EXCEPTION 'DEMO-SINGLE and SINGLE_TRIP coexist for the same operator; reconcile the products before renaming';
    END IF;

    IF EXISTS (
        SELECT 1 FROM metro.ticket_products
        WHERE code = 'DEMO-SINGLE' AND product_type <> 'SINGLE_TRIP'
    ) THEN
        RAISE EXCEPTION 'DEMO-SINGLE must have product_type SINGLE_TRIP';
    END IF;
END $single_trip_product$;

UPDATE metro.eligibility_policies policy
SET eligible_product_codes = array_replace(policy.eligible_product_codes, 'DEMO-SINGLE', 'SINGLE_TRIP'),
    updated_at = clock_timestamp()
WHERE 'DEMO-SINGLE' = ANY(policy.eligible_product_codes)
  AND EXISTS (
      SELECT 1 FROM metro.ticket_products product
      WHERE product.operator_id = policy.operator_id AND product.code = 'DEMO-SINGLE'
  );

UPDATE metro.ticket_products
SET code = 'SINGLE_TRIP', name = 'Vé lượt', updated_at = clock_timestamp()
WHERE code = 'DEMO-SINGLE';
