import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';
import { logger } from './logger.js';

/**
 * Учебный «отправитель»: пишет ссылку восстановления в структурированный
 * лог и в файл logs/recovery-emails.log. В бою вместо этого вызывается SMTP.
 */
export async function sendRecoveryEmail(email, token) {
  const link = `/api/auth/reset?token=${encodeURIComponent(token)}`;
  logger.info('email.recovery.sent', {
    to: email,
    token,
    link,
    note: 'демо-отправитель: письмо сохранено в лог и в logs/recovery-emails.log',
  });

  try {
    await mkdir(config.logDir, { recursive: true });
    await appendFile(
      path.join(config.logDir, 'recovery-emails.log'),
      `${new Date().toISOString()} ${email} ${token}\n`,
    );
  } catch (error) {
    logger.error('email.recovery.write_failed', { message: error.message });
  }
}
