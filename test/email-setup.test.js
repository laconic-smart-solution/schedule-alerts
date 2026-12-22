import test from 'node:test';
import assert from 'node:assert/strict';
import { buildEmail, makeTransport } from '../src/mailer.js';
import { sendTest } from '../src/send-test-email.js';

const gmail = { SMTP_HOST: 'smtp.gmail.com', SMTP_PORT: '587', SMTP_USER: 'alerts@example.test', SMTP_PASSWORD: 'abcd efgh ijkl mnop' };

test('a Google app password works with or without its spaces', () => {
  assert.equal(makeTransport(gmail).options.auth.pass, 'abcdefghijklmnop');
  assert.equal(makeTransport({ ...gmail, SMTP_HOST: 'mail.example.test' }).options.auth.pass, 'abcd efgh ijkl mnop');
});
test('half-filled settings count as not set up', () => {
  assert.equal(makeTransport({ ...gmail, SMTP_PASSWORD: '' }), null);
  assert.equal(makeTransport({ ...gmail, SMTP_USER: '' }), null);
  assert.equal(makeTransport({ ...gmail, SMTP_USER: '', SMTP_PASSWORD: '' }), null);
  assert.ok(makeTransport({ SMTP_HOST: 'relay.example.test' }), 'a server without a login is allowed');
});
test('emails leave out a link that opens only on this computer', () => {
  const row = { id: 1, created_at: 1, deadline_id: 9, lang: 'en', name_en: 'Visa', email: 'a@example.test', user_name: 'A', due_date: '2027-01-05', due_time: null };
  assert.doesNotMatch(buildEmail(row, 1, { baseUrl: 'http://localhost:3000' }).text, /localhost/);
  assert.match(buildEmail(row, 1, { baseUrl: 'https://alerts.example.test' }).text, /https:\/\/alerts\.example\.test\/deadlines\/9/);
});
test('the test email goes to the sender and problems are explained without the password', async () => {
  const sent = [];
  assert.match(await sendTest(gmail, { sendMail: async (m) => sent.push(m) }), /alerts@example\.test/);
  assert.equal(sent[0].to, gmail.SMTP_USER);
  assert.match(await sendTest({}), /not filled in/);
  const refused = await sendTest(gmail, { sendMail: async () => { throw Object.assign(new Error(`bad ${gmail.SMTP_PASSWORD}`), { code: 'EAUTH' }); } });
  assert.match(refused, /did not accept/);
  assert.doesNotMatch(refused, /abcd/);
  assert.match(await sendTest(gmail, { sendMail: async () => { throw Object.assign(new Error('x'), { code: 'ESOCKET' }); } }), /could not be reached/);
});
