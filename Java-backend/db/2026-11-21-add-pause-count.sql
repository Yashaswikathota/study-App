-- Number of times Pause was clicked during a study session.
-- spring.jpa.hibernate.ddl-auto=none, so run this once by hand:
--   psql -d study_companion -f Java-backend/db/2026-11-21-add-pause-count.sql
ALTER TABLE study_sessions
    ADD COLUMN IF NOT EXISTS pause_count integer NOT NULL DEFAULT 0;
