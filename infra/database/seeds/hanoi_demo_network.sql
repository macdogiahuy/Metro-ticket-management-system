-- Shared local/demo network seed; invoked inside a transaction after demo identities.
-- Names/order: https://metrohanoi.vn/?noredirect=vi_VN (checked 2026-12-09).
-- Line 2A: https://metrohanoi.vn/tuyen-duong-sat-2a/?noredirect=vi_VN
-- Only the operating elevated section of Line 3 is included (Nhon -> Cau Giay).
-- HN-* codes are application fixture codes, not asserted official AFC identifiers.
-- Distance/time values remain simulation parameters, not surveyed operator data.
SELECT pg_advisory_xact_lock(73190624011214);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM metro.operators WHERE id='10000000-0000-0000-0000-000000000018' AND code='DEMO-METRO')
     OR NOT EXISTS (SELECT 1 FROM public."AspNetUsers" WHERE "Id"='demo-admin') THEN
    RAISE EXCEPTION 'Load the DEMO-METRO operator and demo-admin before the Hanoi demo network';
  END IF;
END $$;

INSERT INTO metro.lines(id,operator_id,code,name,color,opened_on,created_by_user_id) VALUES
 ('20000000-0000-0000-0000-000000000018','10000000-0000-0000-0000-000000000018','HN-2A','Tuyến 2A: Cát Linh - Hà Đông','#008443',DATE '2021-11-06','demo-admin'),
 ('20000000-0000-0000-0000-000000000019','10000000-0000-0000-0000-000000000018','HN-3','Tuyến 3: Nhổn - Cầu Giấy','#e60028',DATE '2024-08-08','demo-admin')
ON CONFLICT(id) DO UPDATE SET code=EXCLUDED.code,name=EXCLUDED.name,color=EXCLUDED.color,opened_on=EXCLUDED.opened_on,updated_at=clock_timestamp();

CREATE TEMP TABLE hanoi_demo_stops(
 station_id uuid PRIMARY KEY, line_id uuid NOT NULL, code text NOT NULL,
 name text NOT NULL, sequence_no smallint NOT NULL, station_count smallint NOT NULL
) ON COMMIT DROP;

-- Retain the identity of the six original real stations: notably Vanh Dai 3
-- remains ...0022 and Yen Nghia remains ...0023 despite moving to positions 6/12.
INSERT INTO hanoi_demo_stops VALUES
 ('30000000-0000-0000-0000-000000000018','20000000-0000-0000-0000-000000000018','HN-2A-S01','Cát Linh',1,12),
 ('30000000-0000-0000-0000-000000000019','20000000-0000-0000-0000-000000000018','HN-2A-S02','La Thành',2,12),
 ('30000000-0000-0000-0000-000000000020','20000000-0000-0000-0000-000000000018','HN-2A-S03','Thái Hà',3,12),
 ('30000000-0000-0000-0000-000000000021','20000000-0000-0000-0000-000000000018','HN-2A-S04','Láng',4,12),
 ('30000000-0000-0000-0000-000000000030','20000000-0000-0000-0000-000000000018','HN-2A-S05','Thượng Đình',5,12),
 ('30000000-0000-0000-0000-000000000022','20000000-0000-0000-0000-000000000018','HN-2A-S06','Vành Đai 3',6,12),
 ('30000000-0000-0000-0000-000000000031','20000000-0000-0000-0000-000000000018','HN-2A-S07','Phùng Khoang',7,12),
 ('30000000-0000-0000-0000-000000000032','20000000-0000-0000-0000-000000000018','HN-2A-S08','Văn Quán',8,12),
 ('30000000-0000-0000-0000-000000000033','20000000-0000-0000-0000-000000000018','HN-2A-S09','Hà Đông',9,12),
 ('30000000-0000-0000-0000-000000000034','20000000-0000-0000-0000-000000000018','HN-2A-S10','La Khê',10,12),
 ('30000000-0000-0000-0000-000000000035','20000000-0000-0000-0000-000000000018','HN-2A-S11','Văn Khê',11,12),
 ('30000000-0000-0000-0000-000000000023','20000000-0000-0000-0000-000000000018','HN-2A-S12','Yên Nghĩa',12,12),
 ('30000000-0000-0000-0000-000000000024','20000000-0000-0000-0000-000000000019','HN-3-S01','Nhổn',1,8),
 ('30000000-0000-0000-0000-000000000025','20000000-0000-0000-0000-000000000019','HN-3-S02','Minh Khai',2,8),
 ('30000000-0000-0000-0000-000000000026','20000000-0000-0000-0000-000000000019','HN-3-S03','Phú Diễn',3,8),
 ('30000000-0000-0000-0000-000000000027','20000000-0000-0000-0000-000000000019','HN-3-S04','Cầu Diễn',4,8),
 ('30000000-0000-0000-0000-000000000028','20000000-0000-0000-0000-000000000019','HN-3-S05','Lê Đức Thọ',5,8),
 ('30000000-0000-0000-0000-000000000029','20000000-0000-0000-0000-000000000019','HN-3-S06','ĐH Quốc gia Hà Nội',6,8),
 ('30000000-0000-0000-0000-000000000036','20000000-0000-0000-0000-000000000019','HN-3-S07','Chùa Hà',7,8),
 ('30000000-0000-0000-0000-000000000037','20000000-0000-0000-0000-000000000019','HN-3-S08','Cầu Giấy',8,8);

INSERT INTO metro.stations(id,operator_id,code,name,station_type,created_by_user_id)
SELECT station_id,'10000000-0000-0000-0000-000000000018',code,name,'ELEVATED','demo-admin'
FROM hanoi_demo_stops
ON CONFLICT(id) DO UPDATE SET code=EXCLUDED.code,name=EXCLUDED.name,station_type=EXCLUDED.station_type,updated_at=clock_timestamp();

-- Preserve existing link IDs/FKs while making room for the corrected positions.
-- A conflicting custom position causes transaction rollback, never silent deletion.
UPDATE metro.line_stations ls SET sequence_no=ls.sequence_no+100
FROM hanoi_demo_stops s
WHERE ls.operator_id='10000000-0000-0000-0000-000000000018'
  AND ls.line_id=s.line_id AND ls.station_id=s.station_id;

INSERT INTO metro.line_stations(operator_id,line_id,station_id,direction,sequence_no,distance_from_origin_m)
SELECT '10000000-0000-0000-0000-000000000018',s.line_id,s.station_id,d.direction,
 CASE d.direction WHEN 0 THEN s.sequence_no ELSE s.station_count+1-s.sequence_no END,
 CASE d.direction WHEN 0 THEN s.sequence_no-1 ELSE s.station_count-s.sequence_no END*1800
FROM hanoi_demo_stops s CROSS JOIN (VALUES(0::smallint),(1::smallint)) d(direction)
ON CONFLICT(operator_id,line_id,direction,station_id) DO UPDATE
SET sequence_no=EXCLUDED.sequence_no,distance_from_origin_m=EXCLUDED.distance_from_origin_m;
