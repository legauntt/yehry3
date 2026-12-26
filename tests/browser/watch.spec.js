import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import videos from "../../assets/song-videos.js";

const clip = Object.keys(videos).find(id => videos[id].treatment === "little-skip");
const film = Object.keys(videos).find(id => videos[id].fullLength);
const catalog = JSON.parse(readFileSync(new URL("../../catalog.json", import.meta.url)));
const songs = [clip, film, catalog.songs.find(row => !videos[row.id]).id].map(id => ({
  ...catalog.songs.find(row => row.id === id), url: "/track.wav", votes: 0, adminPinned: false, feedback: {},
}));
const wav = Buffer.alloc(44 + 8000 * 2 * 60);
wav.write("RIFF"); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8);
wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32);
wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(wav.length - 44, 40);

for (const width of [1366, 375]) test(`watch, poster, playback and history at ${width}px`, async ({ page }, info) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.setViewportSize({ width, height: 850 });
  await page.route("**/track.wav", r => r.fulfill({ contentType: "audio/wav", body: wav }));
  await page.route("**/yehry3/**", r => {
    const path = new URL(r.request().url()).pathname;
    const json = path.endsWith("/catalog") || path.endsWith("/songs/summary") ? { songs } :
      path.endsWith("/catalog/state") ? { feedback: {} } : { inStudio: [], queued: [], recent: [] };
    return r.fulfill({ json });
  });
  await page.route("**/catalog-summary.json", r => r.fulfill({ json: { songs } }));
  // Test the real video dialog with local media, even for a remote film.
  const media = readFileSync(new URL("./fixtures/music-video.mp4", import.meta.url));
  await page.route("https://github.com/**", r => r.fulfill({ contentType: "video/mp4", body: media }));
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const tracks = page.locator("#tracks > article");
  await expect(tracks).toHaveCount(3);
  const first = page.locator(`#tracks [data-play="${clip}"]`);
  await first.click();
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await page.locator('[data-watch="films"]').click();
  await expect(tracks).toHaveCount(1);
  await expect(tracks).toHaveAttribute("data-id", film);
  await expect(page.locator("#track-count")).toContainText("1 film");
  await expect(tracks.locator("[data-video-open]")).toContainText("Film");
  await page.locator('[data-cut="clips"]').click();
  await expect(page).toHaveURL(/watch=clips/);
  await expect(tracks).toHaveAttribute("data-id", clip);
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await page.locator(".watch-switch").scrollIntoViewIfNeeded();
  await expect(page.locator(".hero")).toBeHidden();
  await page.screenshot({ path: info.outputPath("watch.png"), animations: "disabled" });
  await tracks.evaluate(node => node.scrollIntoView({ block: "center" }));
  const picture = await tracks.locator("[data-cover-open]").boundingBox();
  const control = await tracks.locator("[data-video-open]").boundingBox();
  const heading = await tracks.locator("h3").boundingBox();
  expect(control.y).toBeGreaterThanOrEqual(picture.y + picture.height);
  expect(heading.y).toBeGreaterThanOrEqual(control.y + control.height);
  await page.screenshot({ path: info.outputPath("poster.png") });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await tracks.locator("[data-cover-open]").click();
  await expect(page.locator(".cover-viewer img")).toHaveAttribute("src",videos[clip].poster.src);
  const version = page.locator("[data-cover-version]");
  await expect(version.last()).toHaveText("Film");
  await page.locator(".cover-viewer .is-current-version").click();
  await expect(page.locator(".cover-viewer img")).not.toHaveAttribute("src", videos[clip].poster.src);
  await page.locator("[data-cover-close]").click();
  await tracks.locator("[data-video-open]").click();
  const video = page.locator(".song-video-viewer video");
  await expect(video).toHaveAttribute("src", videos[clip].src);
  if (await video.evaluate(node => !!node.canPlayType('video/mp4; codecs="avc1.42E01E"'))) {
    await expect.poll(() => video.evaluate(node => node.currentTime)).toBeGreaterThan(0);
    await expect.poll(() => page.locator("#audio").evaluate(a => a.paused)).toBe(true);
    await video.evaluate(node => { node.currentTime = 7; });
    await expect.poll(() => video.evaluate(node => node.currentTime)).toBeGreaterThan(7);
    await video.evaluate(node => { node.textTracks[0].mode = "showing"; });
    await expect.poll(() => video.evaluate(node => node.textTracks[0]?.cues?.length)).toBe(9);
  }
  await page.locator('.song-video-versions [data-version="0"]').click();
  await expect(video).toHaveAttribute("src", /kitchen\.mp4$/);
  await expect(video.locator("track")).toHaveCount(0);
  await page.locator('.song-video-versions [data-version="1"]').click();
  await expect(video).toHaveAttribute("src", videos[clip].src);
  await expect(video.locator("track")).toHaveCount(1);
  await page.locator("[data-video-close]").click();
  await page.locator('[data-catalog-view="list"]').click();
  await expect(tracks.locator("[data-video-open]")).toBeVisible();
  await page.locator('#search').evaluate(node => {
    node.value = "missing";
    node.dispatchEvent(new Event("input"));
  });
  await expect(tracks).toHaveCount(0);
  await page.locator('#search').evaluate(node => {
    node.value = "";
    node.dispatchEvent(new Event("input"));
  });
  await expect(tracks).toHaveCount(1);
  await page.reload({ waitUntil:"domcontentloaded" });
  await expect(tracks).toHaveCount(1);
  await expect(tracks).toHaveAttribute("data-id", clip);
  await page.locator('[data-watch="all"]').click();
  await expect(tracks).toHaveCount(3);
  await page.goBack();
  await expect(tracks).toHaveAttribute("data-id", clip);
  await page.locator('[data-cut="films"]').click();
  await tracks.locator("[data-video-open]").click();
  await expect(video).toHaveAttribute("src", videos[film].src);
  await expect.poll(() => video.evaluate(v => !v.loop && !v.muted && !v.paused && v.currentTime > 0)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.locator(".song-video-viewer")).toBeHidden();
  expect(errors).toEqual([]);
});
