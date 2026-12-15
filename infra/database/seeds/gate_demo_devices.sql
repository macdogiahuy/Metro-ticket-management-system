-- Local/demo inventory only: these rows do not represent connected physical hardware.
-- Re-running this seed preserves existing assignments and disabled/maintenance states.
INSERT INTO metro.gate_devices (operator_id, station_id, code, name, gate_action, is_simulated)
SELECT s.operator_id, s.id, 'GATE-' || s.code || '-' || g.suffix || '-01',
       g.name || ' 01 - ' || s.name, g.action, true
FROM metro.stations s
JOIN metro.operators o ON o.id = s.operator_id AND o.code = 'DEMO-METRO'
CROSS JOIN (VALUES ('IN', 'Cổng vào', 'ENTRY'), ('OUT', 'Cổng ra', 'EXIT')) g(suffix, name, action)
ON CONFLICT (operator_id, code) DO NOTHING;
