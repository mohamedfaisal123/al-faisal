import { chromium } from "playwright";
import fs from "node:fs";

const APP = process.env.APP || "http://localhost:3100";
const OUT = process.env.OUT || "./screenshots";
fs.mkdirSync(OUT, { recursive: true });
const checks = [];
const check = (name, ok, detail = "") => {
  checks.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
};
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });

const browser = await chromium.launch({
  args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
});

async function signup(page, email, name) {
  await page.goto(APP + "/", { waitUntil: "networkidle" });
  await page.fill("#email", email);
  await page.fill("#name", name);
  await page.getByRole("button", { name: "دخول" }).click();
  await page.waitForURL("**/space", { timeout: 20000 });
  await page.waitForSelector(".composer", { timeout: 20000 });
}

/* ---------------------------- owner first (admin) -------------------------- */
const d0 = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const o0 = await d0.newPage();
await signup(o0, "owner@example.com", "محمد فيصل");
await o0.waitForTimeout(800);
await d0.close();

/* ------------------------------- mobile, user A ---------------------------- */
const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
const p = await m.newPage();
const errors = [];
p.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });

await p.goto(APP + "/", { waitUntil: "networkidle" });
await shot(p, "mobile-01-landing");
check("landing renders signup form", await p.getByRole("heading", { name: "مساحة المراسلات" }).isVisible());

await signup(p, "kareem@example.com", "كريم منصور");
await p.waitForTimeout(1200);
await shot(p, "mobile-02-public-room");
check("lands in the public room", (await p.locator(".room-title").innerText()).includes("العامة"));
check("rooms list has public + private", (await p.locator(".room-tab").count()) === 2, `${await p.locator(".room-tab").count()} tabs`);

await p.getByLabel("نص الرسالة").fill("تحية طيبة للجميع، دي أول رسالة في الروم العامة.");
await p.getByRole("button", { name: "إرسال" }).click();
await p.waitForTimeout(1500);
check("message sent in public room", (await p.locator(".msg-body").last().innerText()).includes("أول رسالة"));

await p.locator(".rooms-toggle").click();
await p.waitForSelector(".drawer");
await p.waitForTimeout(400);
await shot(p, "mobile-03-rooms-drawer");
await p.locator(".drawer .room-tab").nth(1).click();
await p.waitForTimeout(1500);
await shot(p, "mobile-04-private-room");
check("switches to private room", (await p.locator(".room-title").innerText()).includes("رومي"));

await p.getByLabel("نص الرسالة").fill("@muse راجع الملف ده، ده خاص بيا لوحدي.");
await p.getByRole("button", { name: "إرسال" }).click();
await p.waitForTimeout(1500);
await shot(p, "mobile-05-private-mention");

await p.goto(APP + "/settings", { waitUntil: "networkidle" });
await p.waitForTimeout(600);
await shot(p, "mobile-06-settings");
await p.getByRole("button", { name: "توليد مفتاح جديد" }).click();
await p.waitForSelector(".key-value", { timeout: 15000 });
const keyText = await p.locator(".key-value").innerText();
check("agent key generated and shown once", keyText.startsWith("af_"), `${keyText.slice(0, 10)}…`);
await shot(p, "mobile-07-key-created");
await p.getByRole("button", { name: "حفظ التغييرات" }).click();
await p.waitForTimeout(800);
check("profile save shows confirmation", (await p.locator(".form-ok").count()) > 0);
await m.close();

/* --------------------------------- owner ---------------------------------- */
const d = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const o = await d.newPage();
await signup(o, "owner@example.com", "محمد فيصل");
await o.waitForTimeout(1200);
await shot(o, "desktop-01-public-room");
check("desktop shows rooms sidebar", await o.locator(".rooms-side").isVisible());

await o.goto(APP + "/admin", { waitUntil: "networkidle" });
await o.waitForSelector(".user-row", { timeout: 15000 });
await o.waitForTimeout(800);
await shot(o, "desktop-02-admin");
const rows = await o.locator(".user-row").count();
check("admin lists users", rows >= 2, `${rows} users`);
check("admin stats visible", (await o.locator(".stat").count()) === 4);

await o.goto(APP + "/settings", { waitUntil: "networkidle" });
await o.waitForTimeout(600);
await shot(o, "desktop-03-settings");
await d.close();

const failed = checks.filter((c) => !c.ok);
console.log(JSON.stringify({ total: checks.length, failed: failed.length, consoleErrors: errors.slice(0, 5) }, null, 2));
fs.writeFileSync(`${OUT}/results.json`, JSON.stringify({ checks, consoleErrors: errors }, null, 2));
await browser.close();
process.exit(failed.length ? 1 : 0);
