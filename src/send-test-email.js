// Sends one test email with the settings in .env. Started by test-email.cmd.
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { makeTransport } from './mailer.js';

export async function sendTest(env, transport = makeTransport(env)) {
  if (!transport || !env.SMTP_USER) return 'The email settings in .env are not filled in yet. Check SMTP_HOST, SMTP_USER and SMTP_PASSWORD, then save the file.';
  try {
    await transport.sendMail({
      from: env.MAIL_FROM || env.SMTP_USER, to: env.SMTP_USER, subject: 'Schedule Alerts: test email',
      text: 'Email works. Schedule Alerts can now send alerts.\n\nอีเมลใช้งานได้แล้ว',
    });
    return `Sent. Check the inbox of ${env.SMTP_USER}, and the spam folder too.`;
  } catch (e) {
    if (e.code === 'EAUTH') return 'The email server did not accept the address or app password. Use the 16-letter app password, not your normal password.';
    if (['ESOCKET', 'ECONNECTION', 'ETIMEDOUT', 'EDNS', 'ENOTFOUND'].includes(e.code)) return 'The email server could not be reached. Check the internet connection and SMTP_HOST.';
    return `The email was not sent (${e.code ?? 'unknown problem'}${e.responseCode ? `, ${e.responseCode}` : ''}).`;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(await sendTest(process.env));
