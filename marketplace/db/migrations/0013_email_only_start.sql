-- Launch with email verification only. Phone verification (SMS / WhatsApp) stays built and can be
-- switched on in Admin settings once a messaging provider is connected.
UPDATE platform_settings SET value = value || '{"requirePhoneVerification": false}'::jsonb WHERE key = 'compliance';
