// Outgoing mail: the links for confirming an email address and for resetting a password.
// Sent over SMTP through Amazon SES, the same way Crown sends. Off until its settings are in .env:
//   SMTP_HOST   for example email-smtp.us-east-2.amazonaws.com
//   SMTP_PORT   587 unless told otherwise
//   SMTP_USER   the SMTP user name SES gave you
//   SMTP_PASS   its SMTP password
//   MAIL_FROM   an address on a domain SES has verified, for example no-reply@blackcrownvxj.com
// The mail library is loaded on first use, so a server that has not installed it yet still starts.
export function startMail({ env = process.env, log = console.log, transport = null } = {}) {
  const host = String(env.SMTP_HOST || "").trim(), port = Number(env.SMTP_PORT) || 587, user = String(env.SMTP_USER || "").trim(), pass = String(env.SMTP_PASS || ""), from = String(env.MAIL_FROM || "").trim();
  const missing = transport ? [] : [["SMTP_HOST", host], ["SMTP_USER", user], ["SMTP_PASS", pass], ["MAIL_FROM", /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(from)]].filter((x) => !x[1]).map((x) => x[0]);
  const on = !missing.length;
  let tx = transport, last = null;
  async function send({ to, subject, text, headers }) {
    if (!on) return { ok: false, reason: "off" };
    try {
      if (!tx) { const { default: nodemailer } = await import("nodemailer"); tx = nodemailer.createTransport({ host, port, secure: port === 465, auth: { user, pass } }); }
      await tx.sendMail({ from: `Karasu <${from || "no-reply@karasu.test"}>`, to, subject, text, ...(headers ? { headers } : {}) });
      last = { at: Date.now(), ok: true }; return { ok: true };
    } catch (e) {
      const why = e && e.code === "ERR_MODULE_NOT_FOUND" ? "the mail library is not installed. Run npm ci in the karasu folder" : String((e && e.message) || e).replace(pass || "\u0000", "[password]").slice(0, 180);
      last = { at: Date.now(), ok: false, reason: why }; log(`[mail] not sent: ${why}`); return { ok: false, reason: "failed" };
    }
  }
  if (on && !transport) log(`[mail] on. Sending as ${from} through ${host}.`);
  return { on, missing, send, status: () => ({ on, missing, last }) };
}
