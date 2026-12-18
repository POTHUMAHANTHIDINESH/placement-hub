-- Needed for exclusion constraints that mix "=" and range overlap.
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE users (
  id            serial PRIMARY KEY,
  name          text NOT NULL,
  email         text NOT NULL,
  password_hash text NOT NULL,
  role          text NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_key ON users (lower(email));

-- DSA tracker ---------------------------------------------------------------
CREATE TABLE solved_problems (
  id         serial PRIMARY KEY,
  user_id    int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      text NOT NULL,
  topic      text NOT NULL,
  difficulty text NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  link       text,
  solved_on  date NOT NULL DEFAULT current_date,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, title)
);
CREATE INDEX solved_user_date_idx ON solved_problems (user_id, solved_on DESC);
CREATE INDEX solved_date_idx ON solved_problems (solved_on);

-- Mock interview slots ------------------------------------------------------
CREATE TABLE slots (
  id         serial PRIMARY KEY,
  host_id    int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  starts_at  timestamptz NOT NULL,
  ends_at    timestamptz NOT NULL,
  topic      text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  -- A host can never offer two overlapping slots. The database enforces it.
  CONSTRAINT slots_no_host_overlap
    EXCLUDE USING gist (host_id WITH =, tstzrange(starts_at, ends_at) WITH &&)
);
CREATE INDEX slots_starts_idx ON slots (starts_at);

CREATE TABLE bookings (
  id           serial PRIMARY KEY,
  slot_id      int NOT NULL REFERENCES slots(id) ON DELETE CASCADE,
  student_id   int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status       text NOT NULL DEFAULT 'booked' CHECK (status IN ('booked', 'cancelled')),
  during       tstzrange NOT NULL,           -- copy of the slot time, so the DB can check overlaps
  created_at   timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz
);
-- At most one active booking per slot (no double-booking), even under races.
CREATE UNIQUE INDEX bookings_one_active_per_slot ON bookings (slot_id) WHERE status = 'booked';
-- A student cannot hold two active bookings at overlapping times.
ALTER TABLE bookings ADD CONSTRAINT bookings_no_student_overlap
  EXCLUDE USING gist (student_id WITH =, during WITH &&) WHERE (status = 'booked');
CREATE INDEX bookings_student_idx ON bookings (student_id, status);

-- Interview experiences -----------------------------------------------------
CREATE TABLE experiences (
  id         serial PRIMARY KEY,
  user_id    int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company    text NOT NULL,
  role       text NOT NULL,
  year       int NOT NULL,
  difficulty text NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  outcome    text NOT NULL CHECK (outcome IN ('selected', 'rejected', 'waiting')),
  title      text NOT NULL,
  body       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  search     tsvector GENERATED ALWAYS AS (
    to_tsvector('english', company || ' ' || role || ' ' || title || ' ' || body)
  ) STORED
);
CREATE INDEX experiences_search_idx ON experiences USING gin (search);
CREATE INDEX experiences_created_idx ON experiences (created_at DESC);
CREATE INDEX experiences_company_idx ON experiences (lower(company));
