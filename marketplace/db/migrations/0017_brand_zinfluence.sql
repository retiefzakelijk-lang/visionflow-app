-- Product name is now Zinfluence. Only replaces the old default name; a name set by an admin is kept.
UPDATE platform_settings
   SET value = jsonb_set(value, '{name}', '"Zinfluence"')
 WHERE key = 'brand' AND value->>'name' = 'Creator Marketplace';
