-- 003 filtered on `content IS NOT NULL`, so it copied nothing.
UPDATE notes SET content = body WHERE content IS NULL;