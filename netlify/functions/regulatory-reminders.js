// Daily Regulatory Checklist reminder email. Schedule is set in netlify.toml
// (14:00 UTC = 6 AM Pacific standard time / 7 AM daylight time).
import { runDaily } from "../shared/regulatory-reminders.js";

export const handler = async () => {
  try {
    const result = await runDaily();
    console.log("Regulatory reminders:", JSON.stringify(result));
    return { statusCode: 200, body: JSON.stringify(result) };
  } catch (e) {
    console.error("Regulatory reminders failed:", e.message);
    return { statusCode: 500, body: JSON.stringify({ error: e.message }) };
  }
};
