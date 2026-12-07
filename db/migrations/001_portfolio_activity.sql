BEGIN;
CREATE TABLE visitors (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  token_hash text NOT NULL UNIQUE,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  first_referrer_domain text,
  approved_at timestamptz
);

CREATE TABLE visitor_projects (
  visitor_id integer NOT NULL REFERENCES visitors(id) ON DELETE CASCADE,
  project_id text NOT NULL,
  first_viewed_at timestamptz NOT NULL DEFAULT now(),
  last_viewed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (visitor_id, project_id)
);

-- Short-lived counters for issuing visitor cookies, separate from visitor history.
CREATE TABLE registration_limits (
  bucket text PRIMARY KEY,
  issued integer NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX ON registration_limits (expires_at);
COMMIT;
