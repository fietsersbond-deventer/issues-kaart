-- Een gebruiker die als laatste een sitetekst wijzigde, moet te verwijderen
-- zijn. SQLite kan een verwijzing niet aanpassen, dus de tabel wordt herbouwd.
BEGIN;

CREATE TABLE text_new (
    key TEXT PRIMARY KEY,
    text TEXT NOT NULL,
    text_type TEXT NOT NULL CHECK (text_type IN ('plain', 'rich', 'url')),
    updated_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- De subquery maakt een verwijzing naar een verdwenen gebruiker leeg
INSERT INTO text_new (key, text, text_type, updated_by_user_id, created_at, updated_at)
SELECT key, text, text_type,
    (SELECT id FROM users WHERE id = text.updated_by_user_id),
    created_at, updated_at
FROM text;

DROP TABLE text;
ALTER TABLE text_new RENAME TO text;
CREATE INDEX idx_text_updated_by_user_id ON text(updated_by_user_id);

COMMIT;
