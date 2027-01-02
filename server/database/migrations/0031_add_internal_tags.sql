-- Interne tags zijn alleen zichtbaar na inloggen.
ALTER TABLE tags ADD COLUMN internal INTEGER NOT NULL DEFAULT 0 CHECK (internal IN (0, 1));
