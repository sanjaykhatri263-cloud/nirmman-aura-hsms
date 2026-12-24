import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deriveSubkey, parseMasterKey } from './crypto.js';

export const APP_VERSION = '1.0.0';
const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

/**
 * Reads configuration from environment variables and the two JSON files in config/.
 * Secrets come only from the environment. They are never written to disk or to logs.
 * @param {Record<string, string|undefined>} [env]
 */
/** Stable path bootstrap: intentionally does not read mutable society/rules JSON. */
export function resolveConfigPaths(env = process.env) {
  return {
    rootDir: ROOT,
    dataDir: resolve(env.HSMS_DATA_DIR || join(ROOT, 'data')),
    configDir: resolve(env.HSMS_CONFIG_DIR || join(ROOT, 'config')),
  };
}

/**
 * Reads configuration from environment variables and the two JSON files in config/.
 * Secrets come only from the environment. They are never written to disk or to logs.
 * @param {Record<string, string|undefined>} [env]
 */
export function loadConfig(env = process.env) {
  const { dataDir, configDir } = resolveConfigPaths(env);
  const port = Number(env.PORT || 3000);
  const publicUrl = (env.HSMS_PUBLIC_URL || `http://localhost:${port}`).replace(/\/+$/, '');
  return {
    rootDir: ROOT,
    publicDir: join(ROOT, 'public'),
    dataDir,
    configDir,
    dbPath: join(dataDir, 'hsms.db'),
    vaultDir: join(dataDir, 'vault'),
    backupDir: join(dataDir, 'backups'),
    lockPath: join(dataDir, 'server.lock'),
    host: env.HSMS_HOST || '127.0.0.1',
    port,
    publicUrl,
    cookieSecure: publicUrl.startsWith('https://'),
    production: env.NODE_ENV === 'production',
    masterKey: env.HSMS_MASTER_KEY ? parseMasterKey(env.HSMS_MASTER_KEY) : null,
    backupPassphrase: env.BACKUP_PASSPHRASE || '',
    backupMirrorDir: env.HSMS_BACKUP_MIRROR_DIR ? resolve(env.HSMS_BACKUP_MIRROR_DIR) : '',
    // Set only after an independently operated off-site copy and isolated restore have been evidenced.
    backupOffsiteVerified: env.HSMS_BACKUP_OFFSITE_VERIFIED === '1',
    backupObjectStore: {
      endpoint: env.HSMS_BACKUP_S3_ENDPOINT || '',
      bucket: env.HSMS_BACKUP_S3_BUCKET || '',
      region: env.HSMS_BACKUP_S3_REGION || '',
      accessKeyId: env.HSMS_BACKUP_S3_ACCESS_KEY_ID || '',
      secretAccessKey: env.HSMS_BACKUP_S3_SECRET_ACCESS_KEY || '',
      prefix: env.HSMS_BACKUP_S3_PREFIX || 'hsms',
      enabled: Boolean(env.HSMS_BACKUP_S3_ENDPOINT && env.HSMS_BACKUP_S3_BUCKET && env.HSMS_BACKUP_S3_REGION && env.HSMS_BACKUP_S3_ACCESS_KEY_ID && env.HSMS_BACKUP_S3_SECRET_ACCESS_KEY),
    },
    notify: {
      provider: env.NOTIFY_PROVIDER || 'console',
      dryRun: env.NOTIFY_DRY_RUN !== '0',
      resendApiKey: env.RESEND_API_KEY || '',
      resendFrom: env.RESEND_FROM || undefined,
      webhookUrl: env.NOTIFY_WEBHOOK_URL || '',
      webhookToken: env.NOTIFY_WEBHOOK_TOKEN || '',
    },
    society: readJson(join(configDir, 'society.json')),
    rules: readJson(join(configDir, 'rules.json')),
  };
}

/** @returns {Buffer} the master key, or a clear error telling the operator what to do */
export function requireMasterKey(config) {
  if (!config.masterKey) throw new Error('HSMS_MASTER_KEY is not set. Generate one with: npm run keygen');
  return config.masterKey;
}

/** Purpose-specific subkeys, so one secret never serves two purposes. */
export function subkeys(masterKey) {
  return {
    vault: deriveSubkey(masterKey, 'vault'),
    otp: deriveSubkey(masterKey, 'otp'),
    receipt: deriveSubkey(masterKey, 'receipt'),
  };
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}
