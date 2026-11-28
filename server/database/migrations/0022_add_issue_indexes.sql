-- Filteren en tellen per categorie, en de ON DELETE RESTRICT-controle bij het verwijderen van een legenda
CREATE INDEX IF NOT EXISTS idx_issues_legend_id ON issues(legend_id);

-- Voorkomt een volledige tabelscan bij het verwijderen van een gebruiker
CREATE INDEX IF NOT EXISTS idx_issues_updated_by_user_id ON issues(updated_by_user_id);
CREATE INDEX IF NOT EXISTS idx_text_updated_by_user_id ON text(updated_by_user_id);

-- Dubbel: token is UNIQUE en heeft daarmee al een index
DROP INDEX IF EXISTS idx_refresh_tokens_token;

-- Dubbel: de primary key (issue_id, tag_id) begint al met issue_id
DROP INDEX IF EXISTS idx_issue_tags_issue_id;

-- Restant van een onderbroken run van migratie 0017
DROP TABLE IF EXISTS issue_tags_new;
