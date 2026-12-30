CREATE FUNCTION only_added() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Rows in % are only ever added', TG_TABLE_NAME; END $$;--> statement-breakpoint
CREATE TRIGGER only_added BEFORE UPDATE OR DELETE ON moves FOR EACH ROW EXECUTE FUNCTION only_added();--> statement-breakpoint
CREATE TRIGGER only_added BEFORE UPDATE OR DELETE ON log FOR EACH ROW EXECUTE FUNCTION only_added();
