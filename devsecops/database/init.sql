CREATE TABLE IF NOT EXISTS users (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role VARCHAR(20) NOT NULL CHECK (role IN ('donor', 'hospital', 'admin')),
  location VARCHAR(100) NOT NULL,
  blood_group VARCHAR(3),
  hospital_name VARCHAR(150),
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT donor_blood_group CHECK (role <> 'donor' OR blood_group IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS blood_requests (
  id BIGSERIAL PRIMARY KEY,
  hospital_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  hospital_name VARCHAR(150) NOT NULL,
  blood_group VARCHAR(3) NOT NULL,
  units INTEGER NOT NULL CHECK (units BETWEEN 1 AND 100),
  location VARCHAR(100) NOT NULL,
  urgency VARCHAR(20) NOT NULL CHECK (urgency IN ('Critical', 'Urgent', 'Moderate')),
  notes VARCHAR(500),
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'fulfilled', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_blood_requests_active ON blood_requests(status, blood_group, location);
CREATE INDEX IF NOT EXISTS idx_blood_requests_hospital ON blood_requests(hospital_id);

CREATE TABLE IF NOT EXISTS notifications (
  id BIGSERIAL PRIMARY KEY,
  recipient_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_email VARCHAR(255),
  blood_request_id BIGINT NOT NULL REFERENCES blood_requests(id) ON DELETE CASCADE,
  hospital_name VARCHAR(150) NOT NULL,
  blood_group VARCHAR(3) NOT NULL,
  location VARCHAR(100) NOT NULL,
  status VARCHAR(20) NOT NULL CHECK (status IN ('sent', 'logged', 'failed')),
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(recipient_id, created_at DESC);

CREATE TABLE IF NOT EXISTS donor_responses (
  id BIGSERIAL PRIMARY KEY,
  notification_id BIGINT NOT NULL UNIQUE REFERENCES notifications(id) ON DELETE CASCADE,
  blood_request_id BIGINT NOT NULL REFERENCES blood_requests(id) ON DELETE CASCADE,
  donor_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  response VARCHAR(20) NOT NULL CHECK (response IN ('accepted', 'declined')),
  responded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (blood_request_id, donor_id)
);

CREATE INDEX IF NOT EXISTS idx_donor_responses_request ON donor_responses(blood_request_id);
