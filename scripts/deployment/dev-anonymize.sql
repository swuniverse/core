-- Macht aus einer frischen Kopie der Produktionsdatenbank Testdaten. Nur über dev-server.sh ausführen.
-- Aufruf: psql -v password_hash=<bcrypt> -f dev-anonymize.sql
\set ON_ERROR_STOP on
BEGIN;
SELECT current_database() NOT IN ('swu_import', 'swu_release_test') AS wrong_database \gset
\if :wrong_database
DO $$ BEGIN RAISE EXCEPTION 'Anonymisierung ist nur in swu_import erlaubt'; END $$;
\endif

-- Zugangsdaten, Überwachung, Kommunikation und Texte, in denen Spielernamen stehen.
-- Ohne CASCADE: Eine neue abhängige Tabelle soll hier auffallen.
TRUNCATE
  account_tokens, blocked_users, user_locks, profile_visits, ignore_list,
  ma_access, ma_flow, ma_review, ma_log,
  messages, user_message_folders, notes, admin_broadcast_deliveries, order_broadcasts, order_broadcast_acks,
  holonet_posts, holonet_post_characters, holonet_comments, holonet_ratings, holonet_checkpoints, plot_post_requests,
  alliance_forum_topics, alliance_forum_posts, alliance_chronicle_entries, alliance_diplomacy_chronicle_entries,
  alliance_diplomacy_notifications, alliance_applications,
  trade_shoutbox_entries, game_events, colony_events, prestige_history_entries,
  colony_scans, spacecraft_scan_results, ship_log_entries, ship_log_scans, ship_distress_signals, spacecraft_buoys;

UPDATE users SET
  username = 'spieler-' || id, "displayName" = NULL, "displayNameMarkup" = NULL,
  email = 'spieler-' || id || '@dev.invalid', "passwordHash" = :'password_hash',
  "refreshToken" = NULL, "emailVerificationTokenHash" = NULL,
  "emailVerificationExpiresAt" = NULL, "emailVerificationSentAt" = NULL,
  avatar = NULL, description = NULL
WHERE NOT "isNpc";

UPDATE user_characters SET name = 'Charakter ' || id, description = '', avatar = NULL;
UPDATE rpg_plots SET title = 'Plot ' || id, description = '';
UPDATE contacts SET comment = '';
UPDATE alliances SET description = '', homepage = '', "bannerKey" = NULL;
UPDATE alliance_forum_boards SET "deletedByName" = NULL;
UPDATE alliance_relationships SET contract = '';
UPDATE alliance_relationship_proposals SET contract = '';
UPDATE alliance_relationship_change_proposals SET contract = '';
UPDATE colony_changeable SET "colonyMessage" = NULL;
UPDATE colony_stats SET "colonyMessage" = NULL;

-- Bricht ab, wenn eine spätere Migration neue personenbezogene Spalten einführt, die oben fehlen.
DO $$
DECLARE field record; filled boolean;
BEGIN
  FOR field IN
    SELECT c.table_name, c.column_name FROM information_schema.columns c
    JOIN information_schema.tables t USING (table_schema, table_name)
    WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE' AND c.table_name <> 'users'
      AND c.column_name ~* '(email|password|token|username|(author|actor|subject|deletedby)name|^browser$|^network$|^ip$|ipaddress|useragent)'
  LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I WHERE %I IS NOT NULL)', field.table_name, field.column_name) INTO filled;
    IF filled THEN
      RAISE EXCEPTION 'Nicht anonymisiert: %.%', field.table_name, field.column_name;
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM users WHERE NOT "isNpc" AND (email NOT LIKE '%@dev.invalid' OR "refreshToken" IS NOT NULL)) THEN
    RAISE EXCEPTION 'Nicht anonymisiert: users';
  END IF;
END $$;
COMMIT;
-- Alte Zeilenversionen mit den Originaldaten auch von der Platte entfernen.
VACUUM FULL users, user_characters, rpg_plots, contacts, alliances, alliance_forum_boards, alliance_relationships,
  alliance_relationship_proposals, alliance_relationship_change_proposals, colony_changeable, colony_stats;
