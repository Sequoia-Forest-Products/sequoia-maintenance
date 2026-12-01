// Regulatory Checklist email reminders — shared by the daily scheduled function
// (netlify/functions/regulatory-reminders.js) and the Settings "Send test email" button (api.js).
//
// Mail goes out through a Google Workspace mailbox over Gmail SMTP using an app password.
// Netlify env vars:
//   GMAIL_USER          the sending mailbox, e.g. maintenance@sequoiafp.com
//   GMAIL_APP_PASSWORD  16-character app password for that mailbox
//   REMINDER_TO         optional fallback recipients (comma-separated) if none are set in the app
import nodemailer from "nodemailer";

const SUPABASE_URL  = "https://kfjykimfkeyvuphkiouv.supabase.co";
const SUPABASE_ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtmanlraW1ma2V5dnVwaGtpb3V2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODM1MjMwNjgsImV4cCI6MjA5OTA5OTA2OH0.aV8PQIZUFXfrCFvHvhnaVGJ2Xlzbdi0fF0uYuZ4u7ZA";
const APP_URL       = "https://seq-maint-sys.netlify.app";
const OVERDUE_REPEAT_DAYS = 7;

async function sb(path, { method = "GET", body } = {}) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: { apikey: SUPABASE_ANON, Authorization: `Bearer ${SUPABASE_ANON}`,
      "Content-Type": "application/json", Prefer: "return=minimal" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new Error(`Supabase ${method} ${path}: ${r.status} ${await r.text()}`);
  return method === "GET" ? r.json() : null;
}

// "Today" at the mill, not in UTC
export const pacificToday = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
const daysBetween = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
const fmt = (d) => d ? new Date(d + "T00:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }) : "—";
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function getRecipients() {
  const rows = await sb("settings?id=eq.1&select=data");
  const fromApp = rows?.[0]?.data?.regulatory?.emails || [];
  const fromEnv = (process.env.REMINDER_TO || "").split(",").map(s => s.trim()).filter(Boolean);
  return [...new Set(fromApp.length ? fromApp : fromEnv)];
}

export async function getFilings() {
  return sb("regulatory_filings?select=*&order=next_due.asc.nullslast");
}

// Which items need an email today, and what to record so they aren't re-sent tomorrow
export function pickDue(filings, today = pacificToday()) {
  const overdue = [], dueSoon = [], updates = [];
  for (const f of filings) {
    const due = f.next_due?.slice(0, 10);
    if (!due) continue;
    const reminder = f.reminder_date?.slice(0, 10);
    if (today > due) {
      const last = f.overdue_notified_on?.slice(0, 10);
      // First overdue notice for this due date, then weekly until it's marked filed
      if (!last || last <= due || daysBetween(last, today) >= OVERDUE_REPEAT_DAYS) {
        overdue.push(f);
        updates.push({ id: f.id, overdue_notified_on: today });
      }
    } else if (reminder && today >= reminder && f.reminder_notified_for?.slice(0, 10) !== due) {
      dueSoon.push(f);
      updates.push({ id: f.id, reminder_notified_for: due });
    }
  }
  return { overdue, dueSoon, updates };
}

export function buildEmail({ overdue, dueSoon }, today = pacificToday(), { test = false } = {}) {
  const parts = [];
  if (overdue.length) parts.push(`${overdue.length} overdue`);
  if (dueSoon.length) parts.push(`${dueSoon.length} coming due`);
  const subject = (test ? "[TEST] " : "") + `Regulatory Checklist: ${parts.join(", ") || "nothing due"}`;

  const row = (f, color) => {
    const due = f.next_due.slice(0, 10);
    const n = daysBetween(today, due);
    const when = n < 0 ? `${-n} days overdue` : n === 0 ? "due today" : `due in ${n} days`;
    const site = /^https?:\/\//i.test(f.website || "")
      ? `<br><a href="${esc(f.website)}" style="color:#004C56">${esc(f.website.replace(/^https?:\/\//, "").replace(/\/$/, ""))}</a>` : "";
    return `<tr>
      <td style="padding:8px 10px;border-bottom:1px solid #DDD0C4;vertical-align:top"><b>${esc(f.item)}</b>
        <br><span style="color:#6B5448;font-size:12px">${esc(f.agency)}</span>${site}</td>
      <td style="padding:8px 10px;border-bottom:1px solid #DDD0C4;vertical-align:top;white-space:nowrap">
        <b>${fmt(due)}</b><br><span style="color:${color};font-size:12px;font-weight:bold">${when}</span></td>
      <td style="padding:8px 10px;border-bottom:1px solid #DDD0C4;vertical-align:top;color:#6B5448">${esc(f.cadence)}</td></tr>`;
  };
  const section = (title, items, color) => !items.length ? "" : `
    <h3 style="margin:20px 0 6px;font-size:14px;color:${color};border-left:4px solid ${color};padding-left:8px">${title}</h3>
    <table style="width:100%;border-collapse:collapse;font-size:13px">${items.map(f => row(f, color)).join("")}</table>`;

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#27211E;max-width:640px">
    <div style="font-weight:900;letter-spacing:2px;color:#AD4C25;font-size:12px">SEQUOIA FOREST PRODUCTS</div>
    <h2 style="margin:4px 0 8px;font-size:18px">Regulatory Checklist reminder</h2>
    ${test ? `<p style="background:#F0E8E0;padding:8px 10px;font-size:12px">This is a test. It shows what's currently due; it doesn't change when the real reminders go out.</p>` : ""}
    ${section("Overdue", overdue, "#902423")}
    ${section("Coming due", dueSoon, "#EE7425")}
    ${!overdue.length && !dueSoon.length ? `<p>Nothing is overdue or inside its reminder window.</p>` : ""}
    <p style="margin-top:20px"><a href="${APP_URL}" style="background:#EE7425;color:#fff;padding:8px 14px;border-radius:4px;text-decoration:none;font-weight:bold">Open the Work Planner</a></p>
    <p style="color:#9A8070;font-size:11px">When an item is done, open ⚖️ Regulatory and click ✓ Filed. That stops these reminders and sets the next due date.
    Overdue items repeat every ${OVERDUE_REPEAT_DAYS} days until filed.</p></div>`;

  const text = [
    "Regulatory Checklist reminder", "",
    ...(overdue.length ? ["OVERDUE:", ...overdue.map(f => `- ${f.item} (${f.agency}) — due ${fmt(f.next_due.slice(0, 10))}`), ""] : []),
    ...(dueSoon.length ? ["COMING DUE:", ...dueSoon.map(f => `- ${f.item} (${f.agency}) — due ${fmt(f.next_due.slice(0, 10))}`), ""] : []),
    `Open the Work Planner: ${APP_URL} > Regulatory, then click Filed when done.`,
  ].join("\n");
  return { subject, html, text };
}

export async function sendMail(to, { subject, html, text }) {
  const user = process.env.GMAIL_USER, pass = (process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, "");
  if (!user || !pass) throw new Error("Email isn't set up — GMAIL_USER and GMAIL_APP_PASSWORD must be set in Netlify env vars");
  if (!to.length) throw new Error("No reminder recipients — add some in Settings → Regulatory Reminders");
  const transport = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass } });
  await transport.sendMail({ from: `"SFP Work Planner" <${user}>`, to: to.join(", "), subject, html, text });
}

// The daily job: email anything newly due/overdue, then record it so it isn't repeated
export async function runDaily() {
  const today = pacificToday();
  const picked = pickDue(await getFilings(), today);
  if (!picked.overdue.length && !picked.dueSoon.length) return { sent: false, today };
  const to = await getRecipients();
  await sendMail(to, buildEmail(picked, today));
  for (const u of picked.updates) {
    const { id, ...fields } = u;
    await sb(`regulatory_filings?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: fields });
  }
  return { sent: true, today, to, overdue: picked.overdue.map(f => f.id), dueSoon: picked.dueSoon.map(f => f.id) };
}

// Settings "Send test email": everything currently overdue or in its window, without marking anything sent
export async function sendTest() {
  const today = pacificToday();
  const filings = await getFilings();
  const overdue = filings.filter(f => f.next_due && today > f.next_due.slice(0, 10));
  const dueSoon = filings.filter(f => f.next_due && today <= f.next_due.slice(0, 10) && f.reminder_date && today >= f.reminder_date.slice(0, 10));
  const to = await getRecipients();
  await sendMail(to, buildEmail({ overdue, dueSoon }, today, { test: true }));
  return { sent: true, to };
}
