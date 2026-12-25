-- A COPY of the uyecat read contract (schema `published`), for tests only. The owner of the
-- contract is uyecat: change this file only when uyecat's `published` views change.
-- The `catalog` base tables below are a minimal stand-in; uyecast never reads them.

CREATE SCHEMA catalog;
CREATE SCHEMA published;

CREATE FUNCTION published.fold(value text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
    SELECT normalize(
        regexp_replace(
            normalize(lower(normalize(value, NFKC)), NFD), U&'[\0300-\036F]', '', 'g'
        ),
        NFC
    )
$$;

CREATE FUNCTION published.search_query(value text) RETURNS tsquery LANGUAGE sql IMMUTABLE AS $$
    SELECT to_tsquery(
        'simple', coalesce(string_agg(quote_literal(word) || ':*', ' & '), '')
    )
    FROM regexp_split_to_table(published.fold(value), '[^[:alnum:]]+') AS word
    WHERE word <> ''
$$;

CREATE FUNCTION catalog.document(title text, artists text[], release text) RETURNS tsvector
LANGUAGE sql IMMUTABLE AS $$
    SELECT setweight(to_tsvector('simple', published.fold(coalesce(title, ''))), 'A')
        || setweight(to_tsvector('simple', published.fold(array_to_string(artists, ' '))), 'B')
        || setweight(to_tsvector('simple', published.fold(coalesce(release, ''))), 'C')
$$;

CREATE TABLE catalog.track_releases (
    source text NOT NULL CHECK (source IN ('spotify', 'bandcamp')),
    source_key text NOT NULL,
    release_id bigint,
    group_id bigint,
    is_main boolean NOT NULL DEFAULT true,
    title text,
    artists text[] NOT NULL DEFAULT '{}',
    type text,
    released text,
    year int,
    label text,
    label_key text,
    cover_url text,
    url text,
    track_count int NOT NULL DEFAULT 0,
    total_tracks int,
    duration_ms bigint,
    tags text[] NOT NULL DEFAULT '{}',
    search tsvector,
    PRIMARY KEY (source, source_key)
);

CREATE TABLE catalog.tracks (
    id bigint PRIMARY KEY,
    source text NOT NULL CHECK (source IN ('spotify', 'bandcamp')),
    source_key text NOT NULL,
    title text,
    artists text[] NOT NULL DEFAULT '{}',
    duration_ms int,
    isrc text,
    explicit boolean,
    year int,
    release_source text,
    release_key text,
    tags text[] NOT NULL DEFAULT '{}',
    label_keys text[] NOT NULL DEFAULT '{}',
    search tsvector
);
CREATE INDEX ON catalog.tracks USING gin (search);
CREATE INDEX ON catalog.tracks USING gin (tags);
CREATE INDEX ON catalog.tracks USING gin (label_keys);
CREATE INDEX ON catalog.tracks (year);
CREATE INDEX ON catalog.tracks (duration_ms);

CREATE TABLE catalog.track_links (
    source text NOT NULL,
    source_key text NOT NULL,
    track_id bigint NOT NULL REFERENCES catalog.tracks,
    PRIMARY KEY (source, source_key)
);

CREATE TABLE catalog.track_release_items (
    source text NOT NULL,
    release_key text NOT NULL,
    position int NOT NULL,
    disc_number int,
    track_number int,
    track_key text NOT NULL,
    track_id bigint NOT NULL REFERENCES catalog.tracks,
    PRIMARY KEY (source, release_key, position)
);

CREATE TABLE catalog.track_facets (
    kind text NOT NULL CHECK (kind IN ('tag', 'label')),
    key text NOT NULL,
    name text NOT NULL,
    tracks int NOT NULL,
    PRIMARY KEY (kind, key)
);

CREATE VIEW published.tracks AS
    SELECT t.id AS track_id, t.source, t.source_key, t.title, t.artists, t.duration_ms, t.isrc,
        t.explicit, t.year, t.release_source, t.release_key, r.title AS release_title, r.label,
        r.cover_url, t.tags, t.label_keys, t.search
    FROM catalog.tracks t
    LEFT JOIN catalog.track_releases r
        ON r.source = t.release_source AND r.source_key = t.release_key;

CREATE VIEW published.releases AS
    SELECT source, source_key, group_id, is_main, title, artists, type, released, year, label,
        label_key, cover_url, url, track_count, total_tracks, duration_ms, tags, search
    FROM catalog.track_releases;

CREATE VIEW published.release_tracks AS
    SELECT source, release_key, position, disc_number, track_number, track_key, track_id
    FROM catalog.track_release_items;

CREATE VIEW published.track_keys AS
    SELECT source, source_key, track_id FROM catalog.track_links;

CREATE VIEW published.facets AS SELECT kind, key, name, tracks FROM catalog.track_facets;

-- Test data.
INSERT INTO catalog.track_releases
    (source, source_key, is_main, title, artists, type, released, year, label, label_key,
     cover_url, url, track_count, total_tracks, duration_ms)
VALUES
    ('spotify', 'alb1', true, 'Untrue', '{Burial}', 'album', '2007-11-05', 2007, 'Hyperdub',
     'hyperdub', 'https://img/untrue', 'https://open/alb1', 3, 3, 700000),
    ('spotify', 'alb1copy', false, 'Untrue', '{Burial}', 'album', '2008', 2008, 'Hyperdub',
     'hyperdub', NULL, NULL, 3, 3, 700000),
    ('spotify', 'alb2', true, 'Группа крови', '{Кино}', 'album', '1988', 1988, 'Мелодия',
     'melodiya', 'https://img/kino', NULL, 1, 11, 285000),
    ('bandcamp', 'album:7', true, 'Night Tape', '{Ночной Проспект}', 'album', NULL, NULL, NULL,
     NULL, NULL, 'https://bandcamp/7', 1, NULL, 200000);

INSERT INTO catalog.tracks
    (id, source, source_key, title, artists, duration_ms, isrc, year, release_source,
     release_key, tags, label_keys)
VALUES
    (1, 'spotify', 'trk1', 'Archangel', '{Burial}', 240000, 'GBA000000001', 2007,
     'spotify', 'alb1', '{dubstep,uk garage}', '{hyperdub}'),
    (2, 'spotify', 'trk2', 'Near Dark', '{Burial}', 234000, NULL, 2007,
     'spotify', 'alb1', '{dubstep}', '{hyperdub}'),
    (3, 'spotify', 'trk3', 'Группа крови', '{Кино}', 285000, NULL, 1988,
     'spotify', 'alb2', '{post-punk}', '{melodiya}'),
    (4, 'bandcamp', 'track:9', 'Ночь', '{Ночной Проспект}', 200000, NULL, NULL,
     'bandcamp', 'album:7', '{ambient}', '{}'),
    (5, 'spotify', 'trk5', NULL, '{}', NULL, NULL, NULL, NULL, NULL, '{}', '{}'),
    (6, 'spotify', 'trk6', 'Burial Ground', '{Someone}', 100000, NULL, 2020,
     NULL, NULL, '{}', '{}');

UPDATE catalog.tracks t SET search = catalog.document(t.title, t.artists, r.title)
FROM (SELECT id, release_source, release_key FROM catalog.tracks) AS s
LEFT JOIN catalog.track_releases r
    ON r.source = s.release_source AND r.source_key = s.release_key
WHERE s.id = t.id;
UPDATE catalog.track_releases SET search = catalog.document(title, artists, label);

INSERT INTO catalog.track_links (source, source_key, track_id)
    SELECT source, source_key, id FROM catalog.tracks;
INSERT INTO catalog.track_links VALUES ('spotify', 'trk1copy', 1);

-- Position 3 is a market substitute of the recording at position 1.
INSERT INTO catalog.track_release_items VALUES
    ('spotify', 'alb1', 1, 1, 1, 'trk1', 1),
    ('spotify', 'alb1', 2, 1, 2, 'trk2', 2),
    ('spotify', 'alb1', 3, 1, 3, 'trk1copy', 1),
    ('spotify', 'alb2', 1, 1, 1, 'trk3', 3),
    ('bandcamp', 'album:7', 1, NULL, 1, 'track:9', 4);

INSERT INTO catalog.track_facets VALUES
    ('tag', 'dubstep', 'dubstep', 2),
    ('tag', 'uk garage', 'uk garage', 1),
    ('tag', 'post-punk', 'post-punk', 1),
    ('label', 'hyperdub', 'Hyperdub', 2),
    ('label', 'melodiya', 'Мелодия', 1);
