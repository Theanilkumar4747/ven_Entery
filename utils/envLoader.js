const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');

const SUPPORTED = ['dev', 'stage', 'prod'];

/**
 * Loads config/env/.env.<ENV> (ENV defaults to "stage") into process.env.
 * Fails fast if the env is unknown or BASE_URL is not configured.
 */
function loadEnv() {
  const env = (process.env.ENV || 'stage').toLowerCase();
  if (!SUPPORTED.includes(env)) {
    throw new Error(`Unknown ENV "${env}". Use one of: ${SUPPORTED.join(', ')}`);
  }

  const file = path.resolve(__dirname, '..', 'config', 'env', `.env.${env}`);
  if (!fs.existsSync(file)) throw new Error(`Env file not found: ${file}`);

  dotenv.config({ path: file, override: true, quiet: true });
  process.env.ENV = env;

  const url = process.env.BASE_URL;
  if (!url || url.includes('TODO')) {
    throw new Error(`BASE_URL not configured for ${env}. Set it in config/env/.env.${env}`);
  }
  return { env, baseURL: url };
}

module.exports = { loadEnv };
