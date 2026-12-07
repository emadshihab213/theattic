/* The Attic gift vouchers: shared code for the check page and the voucher maker.
   A code is 6 characters, e.g. K7QM3X, from an alphabet with no 0, O, 1 or I.
   Hidden inside its 30 bits: amount (2 bits), issue day (12 bits, days since
   1 Jan 2026), a random part (5 bits) and an 11-bit check. Changing any
   character makes the check fail (a random guess passes about 1 in 2,000). */
const VOUCHER = (() => {
  const KEY = "vgtmAfJ0gzDFfrgtFYwsi1-d";
  const ABC = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const AMOUNTS = ["30", "40", "50"];
  const VALID_MONTHS = 2;
  const EPOCH = new Date(2026, 0, 1);

  async function bits(text, n) {
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(KEY + "|" + text)));
    return ((h[0] << 24 | h[1] << 16 | h[2] << 8 | h[3]) >>> 0) >>> (32 - n);
  }
  const dayOf = d => Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - EPOCH) / 864e5);
  const dateOfDay = n => new Date(EPOCH.getFullYear(), EPOCH.getMonth(), EPOCH.getDate() + n);
  function addMonths(d, n) {
    const t = new Date(d.getFullYear(), d.getMonth() + n, 1);
    const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
    t.setDate(Math.min(d.getDate(), last));
    return t;
  }
  const pad = n => String(n).padStart(2, "0");
  const fmt = d => pad(d.getDate()) + " / " + pad(d.getMonth() + 1) + " / " + d.getFullYear();
  function today() { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); }

  async function encode(payload) {           // payload: 19 bits
    const check = await bits("c" + payload, 11);
    const mask = await bits("m" + check, 19);
    let v = check * 524288 + ((payload ^ mask) >>> 0); // check << 19, kept as a safe integer
    let s = "";
    for (let i = 0; i < 6; i++) { s = ABC[v % 32] + s; v = Math.floor(v / 32); }
    return s;
  }

  // amt: "30" | "40" | "50"; issue: Date; rnd: optional 0..31
  async function make(amt, issue, rnd) {
    const a = AMOUNTS.indexOf(amt), day = dayOf(issue);
    if (a < 0 || day < 0 || day > 4095) throw new Error("amount or date out of range");
    if (rnd === undefined) { const r = new Uint8Array(1); crypto.getRandomValues(r); rnd = r[0] % 32; }
    return encode((a << 17) | (day << 5) | rnd);
  }

  const clean = s => String(s || "").toUpperCase().replace(/[^0-9A-Z]/g, "");

  // Returns {ok:false, reason} or {ok:true, code, amount, issue, until, status, daysLeft}
  async function read(input) {
    const raw = clean(input);
    if (raw.length !== 6) return { ok: false, reason: "format" };
    let v = 0;
    for (const ch of raw) { const i = ABC.indexOf(ch); if (i < 0) return { ok: false, reason: "fake" }; v = v * 32 + i; }
    const check = Math.floor(v / 524288), low = v % 524288;
    const payload = (low ^ await bits("m" + check, 19)) >>> 0;
    if (await bits("c" + payload, 11) !== check) return { ok: false, reason: "fake" };
    const a = payload >> 17, day = (payload >> 5) & 4095;
    if (a > 2) return { ok: false, reason: "fake" };
    const issue = dateOfDay(day), now = today(), until = addMonths(issue, VALID_MONTHS);
    const daysLeft = Math.round((until - now) / 864e5);
    let status = "valid";
    if (issue > now) status = "future";
    else if (daysLeft < 0) status = "expired";
    return { ok: true, code: raw, amount: AMOUNTS[a], issue, until, status, daysLeft };
  }

  return { make, read, clean, addMonths, fmt, today, VALID_MONTHS, AMOUNTS };
})();
