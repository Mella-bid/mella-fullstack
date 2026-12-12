// Loaded before every e2e test file. Uses a SEPARATE database so tests never touch dev data.
process.env.NODE_ENV = 'test';
// Point TEST_DATABASE_URL at a throw-away database, e.g. postgresql://USER:PASSWORD@localhost:5432/mella_test?schema=public
if (!process.env.TEST_DATABASE_URL) throw new Error('Set TEST_DATABASE_URL to a disposable Postgres database before running e2e tests.');
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.JWT_ACCESS_SECRET = 'test-only-secret-0123456789abcdef0123456789abcdef';
process.env.CORS_ORIGINS = 'http://localhost:3000';
process.env.COOKIE_SECURE = 'false';
process.env.LOGIN_MAX_ATTEMPTS = '5';
process.env.LOGIN_LOCK_MINUTES = '15';
process.env.LOGIN_ACCOUNT_MAX_ATTEMPTS = '50';
// One proxy hop, so tests can sign in "from" different addresses with X-Forwarded-For.
process.env.TRUST_PROXY = '1';
// A fake bot token: the Telegram tests sign their own Mini App data with it.
process.env.TELEGRAM_BOT_TOKEN = '123456789:AAFakeTokenForTestsOnly_abcdefghijklmnop';
process.env.UPLOAD_DIR = require('path').join(require('os').tmpdir(), 'mella-test-uploads');
