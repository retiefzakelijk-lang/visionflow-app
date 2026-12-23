-- Sessions: remember where each session came from, so people can recognise and end them.
ALTER TABLE refresh_tokens ADD COLUMN ip text;

-- Audit log: a hash chain. Each new row stores the hash of the row before it, so a changed or
-- removed row shows up when the chain is checked. Rows written before this migration have no hash
-- and sit outside the chain. Updates and deletes are already refused by triggers.
CREATE SEQUENCE audit_logs_chain_seq;
ALTER TABLE audit_logs ADD COLUMN seq bigint, ADD COLUMN prev_hash text, ADD COLUMN row_hash text;
CREATE UNIQUE INDEX audit_logs_seq ON audit_logs(seq) WHERE seq IS NOT NULL;

CREATE FUNCTION audit_hash(prev text, r audit_logs) RETURNS text AS $$
  SELECT encode(sha256(convert_to(
    prev || '|' || r.seq::text || '|' || r.id::text || '|' || COALESCE(r.actor_user_id::text, '') || '|' || r.actor_role || '|' ||
    r.action || '|' || r.subject_type || '|' || COALESCE(r.subject_id::text, '') || '|' || r.metadata::text || '|' ||
    COALESCE(r.ip, '') || '|' || extract(epoch FROM r.created_at)::text, 'UTF8')), 'hex');
$$ LANGUAGE sql IMMUTABLE;

CREATE FUNCTION audit_chain() RETURNS trigger AS $$
DECLARE prev text;
BEGIN
  -- One writer at a time, held until the writing transaction ends, so the chain order is the commit order.
  PERFORM pg_advisory_xact_lock(7203001);
  SELECT row_hash INTO prev FROM audit_logs WHERE row_hash IS NOT NULL ORDER BY seq DESC LIMIT 1;
  NEW.seq := nextval('audit_logs_chain_seq');
  NEW.prev_hash := COALESCE(prev, 'genesis');
  NEW.row_hash := audit_hash(NEW.prev_hash, NEW);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_logs_chain BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION audit_chain();
