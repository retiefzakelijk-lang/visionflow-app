-- ID document files are deleted after a retention period; the decision stays on the profile.
ALTER TABLE uploads DROP CONSTRAINT uploads_status_check;
ALTER TABLE uploads ADD CONSTRAINT uploads_status_check CHECK (status IN ('pending','uploaded','rejected','deleted'));
ALTER TABLE uploads ADD COLUMN deleted_at timestamptz;
