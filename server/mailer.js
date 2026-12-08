// The one place that talks to the email provider (today the Resend HTTP API, so there is nothing to install).
// It only delivers a finished message. What to send, to whom and when is decided by the email service in ./email.
// Three settings turn it on:
//   RESEND_API_KEY  the API key
//   MAIL_FROM       the sender, for example "Project Manager AI <no-reply@mail.yourdomain.com>"
//   SITE_URL        the public https address, used to build links. The request address is never trusted for this.
// Optional: RESEND_WEBHOOK_SECRET verifies the delivery, bounce and complaint events the provider posts back.
// Without all three, status().configured is false and the sign in page keeps the "ask support" route.
'use strict';

const status = () => {
  const key = process.env.RESEND_API_KEY || '', from = process.env.MAIL_FROM || '';
  const siteUrl = String(process.env.SITE_URL || '').trim().replace(/\/+$/, '');
  return { configured: !!(key && from && /^https:\/\/[^/\s]+$/i.test(siteUrl)), siteUrl, provider: 'resend', from_address: fromAddress(), from_domain: fromDomain(), webhook: !!process.env.RESEND_WEBHOOK_SECRET };
};

// "Name <a@b.com>" or "a@b.com" gives the bare address
function fromAddress() {
  const raw = String(process.env.MAIL_FROM || '').trim();
  const m = /<([^<>\s]+@[^<>\s]+)>/.exec(raw);
  const a = (m ? m[1] : raw).trim();
  return /^[^\s@]+@[^\s@]+$/.test(a) ? a : '';
}
const fromDomain = () => (fromAddress().split('@')[1] || '').toLowerCase();
// The sender shown to the reader: our address with the display name chosen in the super admin Email settings.
function fromHeader(name) {
  const addr = fromAddress();
  if (!addr) return String(process.env.MAIL_FROM || '');
  const n = String(name || '').replace(/[\r\n"<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  return n ? `${n} <${addr}>` : addr;
}

// tests replace this to capture a message without a network call
const api = { transport: null };

// message: { to, subject, text, html, replyTo, fromName, headers, tags }. Returns { sent: true, id }.
async function send(msg) {
  if (api.transport) { const r = await api.transport(msg); return r && typeof r === 'object' ? r : { sent: true }; }
  const key = process.env.RESEND_API_KEY;
  const body = { from: fromHeader(msg.fromName) || process.env.MAIL_FROM, to: [msg.to], subject: msg.subject, text: msg.text };
  if (msg.html) body.html = msg.html;
  if (msg.replyTo) body.reply_to = msg.replyTo;
  if (msg.headers && Object.keys(msg.headers).length) body.headers = msg.headers;
  if (Array.isArray(msg.tags) && msg.tags.length) body.tags = msg.tags.slice(0, 5).map((t) => ({ name: String(t.name).replace(/[^\w-]/g, '_').slice(0, 256), value: String(t.value).replace(/[^\w-]/g, '_').slice(0, 256) }));
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 10e3);
  try {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', signal: ctl.signal, headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) { const e = new Error('The mail service answered ' + r.status); e.status = r.status; throw e; }
    let id = null; try { id = (await r.json()).id || null; } catch (x) { /* no body */ }
    return { sent: true, id };
  } finally { clearTimeout(timer); }
}

module.exports = { status, send, api, fromAddress, fromDomain, fromHeader };
