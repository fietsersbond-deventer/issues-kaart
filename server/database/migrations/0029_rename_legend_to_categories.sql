-- SQLite past de verwijzing van issues naar de tabel zelf mee aan.
ALTER TABLE legend RENAME TO categories;
ALTER TABLE issues RENAME COLUMN legend_id TO category_id;

DROP INDEX IF EXISTS idx_issues_legend_id;
CREATE INDEX IF NOT EXISTS idx_issues_category_id ON issues(category_id);

UPDATE admin_sections SET section = 'categories' WHERE section = 'legends';
