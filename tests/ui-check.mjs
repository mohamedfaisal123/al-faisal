/**
 * End-to-end UI check for AL-Faisal.
 * Run against a live server:  node tests/ui-check.mjs
 * Env: APP=http://localhost:3100  SLUG=<room slug>  OUT=./screenshots
 */
import { chromium } from "playwright";
import fs from "node:fs";

const APP = process.env.APP || "http://localhost:3100";
const SLUG = process.env.SLUG;
const OUT = process.env.OUT || "./screenshots";
const MOBILE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
const DESKTOP = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };

fs.mkdirSync(OUT, { recursive: true });

const checks = [];
function check(name, ok, detail = "") {
  checks.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
}
async function shot(page, name, fullPage = false) {
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage });
}

const browser = await chromium.launch({
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
    "--autoplay-policy=no-user-gesture-required",
  ],
});

async function newContext(options, permissions = []) {
  const context = await browser.newContext(options);
  if (permissions.length) await context.grantPermissions(permissions, { origin: APP });
  return context;
}

/* ---------------------------------- mobile --------------------------------- */
const mobile = await newContext(MOBILE, ["microphone", "notifications"]);
const page = await mobile.newPage();
const consoleErrors = [];
page.on("console", (msg) => {
  if (msg.type() === "error") consoleErrors.push(msg.text());
});

// 1. login screen
await page.goto(APP + "/", { waitUntil: "networkidle" });
await shot(page, "mobile-01-login");
check("login screen renders", await page.getByRole("heading", { name: "غرفة المراسلات" }).isVisible());

// 2. deep link while logged out -> login -> room
await page.goto(`${APP}/room/${SLUG}`, { waitUntil: "networkidle" });
check("deep link redirects to login", page.url().includes("/?next="), page.url());
await page.fill("#email", "owner@example.com");
await page.fill("#name", "محمد فيصل");
await shot(page, "mobile-02-login-filled");
await page.getByRole("button", { name: "دخول" }).click();
await page.waitForURL(`**/room/${SLUG}`, { timeout: 15000 });
await page.waitForSelector(".msg", { timeout: 15000 });
check("after login lands in the room", page.url().includes(SLUG));

// 3. room with content
await page.waitForTimeout(1200);
await shot(page, "mobile-03-room-bottom");
const messageCount = await page.locator(".msg").count();
check("room shows seeded messages", messageCount >= 5, `${messageCount} messages`);
check("long slug in url", /\/room\/[A-Za-z0-9]{20,}/.test(page.url()), page.url());

// video element present and decodable
const videoState = await page.evaluate(async () => {
  const video = document.querySelector(".att-video video");
  if (!video) return null;
  if (video.readyState < 1) {
    await new Promise((resolve) => {
      video.addEventListener("loadedmetadata", resolve, { once: true });
      setTimeout(resolve, 6000);
    });
  }
  return { readyState: video.readyState, duration: video.duration, w: video.videoWidth, h: video.videoHeight };
});
check("inline video player has metadata", videoState && videoState.w > 0, JSON.stringify(videoState));

const imageState = await page.evaluate(() => {
  const img = document.querySelector(".att-image img");
  return img ? { complete: img.complete, w: img.naturalWidth, h: img.naturalHeight } : null;
});
check("inline image preview loaded", imageState && imageState.w > 0, JSON.stringify(imageState));

const pdfHref = await page.locator(".att-file").first().getAttribute("href");
check("pdf renders as download link", Boolean(pdfHref && pdfHref.endsWith(".pdf")), pdfHref || "");

check("mention highlight rendered", (await page.locator(".mention").count()) >= 2, `${await page.locator(".mention").count()} spans`);
check("muse badge", (await page.locator(".badge", { hasText: "Muse" }).count()) >= 1);
check("instinct badge", (await page.locator(".badge.dashed", { hasText: "Instinct" }).count()) >= 1);
check("instinct mail status line", (await page.locator(".msg-mail").count()) >= 1, await page.locator(".msg-mail").first().innerText());

// 4. scroll up to see attachments region
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight * 0.35));
await page.waitForTimeout(400);
await shot(page, "mobile-04-room-attachments");

// 5. mention autocomplete
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
const composer = page.getByLabel("نص الرسالة");
await composer.click();
await composer.type("@");
await page.waitForSelector(".mention-pop", { timeout: 5000 });
const candidates = await page.locator(".mention-item").allInnerTexts();
check("mention popup lists agents + members", candidates.length >= 3, candidates.join(" | "));
await shot(page, "mobile-05-mention-popup");
await composer.type("mu");
await page.waitForTimeout(300);
await shot(page, "mobile-06-mention-filtered");
await page.locator(".mention-item").first().click();
const composed = await composer.inputValue();
check("mention insert writes @handle", composed.startsWith("@muse"), composed);
await composer.fill("");

// 6. send a text message from the UI
await composer.type("رسالة اختبار من الواجهة: @muse راجع البند الثالث.");
await shot(page, "mobile-07-composer-filled");
await page.getByRole("button", { name: "إرسال" }).click();
await page.waitForTimeout(1500);
const lastText = await page.locator(".msg-body").last().innerText();
check("message sent from UI appears", lastText.includes("رسالة اختبار من الواجهة"), lastText.slice(0, 60));

// 7. voice recording
await page.getByRole("button", { name: "تسجيل صوتي" }).click();
await page.waitForSelector(".recording", { timeout: 8000 });
await page.waitForTimeout(2600);
await shot(page, "mobile-08-recording");
await page.getByRole("button", { name: "إرسال التسجيل" }).click();
await page.waitForSelector(".att-audio audio", { timeout: 25000 });
await page.waitForTimeout(800);
const audioState = await page.evaluate(() => {
  const audio = document.querySelector(".att-audio audio");
  return audio ? { src: audio.getAttribute("src"), readyState: audio.readyState } : null;
});
check("voice note uploaded and inline player shown", Boolean(audioState && audioState.src), JSON.stringify(audioState));
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await shot(page, "mobile-09-voice-note");

// 8. image upload from the device
await page.setInputFiles('input[type="file"]', "./fixtures/photo.jpg");
await page.waitForSelector(".pending .name", { timeout: 20000 });
await page.getByRole("button", { name: "إرسال" }).click();
await page.waitForTimeout(2000);
check("image uploaded from UI shows preview", (await page.locator(".att-image img").count()) >= 2);

// 9. polling: another client writes, this page should pick it up
const kareemLogin = await fetch(APP + "/api/auth/login", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ email: "kareem@example.com", name: "كريم منصور" }),
});
const cookie = kareemLogin.headers.get("set-cookie").split(";")[0];
const beforePoll = await page.locator(".msg").count();
await fetch(APP + "/api/messages", {
  method: "POST",
  headers: { "content-type": "application/json", cookie },
  body: JSON.stringify({ slug: SLUG, body: "رسالة من كريم عبر الـ polling: @owner هل وصل المحضر؟" }),
});
await page.waitForTimeout(6500);
const afterPoll = await page.locator(".msg").count();
check("polling picks up new message within ~5s", afterPoll > beforePoll, `${beforePoll} -> ${afterPoll}`);
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await shot(page, "mobile-10-polling");

// 10. members drawer
await page.getByRole("button", { name: "الأعضاء" }).click();
await page.waitForSelector(".drawer");
await page.waitForTimeout(400);
const memberRows = await page.locator(".drawer .member-row").count();
check("members drawer lists people and agents", memberRows >= 4, `${memberRows} rows`);
await shot(page, "mobile-11-members-drawer");
await page.getByRole("button", { name: "إغلاق" }).click();

// 11. notification permission button
const permissionBefore = await page.evaluate(() =>
  typeof Notification !== "undefined" ? Notification.permission : "unsupported"
);
await page.getByRole("button", { name: "تفعيل الإشعارات" }).click();
await page.waitForTimeout(600);
const permission = await page.evaluate(() =>
  typeof Notification !== "undefined" ? Notification.permission : "unsupported"
);
check(
  "notification permission button wired",
  permission === "granted" || permission === "denied",
  `before=${permissionBefore} after=${permission}`
);

// 12. not found screen
await page.goto(`${APP}/room/thisRoomDoesNotExistAtAll123`, { waitUntil: "networkidle" });
await page.waitForSelector(".notice", { timeout: 10000 });
await shot(page, "mobile-12-room-not-found");
check("unknown slug shows not-found screen", (await page.locator(".notice").innerText()).includes("غير موجودة"));

await mobile.close();

/* ------------------------------- infinite scroll ---------------------------- */
const scroll = await newContext(MOBILE);
const scrollPage = await scroll.newPage();
await scrollPage.goto(APP + "/", { waitUntil: "networkidle" });
await scrollPage.fill("#email", "owner@example.com");
await scrollPage.fill("#name", "محمد فيصل");
await scrollPage.getByRole("button", { name: "دخول" }).click();
await scrollPage.waitForSelector(".room-row", { timeout: 15000 });
await scrollPage.waitForTimeout(500);
await shot(scrollPage, "mobile-13-home-with-rooms");
const roomLinks = await scrollPage.locator(".room-row").count();
check("home lists rooms the user belongs to", roomLinks >= 1, `${roomLinks} rooms`);

await scrollPage.goto(`${APP}/new`, { waitUntil: "networkidle" });
await shot(scrollPage, "mobile-14-new-room");
await scrollPage.fill("#title", "قضية رقم ٤٤٢ — تحكيم");
await scrollPage.getByRole("button", { name: "إنشاء الغرفة" }).click();
await scrollPage.waitForSelector(".thread", { timeout: 15000 });
await scrollPage.waitForTimeout(800);
await shot(scrollPage, "mobile-15-room-empty");
check("new room opens with empty state", (await scrollPage.locator(".empty-state").count()) === 1);

const bulkSlug = scrollPage.url().split("/room/")[1];
const ownerCookie = (await (await fetch(APP + "/api/auth/login", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ email: "owner@example.com", name: "محمد فيصل" }),
})).headers.get("set-cookie")).split(";")[0];
for (let i = 1; i <= 45; i++) {
  await fetch(APP + "/api/messages", {
    method: "POST",
    headers: { "content-type": "application/json", cookie: ownerCookie },
    body: JSON.stringify({ slug: bulkSlug, body: `بند رقم ${i} من محضر الجلسة: متابعة تنفيذ الالتزامات التعاقدية.` }),
  });
}
await scrollPage.reload({ waitUntil: "networkidle" });
await scrollPage.waitForSelector(".msg", { timeout: 15000 });
await scrollPage.waitForTimeout(800);
const initial = await scrollPage.locator(".msg").count();
check("first page loads the newest 30 messages", initial === 30, `${initial} rendered`);
await scrollPage.evaluate(() => window.scrollTo(0, 0));
await scrollPage.waitForTimeout(2500);
const afterScroll = await scrollPage.locator(".msg").count();
check("infinite scroll loads older messages", afterScroll > initial, `${initial} -> ${afterScroll}`);
await shot(scrollPage, "mobile-16-infinite-scroll");
await scroll.close();

/* ---------------------------------- desktop -------------------------------- */
const desktop = await newContext(DESKTOP);
const desk = await desktop.newPage();
await desk.goto(APP + "/", { waitUntil: "networkidle" });
await shot(desk, "desktop-01-login");
await desk.fill("#email", "owner@example.com");
await desk.fill("#name", "محمد فيصل");
await desk.getByRole("button", { name: "دخول" }).click();
await desk.waitForSelector(".room-row", { timeout: 15000 });
await desk.waitForTimeout(500);
await shot(desk, "desktop-02-home");

await desk.goto(`${APP}/room/${SLUG}`, { waitUntil: "networkidle" });
await desk.waitForSelector(".msg", { timeout: 15000 });
await desk.waitForTimeout(1200);
await desk.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await desk.waitForTimeout(400);
await shot(desk, "desktop-03-room");
const asideVisible = await desk.locator("aside.members").isVisible();
check("desktop shows members column", asideVisible);

await desk.evaluate(() => window.scrollTo(0, document.body.scrollHeight * 0.35));
await desk.waitForTimeout(400);
await shot(desk, "desktop-04-room-attachments");

const deskComposer = desk.getByLabel("نص الرسالة");
await deskComposer.click();
await deskComposer.type("@");
await desk.waitForSelector(".mention-pop");
await shot(desk, "desktop-05-mention-popup");
await desk.keyboard.press("Escape");

// large video upload from the device (6.5 MB, over Vercel's 4.5 MB limit)
await desk.setInputFiles('input[type="file"]', "./fixtures/meeting-720p.mp4");
await desk.waitForTimeout(300);
await shot(desk, "desktop-06-upload-progress");
await desk.waitForSelector(".pending .name", { timeout: 60000 });
await desk.getByRole("button", { name: "إرسال" }).click();
await desk.waitForTimeout(3000);
const videoCount = await desk.locator(".att-video video").count();
check("6.5 MB video uploaded from the browser", videoCount >= 2, `${videoCount} video players`);
await desk.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await desk.waitForTimeout(600);
await shot(desk, "desktop-07-video-uploaded");

await desk.goto(`${APP}/new`, { waitUntil: "networkidle" });
await shot(desk, "desktop-08-new-room");
await desk.goto(`${APP}/room/thisRoomDoesNotExistAtAll123`, { waitUntil: "networkidle" });
await desk.waitForSelector(".notice");
await shot(desk, "desktop-09-not-found");
await desktop.close();

/* ------------------------------ removed member ----------------------------- */
const kick = await newContext(MOBILE);
const kickPage = await kick.newPage();
const victimLogin = await fetch(APP + "/api/auth/login", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ email: `omar${Date.now()}@example.com`, name: "عمر الشاذلي" }),
});
const victimCookie = victimLogin.headers.get("set-cookie").split(";")[0];
await fetch(APP + `/api/rooms/${SLUG}`, { headers: { cookie: victimCookie } });
await kickPage.context().addCookies([{ name: "af_session", value: decodeURIComponent(victimCookie.split("=")[1]), url: APP }]);
await kickPage.goto(`${APP}/room/${SLUG}`, { waitUntil: "networkidle" });
await kickPage.waitForSelector(".msg", { timeout: 15000 });
await shot(kickPage, "mobile-17-member-view");
const members = await (await fetch(APP + `/api/rooms/${SLUG}`, { headers: { cookie: ownerCookie } })).json();
const victim = members.members.find((m) => m.name === "عمر الشاذلي" && m.role === "member");
if (!victim) throw new Error("victim not found");
await fetch(APP + `/api/rooms/${SLUG}/members/${victim.id}`, { method: "DELETE", headers: { cookie: ownerCookie } });
await kickPage.waitForTimeout(6000);
const removedShown = (await kickPage.locator(".notice").count()) > 0;
check("removed member sees the removed screen after polling", removedShown);
await shot(kickPage, "mobile-18-removed");
await kick.close();

await browser.close();

const failed = checks.filter((c) => !c.ok);
console.log("\n" + JSON.stringify({ total: checks.length, failed: failed.length, consoleErrors: consoleErrors.slice(0, 5) }, null, 2));
fs.writeFileSync(`${OUT}/results.json`, JSON.stringify({ checks, consoleErrors }, null, 2));
process.exit(failed.length ? 1 : 0);
