CREATE TABLE IF NOT EXISTS dataset (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    version TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    seed INTEGER NOT NULL,
    history_start TEXT NOT NULL,
    as_of TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS departments (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    source_system TEXT NOT NULL,
    source_schema INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS counsellors (
    id INTEGER PRIMARY KEY,
    service TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS referrals (
    id INTEGER PRIMARY KEY,
    department_id TEXT NOT NULL REFERENCES departments(id),
    source_reference TEXT NOT NULL,
    requested_on TEXT NOT NULL,
    closed_on TEXT,
    UNIQUE (department_id, source_reference),
    CHECK (closed_on IS NULL OR closed_on >= requested_on)
);

CREATE TABLE IF NOT EXISTS referral_events (
    id INTEGER PRIMARY KEY,
    referral_id INTEGER NOT NULL REFERENCES referrals(id),
    event_on TEXT NOT NULL,
    stage TEXT NOT NULL CHECK (stage IN ('received', 'processing', 'ready', 'booked', 'requeued', 'attended_first', 'withdrawn'))
);

CREATE INDEX IF NOT EXISTS referrals_by_department ON referrals(department_id, requested_on);
CREATE INDEX IF NOT EXISTS referral_event_lookup ON referral_events(referral_id, stage, event_on);

CREATE TABLE IF NOT EXISTS slots (
    id INTEGER PRIMARY KEY,
    counsellor_id INTEGER NOT NULL REFERENCES counsellors(id),
    slot_on TEXT NOT NULL,
    start_minute INTEGER NOT NULL CHECK (start_minute BETWEEN 0 AND 1410),
    duration_minutes INTEGER NOT NULL CHECK (duration_minutes > 0),
    UNIQUE (counsellor_id, slot_on, start_minute)
);

CREATE INDEX IF NOT EXISTS slots_by_day ON slots(slot_on);

CREATE TABLE IF NOT EXISTS appointments (
    id INTEGER PRIMARY KEY,
    referral_id INTEGER NOT NULL REFERENCES referrals(id),
    slot_id INTEGER NOT NULL UNIQUE REFERENCES slots(id),
    booked_on TEXT NOT NULL,
    outcome TEXT NOT NULL CHECK (outcome IN ('attended', 'no_show', 'advance_cancel', 'late_cancel')),
    cancelled_on TEXT,
    CHECK (cancelled_on IS NULL OR cancelled_on >= booked_on)
);

CREATE UNIQUE INDEX IF NOT EXISTS only_one_first_visit ON appointments(referral_id) WHERE outcome = 'attended';

CREATE TABLE IF NOT EXISTS local_state (
    kind TEXT NOT NULL,
    id TEXT NOT NULL,
    owner TEXT NOT NULL,
    payload TEXT NOT NULL CHECK (json_valid(payload)),
    PRIMARY KEY (kind, id)
);

CREATE INDEX IF NOT EXISTS local_state_owner ON local_state(kind, owner);
