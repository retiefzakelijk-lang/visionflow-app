-- The platform fee is taken out of the agreed price instead of being added on top.
-- A business that agrees AED 750 pays AED 750; the creator receives the price minus the fee.
-- Deals already paid keep their own fee_calculations snapshot and are not affected.
UPDATE platform_settings
   SET value = jsonb_set(value, '{mode}', '"creator_pays_fee"'), updated_at = now()
 WHERE key = 'fees' AND value->>'mode' = 'business_pays_fee';
