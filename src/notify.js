import { one, run } from './db.js';

/**
 * Notification outbox. Every message is recorded once per idempotency key, so a cron retry
 * or a double click cannot send the same reminder twice.
 *
 * Providers: 'console' (development only), 'memory' (tests), 'resend' (email over HTTPS),
 * 'webhook' (WhatsApp or DLT-registered SMS through a provider gateway you configure).
 * Non-transactional messages (reminders, notices) are recorded as DRY_RUN unless dryRun is off.
 * Transactional messages (login codes) are always delivered.
 */

/**
 * @param {{
 *   db: import('node:sqlite').DatabaseSync,
 *   provider?: 'console'|'memory'|'resend'|'webhook',
 *   dryRun?: boolean,
 *   resendApiKey?: string,
 *   resendFrom?: string,
 *   webhookUrl?: string,
 *   webhookToken?: string,
 *   logger?: { log: Function },
 *   fetchImpl?: typeof fetch,
 * }} opts
 */
export function createNotifier({
  db,
  provider = 'console',
  dryRun = true,
  resendApiKey = '',
  resendFrom = 'Society Office <office@example.invalid>',
  webhookUrl = '',
  webhookToken = '',
  logger = console,
  fetchImpl = globalThis.fetch,
}) {
  const memory = [];
  const redactedLoginBody = 'One-time login code sent. The code is intentionally not retained.';

  // Remove codes written by earlier versions before this notifier is used. This also
  // protects future backups made from the upgraded database.
  run(db, "UPDATE notifications SET body = ?, error = NULL WHERE template = 'login_code'",
    redactedLoginBody);

  async function dispatch(msg) {
    if (provider === 'memory') {
      memory.push(msg);
      return;
    }
    if (provider === 'console') {
      logger.log(`[notify:${msg.channel}] to=${maskRecipient(msg.to)} ${msg.subject ? `subject="${msg.subject}" ` : ''}${msg.body}`);
      return;
    }
    if (provider === 'resend') {
      if (!resendApiKey) throw new Error('RESEND_API_KEY is not set');
      const res = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${resendApiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: resendFrom, to: [msg.to], subject: msg.subject || 'Society notice', text: msg.body }),
      });
      if (!res.ok) throw new Error(`Resend responded ${res.status}`);
      return;
    }
    if (provider === 'webhook') {
      if (!webhookUrl) throw new Error('NOTIFY_WEBHOOK_URL is not set');
      const res = await fetchImpl(webhookUrl, {
        method: 'POST',
        headers: { Authorization: `Bearer ${webhookToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel: msg.channel, to: msg.to, template: msg.template, body: msg.body }),
      });
      if (!res.ok) throw new Error(`Webhook responded ${res.status}`);
      return;
    }
    throw new Error(`Unknown notification provider: ${provider}`);
  }

  /**
   * Sends (or records a dry run of) one message.
   * @param {{ key: string, channel: 'email'|'sms'|'whatsapp', to: string, template: string, body: string, subject?: string, transactional?: boolean }} msg
   * @returns {Promise<{ status: 'SENT'|'DRY_RUN'|'FAILED'|'DUPLICATE' }>}
   */
  async function send(msg) {
    if (one(db, 'SELECT id FROM notifications WHERE idempotency_key = ?', msg.key)) {
      return { status: 'DUPLICATE' };
    }
    const shouldDeliver = msg.transactional === true || !dryRun;
    let status = 'DRY_RUN';
    let error = null;
    if (shouldDeliver) {
      try {
        await dispatch(msg);
        status = 'SENT';
      } catch (err) {
        status = 'FAILED';
        error = msg.template === 'login_code'
          ? 'Delivery failed; the login code was not retained.'
          : err.message;
      }
    }
    run(
      db,
      'INSERT INTO notifications (idempotency_key, channel, recipient, template, body, status, error, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      msg.key,
      msg.channel,
      msg.to,
      msg.template,
      msg.template === 'login_code' ? redactedLoginBody : msg.body,
      status,
      error,
      new Date().toISOString(),
    );
    return { status };
  }

  return { send, memory, provider };
}

/**
 * Hides most of a phone number or email in logs.
 * @param {string} to
 * @returns {string}
 */
export function maskRecipient(to) {
  if (to.includes('@')) {
    const [name, domain] = to.split('@');
    return `${name.slice(0, 2)}***@${domain}`;
  }
  return `${'*'.repeat(Math.max(0, to.length - 4))}${to.slice(-4)}`;
}
