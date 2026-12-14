\set ON_ERROR_STOP on
-- Run after demo_seed.sql or refresh_demo_hanoi_network.sql on a demo/test DB.
BEGIN;
SET LOCAL search_path=metro,public,pg_catalog;
DO $$
DECLARE
 names_2a text[] := ARRAY['Cát Linh','La Thành','Thái Hà','Láng','Thượng Đình','Vành Đai 3','Phùng Khoang','Văn Quán','Hà Đông','La Khê','Văn Khê','Yên Nghĩa'];
 names_3 text[] := ARRAY['Nhổn','Minh Khai','Phú Diễn','Cầu Diễn','Lê Đức Thọ','ĐH Quốc gia Hà Nội','Chùa Hà','Cầu Giấy'];
 expected text[]; actual text[]; route text; dir smallint; expected_count integer;
BEGIN
 IF (SELECT count(*) FROM stations WHERE operator_id='10000000-0000-0000-0000-000000000018')<>20 THEN
   RAISE EXCEPTION 'Expected exactly 20 stations in the dedicated Hanoi demo operator';
 END IF;
 IF EXISTS(SELECT 1 FROM stations WHERE operator_id='10000000-0000-0000-0000-000000000018' AND (station_type<>'ELEVATED' OR name LIKE 'Demo Station%')) THEN
   RAISE EXCEPTION 'Operating demo stations must be elevated and have real Vietnamese names';
 END IF;
 FOREACH route IN ARRAY ARRAY['HN-2A','HN-3'] LOOP
   FOREACH dir IN ARRAY ARRAY[0::smallint,1::smallint] LOOP
     expected:=CASE route WHEN 'HN-2A' THEN names_2a ELSE names_3 END;
     expected_count:=cardinality(expected);
     IF dir=1 THEN SELECT array_agg(expected[i] ORDER BY i DESC) INTO expected FROM generate_subscripts(expected,1) g(i); END IF;
     SELECT array_agg(s.name ORDER BY ls.sequence_no) INTO actual
     FROM line_stations ls JOIN stations s ON s.id=ls.station_id JOIN lines l ON l.id=ls.line_id
     WHERE l.operator_id='10000000-0000-0000-0000-000000000018' AND l.code=route AND ls.direction=dir;
     IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Incorrect station order for % direction %: %',route,dir,actual; END IF;
     IF (SELECT count(DISTINCT ls.sequence_no) FROM line_stations ls JOIN lines l ON l.id=ls.line_id
         WHERE l.operator_id='10000000-0000-0000-0000-000000000018' AND l.code=route AND ls.direction=dir
         AND ls.sequence_no BETWEEN 1 AND expected_count)<>expected_count THEN
       RAISE EXCEPTION 'Non-contiguous station positions';
     END IF;
   END LOOP;
 END LOOP;
 IF (SELECT name FROM stations WHERE id='30000000-0000-0000-0000-000000000022') IS DISTINCT FROM 'Vành Đai 3'
    OR (SELECT name FROM stations WHERE id='30000000-0000-0000-0000-000000000023') IS DISTINCT FROM 'Yên Nghĩa' THEN
   RAISE EXCEPTION 'Existing real station identities changed';
 END IF;
 IF EXISTS(SELECT ls.station_id FROM line_stations ls WHERE ls.operator_id='10000000-0000-0000-0000-000000000018'
           GROUP BY ls.station_id HAVING count(DISTINCT ls.line_id)>1) THEN
   RAISE EXCEPTION 'No active transfer connection exists between these two operating sections';
 END IF;
END $$;
SELECT 'Hanoi demo network: 20 stations, correct names/order in both directions, preserved IDs, no invented interchange' AS result;
ROLLBACK;
