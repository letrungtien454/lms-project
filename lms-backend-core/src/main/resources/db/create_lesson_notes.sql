-- Compatible with existing/legacy lesson_notes schema (student_id, video_timestamp, note_text)
-- Use this to create the table if missing, or to migrate an older table to the columns expected by the app.

CREATE TABLE IF NOT EXISTS lesson_notes (
    id BIGSERIAL PRIMARY KEY,
    student_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    lesson_id BIGINT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    video_timestamp INT NOT NULL DEFAULT 0,
    note_text TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Migrate older variants if they exist
ALTER TABLE lesson_notes ADD COLUMN IF NOT EXISTS note_text TEXT;
ALTER TABLE lesson_notes ADD COLUMN IF NOT EXISTS content TEXT;
UPDATE lesson_notes SET note_text = content WHERE note_text IS NULL AND content IS NOT NULL;
ALTER TABLE lesson_notes ALTER COLUMN note_text SET DEFAULT '';
UPDATE lesson_notes SET note_text = '' WHERE note_text IS NULL;

ALTER TABLE lesson_notes ADD COLUMN IF NOT EXISTS video_timestamp INT;
ALTER TABLE lesson_notes ADD COLUMN IF NOT EXISTS video_timestamp_seconds INT;
UPDATE lesson_notes SET video_timestamp = COALESCE(video_timestamp, video_timestamp_seconds, 0);
ALTER TABLE lesson_notes ALTER COLUMN video_timestamp SET DEFAULT 0;
UPDATE lesson_notes SET video_timestamp = 0 WHERE video_timestamp IS NULL;
ALTER TABLE lesson_notes ALTER COLUMN video_timestamp SET NOT NULL;

ALTER TABLE lesson_notes ADD COLUMN IF NOT EXISTS student_id BIGINT;
ALTER TABLE lesson_notes ADD COLUMN IF NOT EXISTS user_id BIGINT;
UPDATE lesson_notes SET student_id = COALESCE(student_id, user_id);
-- keep compatibility: do not force NOT NULL here if legacy rows are inconsistent

ALTER TABLE lesson_notes ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;
UPDATE lesson_notes SET created_at = CURRENT_TIMESTAMP WHERE created_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_lesson_notes_user_lesson ON lesson_notes (student_id, lesson_id);
CREATE INDEX IF NOT EXISTS idx_lesson_notes_user_created ON lesson_notes (student_id, created_at DESC);