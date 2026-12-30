CREATE TABLE origin (
    singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
    version INTEGER NOT NULL CHECK(version = 1),
    name TEXT NOT NULL,
    binding BLOB NOT NULL CHECK(length(binding) = 32),
    generation INTEGER NOT NULL CHECK(generation >= 0),
    high_water INTEGER NOT NULL CHECK(high_water >= 0)
) STRICT;

-- A single command takes one slot from each of its scopes. Do not record
-- command bytes, input, output, credentials or the private reference.
CREATE TABLE admission (
    obligation INTEGER PRIMARY KEY CHECK(obligation > 0),
    owner INTEGER NOT NULL CHECK(owner > 0),
    request TEXT UNIQUE NOT NULL,
    fingerprint BLOB NOT NULL CHECK(length(fingerprint) = 32),
    version TEXT NOT NULL,
    scope_count INTEGER NOT NULL CHECK(scope_count > 0),
    status TEXT NOT NULL CHECK(status IN ('open', 'prevented', 'cleaned'))
) STRICT;
CREATE INDEX unresolved ON admission(status) WHERE status = 'open';

CREATE TABLE debit (
    obligation INTEGER NOT NULL REFERENCES admission(obligation),
    scope TEXT NOT NULL,
    PRIMARY KEY(obligation, scope)
) STRICT;

CREATE TABLE mission (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, completed INTEGER NOT NULL
) STRICT;
CREATE TABLE session (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, mission TEXT REFERENCES mission(id),
    version TEXT NOT NULL, open INTEGER NOT NULL
) STRICT;
CREATE TABLE result (
    obligation INTEGER PRIMARY KEY REFERENCES admission(obligation),
    started INTEGER, exit_code INTEGER, cancelled INTEGER NOT NULL,
    timed_out INTEGER NOT NULL, finished INTEGER NOT NULL
) STRICT;
CREATE TABLE boot (
    obligation INTEGER PRIMARY KEY REFERENCES admission(obligation),
    destination TEXT NOT NULL, token TEXT NOT NULL
) STRICT;
