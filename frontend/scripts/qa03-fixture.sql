\set ON_ERROR_STOP on
-- Only the disposable DB created by qa03-environment.mjs may use this fixture.
DO $$ BEGIN
  IF current_database() NOT LIKE 'metro_test_qa03_%' THEN
    RAISE EXCEPTION 'QA-03 requires its own disposable database';
  END IF;
END $$;
-- Publish the official demo fare for browser checkout. These are fixture state,
-- not evidence that maker/checker approval was exercised through the UI.
UPDATE metro.fare_policy_versions SET status = 'PUBLISHED' WHERE code = 'DEMO-FARE';
UPDATE metro.service_calendars SET status = 'PUBLISHED' WHERE code = 'DEMO-WEEKDAY';
UPDATE metro.schedule_versions SET status = 'PUBLISHED' WHERE code IN ('DEMO-L1-SCHEDULE-V1','DEMO-L2-SCHEDULE-V1');
-- A trip for today's manual QR gate flow; the stock demo trips are dated 18/11.
INSERT INTO metro.capacity_profiles(id,operator_id,code,version,line_id,seated_capacity,standing_capacity,effective_from,created_by_user_id,max_load_kg)
VALUES('a1000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000018','QA03-KG',1,'20000000-0000-0000-0000-000000000018',100,100,clock_timestamp()-interval '1 day','demo-admin',18000);
INSERT INTO metro.planned_trips(id,operator_id,schedule_version_id,line_id,trip_code,service_date,direction,planned_start_at,planned_end_at,status,load_profile_id,boarding_station_id)
VALUES('a2000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000018','50000000-0000-0000-0000-000000000018','20000000-0000-0000-0000-000000000018','QA03-TODAY',(clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date,0,date_trunc('day',clock_timestamp()),date_trunc('day',clock_timestamp())+interval '23 hours','IN_SERVICE','a1000000-0000-0000-0000-000000000003','30000000-0000-0000-0000-000000000018');
INSERT INTO metro.planned_stop_times(operator_id,planned_trip_id,station_id,sequence_no,planned_arrival_at,planned_departure_at)
SELECT '10000000-0000-0000-0000-000000000018','a2000000-0000-0000-0000-000000000003',station_id,sequence_no,date_trunc('day',clock_timestamp())+(sequence_no-1)*interval '10 minutes',date_trunc('day',clock_timestamp())+(sequence_no-1)*interval '10 minutes'
FROM metro.line_stations WHERE line_id='20000000-0000-0000-0000-000000000018' AND direction=0;
INSERT INTO metro.actual_trips(id,operator_id,planned_trip_id,status,source)
VALUES('a3000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000018','a2000000-0000-0000-0000-000000000003','IN_SERVICE','SIMULATION');
INSERT INTO metro.actual_stop_times(operator_id,actual_trip_id,station_id,sequence_no,actual_arrival_at,source)
VALUES('10000000-0000-0000-0000-000000000018','a3000000-0000-0000-0000-000000000003','30000000-0000-0000-0000-000000000018',1,clock_timestamp()-interval '1 minute','SIMULATION');
INSERT INTO metro.load_observations(operator_id,planned_trip_id,capacity_profile_id,observed_load_kg,recorded_by_user_id,observed_at)
VALUES('10000000-0000-0000-0000-000000000018','a2000000-0000-0000-0000-000000000003','a1000000-0000-0000-0000-000000000003',17900,'demo-staff',clock_timestamp());
