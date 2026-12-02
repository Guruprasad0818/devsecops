CREATE TABLE IF NOT EXISTS donor_responses (
  id BIGSERIAL PRIMARY KEY,
  notification_id BIGINT NOT NULL UNIQUE REFERENCES notifications(id) ON DELETE CASCADE,
  blood_request_id BIGINT NOT NULL REFERENCES blood_requests(id) ON DELETE CASCADE,
  donor_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  response VARCHAR(20) NOT NULL CHECK (response IN ('accepted', 'declined')),
  responded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (blood_request_id, donor_id)
);

CREATE INDEX IF NOT EXISTS idx_donor_responses_request
  ON donor_responses(blood_request_id);
