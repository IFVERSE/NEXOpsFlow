-- Tables live in their own schema, so Supabase's public REST API does not expose them.
CREATE SCHEMA nexops;
REVOKE ALL ON SCHEMA nexops FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS nexops.docs(org_id text NOT NULL, kind text NOT NULL, id text NOT NULL,
  request_id text, data text NOT NULL, seq bigserial, PRIMARY KEY(org_id,kind,id));
CREATE INDEX IF NOT EXISTS docs_req ON nexops.docs(org_id,kind,request_id);
CREATE TABLE IF NOT EXISTS nexops.events(seq bigserial PRIMARY KEY, org_id text NOT NULL, ts double precision,
  request_id text, actor text, type text, data text, prev text, hash text);
CREATE INDEX IF NOT EXISTS events_org ON nexops.events(org_id,seq);
CREATE TABLE IF NOT EXISTS nexops.jobs(org_id text NOT NULL, request_id text NOT NULL, state text NOT NULL,
  worker text, lease_until double precision, dirty int NOT NULL DEFAULT 0, queued double precision,
  PRIMARY KEY(org_id,request_id));
CREATE TABLE IF NOT EXISTS nexops.members(org_id text NOT NULL, user_id text NOT NULL, role text NOT NULL,
  PRIMARY KEY(org_id,user_id));

-- Organisation isolation enforced by the database too. nexops.org is set per transaction;
-- '*' is used only by the queue worker and membership lookup.
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['docs','events','jobs','members'] LOOP
    EXECUTE format('ALTER TABLE nexops.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE nexops.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS org_isolation ON nexops.%I', t);
    EXECUTE format($p$CREATE POLICY org_isolation ON nexops.%I
      USING (current_setting('nexops.org', true) IN (org_id, '*')) WITH CHECK (current_setting('nexops.org', true) IN (org_id, '*'))$p$, t);
  END LOOP;
END $$;
REVOKE ALL ON ALL TABLES IN SCHEMA nexops FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA nexops FROM PUBLIC, anon, authenticated;
