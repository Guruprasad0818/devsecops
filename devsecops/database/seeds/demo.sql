INSERT INTO users (name, email, password_hash, role, location, blood_group, verified, active)
VALUES ('Fictional Demo Donor', 'demo.donor@example.com', 'DEMO_ONLY_NO_REAL_PASSWORD', 'donor', 'Demo Central', 'O+', TRUE, TRUE)
ON CONFLICT (email) DO NOTHING;

INSERT INTO users (name, email, password_hash, role, location, hospital_name, verified, active)
VALUES ('Fictional Demo Admin', 'demo.admin@example.com', 'DEMO_ONLY_NO_REAL_PASSWORD', 'admin', 'Demo Central', NULL, TRUE, TRUE)
ON CONFLICT (email) DO NOTHING;
