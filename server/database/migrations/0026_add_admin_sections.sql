-- Welke beheeronderdelen gewone gebruikers mogen gebruiken; admins mogen alles.
-- Standaard zoals vóór deze instelling: alleen importeren is voor admins.
CREATE TABLE IF NOT EXISTS admin_sections (
    section TEXT PRIMARY KEY,
    open_to_users INTEGER NOT NULL DEFAULT 0
);

INSERT OR IGNORE INTO admin_sections (section, open_to_users) VALUES
    ('legends', 1),
    ('tags', 1),
    ('texts', 1),
    ('import', 0);
