-- Het woord voor een onderwerp, per afdeling instelbaar (bijv. "knelpunt" of "aandachtspunt")
INSERT OR IGNORE INTO text (key, text, text_type) VALUES ('issue.singular', 'onderwerp', 'plain');
INSERT OR IGNORE INTO text (key, text, text_type) VALUES ('issue.plural', 'onderwerpen', 'plain');
