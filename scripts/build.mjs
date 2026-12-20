import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { eggClips } from "../assets/egg-clips.js";
import { archivedSongIds, publicCatalog } from "./archived-songs.mjs";
import { songAlias } from "../assets/song-links.js";
import { songSummary } from "../assets/song-summary.js";
import { codeVersion } from "./code-version.mjs";
import { lyricPronunciations } from "./lyric-pronunciations.mjs";
import { performanceTranscripts } from "./performance-transcripts.mjs";
import artwork from "../assets/artwork-catalog.js";
import videos from "../assets/song-videos.js";
import { buildArtworkPreviews } from "./artwork-previews.mjs";
const root = path.resolve(import.meta.dirname, "..");
const output = path.join(root, "dist");
const updatedAt = new Date();
const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles",
  month: "short", day: "2-digit", year: "numeric",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "short",
}).formatToParts(updatedAt).map(({ type, value }) => [type, value]));
const updatedLabel = `${parts.month}-${parts.day}-${parts.year} ${parts.hour}:${parts.minute} ${parts.timeZoneName}`;
const stamp = `<small class="deployment-stamp">Updated at <time datetime="${updatedAt.toISOString()}">${updatedLabel}</time></small>`;
// Only this exact generated directory may be replaced.
if (output !== path.resolve(root, "dist"))
  throw new Error("Invalid build destination");
const publicEntries = [
  "index.html",
  "404.html",
  "distonyc",
  "deetz",
  "admin",
  "queue",
  "lyrics",
  "mixtapes",
  "original-prompt",
  "notifications-sw.js",
  "assets",
  "catalog.json",
  "basis-songs.json",
  "fearhunger",
  "arabic",
  "oeuful",
  "audtism",
  "timeline",
  "sausage",
  "saxophone",
  "aci",
  "v9",
  "wiseau",
  "robots.txt",
  "staticwebapp.config.json",
];
// Read from the sources, before the hosting config is rewritten below.
const version = await codeVersion(root, publicEntries);
const sourceHosting = JSON.parse(await readFile(path.join(root, "staticwebapp.config.json"), "utf8"));
const releaseVideos = new Set(sourceHosting.routes
  .filter(({ route, redirect, statusCode }) => statusCode === 302 &&
    /^\/assets\/song-videos\/[^/]+\.mp4$/.test(route) &&
    redirect === `https://github.com/legauntt/yehry3/releases/download/song-videos-v1/${path.posix.basename(route)}`)
  .map(({ route }) => path.join(root, route.slice(1))));
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const file of publicEntries) {
  await stat(path.join(root, file));
  await cp(path.join(root, file), path.join(output, file), {
    recursive: true,
    // Production redirects these unchanged legacy clips to their checksum-verified
    // release copies, keeping the Azure bundle below the existing size limit.
    filter: source => !process.env.YEHRY3_ARCHIVE_URL || !releaseVideos.has(source),
  });
}
const posters = Object.values(videos).flatMap(video => video.poster ? [video.poster] : []);
await buildArtworkPreviews(root, output, [...Object.values(artwork), ...posters]);
const fullCatalog = JSON.parse(await readFile(path.join(root, "catalog.json"), "utf8"));
// Only the deploy sets this, so local builds and tests never depend on the network.
let catalog = fullCatalog;
if (process.env.YEHRY3_ARCHIVE_URL) {
  const archived = await archivedSongIds(process.env.YEHRY3_ARCHIVE_URL);
  if (!archived) console.warn("Could not read the archived songs from the studio API; building every catalog song.");
  else {
    try {
      catalog = publicCatalog(fullCatalog, archived);
    } catch (error) {
      console.warn(`${error.message}; building every catalog song.`);
    }
    if (catalog !== fullCatalog) {
      await writeFile(path.join(output, "catalog.json"), JSON.stringify(catalog, null, 2) + "\n");
      console.log(`Left ${fullCatalog.songs.length - catalog.songs.length} archived song(s) out of the build.`);
    }
  }
}
await mkdir(path.join(output, "songs"));
const transcripts = await performanceTranscripts(catalog.songs);
await mkdir(path.join(output, "lyric-transcripts"));
await writeFile(path.join(output, "assets", "lyric-transcripts.json"), JSON.stringify(transcripts.index));
for (const [name, transcript] of Object.entries(transcripts.files))
  await writeFile(path.join(output, "lyric-transcripts", name), JSON.stringify(transcript));
await writeFile(path.join(output, "assets", "lyric-pronunciations.json"), JSON.stringify(lyricPronunciations(catalog.songs)));
for (const song of catalog.songs) {
  if (!/^[a-z0-9-]{1,120}$/.test(song.id)) throw new Error("Invalid public song ID");
  await writeFile(path.join(output, "songs", `${song.id}.json`), JSON.stringify(song));
}
await writeFile(path.join(output, "catalog-summary.json"), JSON.stringify({ songs: catalog.songs.map(songSummary) }));
await writeFile(path.join(output, "egg-clips.json"), JSON.stringify({ clips: eggClips(catalog.songs) }));
// A long-lived tab compares this against the version baked into its own pages and
// offers a refresh only when the site's code changed. updatedAt keeps the footer
// stamp honest and orders builds; a song or clip publication moves it but not `code`.
await writeFile(path.join(output, "deployment.json"), JSON.stringify({ updatedAt: updatedAt.toISOString(), updatedLabel, code: version }));
const lyricsTemplate = await readFile(path.join(root, "lyrics/index.html"), "utf8");
const aliases = new Set();
const htmlEscape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character],
  );
for (const song of catalog.songs.filter((song) => song.lyrics?.text)) {
  const alias = songAlias(song);
  if (aliases.has(alias)) throw new Error(`Duplicate lyrics alias: ${alias}`);
  aliases.add(alias);
  const firstLine = song.lyrics.text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line && !/^\[[^\]]+]$/.test(line));
  const title = `${song.title} · Lyrics · yehry3`;
  const description = `“${firstLine || "Read the full lyric sheet."}” — lyrics and recording on yehry3.`;
  const canonical = `https://yehry3.app/lyrics/${alias}/`;
  const metadata = [
    `<link rel="canonical" href="${htmlEscape(canonical)}" />`,
    '<meta property="og:type" content="music.song" />',
    '<meta property="og:site_name" content="yehry3" />',
    `<meta property="og:title" content="${htmlEscape(title)}" />`,
    `<meta property="og:description" content="${htmlEscape(description)}" />`,
    `<meta property="og:url" content="${htmlEscape(canonical)}" />`,
    '<meta name="twitter:card" content="summary" />',
    `<meta name="twitter:title" content="${htmlEscape(title)}" />`,
    `<meta name="twitter:description" content="${htmlEscape(description)}" />`,
  ].join("\n    ");
  const html = lyricsTemplate
    .replace("<title>Song lyrics · yehry3</title>", `<title>${htmlEscape(title)}</title>`)
    .replace("</head>", `    ${metadata}\n  </head>`)
    .replace('<body data-page="lyrics">', `<body data-page="lyrics" data-song-id="${htmlEscape(song.id)}">`);
  const directory = path.join(output, "lyrics", alias);
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, "index.html"), html);
}
// Serve generated lyric pages directly, like song and Wiseau share pages.
// A route per song exceeds Azure's 20 KB limit as the catalog grows. New aliases
// that precede a build are recovered by the not-found page using the live catalog.
const hostingFile = path.join(output, "staticwebapp.config.json");
const hosting = JSON.parse(await readFile(hostingFile, "utf8"));
// Azure limits this file to 20 KB. Keep the generated artifact compact.
const hostingJson = JSON.stringify(hosting);
if (Buffer.byteLength(hostingJson) > 20000) throw new Error("Azure routing configuration exceeds 20 KB");
await writeFile(hostingFile, hostingJson);
// Every shared Tommy line gets its own copy of the share page at dist/wiseau/<id>/index.html,
// so a link preview (Discord, Slack, iMessage) quotes the line instead of the generic page.
// Azure serves that directory for /wiseau/<id>; a /wiseau/* rewrite would shadow it, so
// staticwebapp.config.json must not carry one (tests/wiseau.test.mjs checks both).
const wiseauTemplate = await readFile(path.join(root, "wiseau/index.html"), "utf8");
const wiseauTitle = "<title>Tommy says · yehry3</title>";
const wiseauDescription = /<meta[^>]*name="description"[^>]*>/;
if (!wiseauTemplate.includes(wiseauTitle) || !wiseauDescription.test(wiseauTemplate))
  throw new Error("wiseau/index.html lost the title or description that clip pages replace");
const wiseau = JSON.parse(await readFile(path.join(root, "wiseau/clips.json"), "utf8"));
for (const clip of wiseau.clips) {
  if (!/^[a-z0-9]{8}$/.test(clip.id)) throw new Error(`Invalid Tommy clip ID: ${clip.id}`);
  const seconds = Math.round(clip.duration);
  const quote = `“${clip.text}”`;
  const description = `${seconds} second${seconds === 1 ? "" : "s"} in the voice of ${
    clip.voice || "Tommy Wiseau"
  }, produced by a voice model. He never said this.`;
  const canonical = `https://yehry3.app/wiseau/${clip.id}`;
  const audio = `https://yehry3.app${clip.url}`;
  const metadata = [
    `<link rel="canonical" href="${htmlEscape(canonical)}" />`,
    '<meta property="og:type" content="music.song" />',
    '<meta property="og:site_name" content="Tommy says · yehry3" />',
    `<meta property="og:title" content="${htmlEscape(quote)}" />`,
    `<meta property="og:description" content="${htmlEscape(description)}" />`,
    `<meta property="og:url" content="${htmlEscape(canonical)}" />`,
    `<meta property="og:audio" content="${htmlEscape(audio)}" />`,
    '<meta property="og:audio:type" content="audio/mpeg" />',
    '<meta name="twitter:card" content="summary" />',
    `<meta name="twitter:title" content="${htmlEscape(quote)}" />`,
    `<meta name="twitter:description" content="${htmlEscape(description)}" />`,
  ].join("\n    ");
  // Function replacers keep "$&" and friends in a line from being read as replacement patterns.
  const html = wiseauTemplate
    .replace(wiseauTitle, () => `<title>${htmlEscape(`${quote} · Tommy says · yehry3`)}</title>`)
    .replace(wiseauDescription, () => `<meta name="description" content="${htmlEscape(description)}" />`)
    .replace("</head>", () => `    ${metadata}\n  </head>`);
  const directory = path.join(output, "wiseau", clip.id);
  await mkdir(directory);
  await writeFile(path.join(directory, "index.html"), html);
}
// Every published song gets dist/song/<id>/index.html. Link previews (Discord, Slack, iMessage)
// never run scripts or read a #fragment, so the shareable URL must be a real page carrying the
// OpenGraph metadata; the page then sends browsers to the collection with the song revealed.
// No /song/* rewrite may exist in staticwebapp.config.json, or Azure would shadow these pages.
const songTemplate = await readFile(path.join(root, "song-page.html"), "utf8");
const songTitle = "<title>Song · yehry3</title>";
const songDescription = /<meta[^>]*name="description"[^>]*>/;
if (!songTemplate.includes(songTitle) || !songDescription.test(songTemplate))
  throw new Error("song-page.html lost the title or description that song pages replace");
let songPages = 0;
for (const song of catalog.songs) {
  const minutes = Math.floor(song.duration / 60);
  const length = song.duration > 0 ? `${minutes}:${String(Math.round(song.duration % 60)).padStart(2, "0")}` : "";
  const firstLine = song.lyrics?.text
    ?.split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line && !/^\[[^\]]+]$/.test(line));
  const description = [
    firstLine ? `“${firstLine}”` : "",
    [length, "Tony C", song.authoredBy ? `authored by ${song.authoredBy}` : ""].filter(Boolean).join(" · "),
  ].filter(Boolean).join(" — ");
  const canonical = `https://yehry3.app/song/${song.id}/`;
  const metadata = [
    `<link rel="canonical" href="${htmlEscape(canonical)}" />`,
    '<meta property="og:type" content="music.song" />',
    '<meta property="og:site_name" content="yehry3" />',
    `<meta property="og:title" content="${htmlEscape(song.title)}" />`,
    `<meta property="og:description" content="${htmlEscape(description)}" />`,
    `<meta property="og:url" content="${htmlEscape(canonical)}" />`,
    ...(/^https:\/\//.test(song.url || "")
      ? [`<meta property="og:audio" content="${htmlEscape(song.url)}" />`, '<meta property="og:audio:type" content="audio/mpeg" />']
      : []),
    '<meta name="twitter:card" content="summary" />',
    `<meta name="twitter:title" content="${htmlEscape(song.title)}" />`,
    `<meta name="twitter:description" content="${htmlEscape(description)}" />`,
  ].join("\n    ");
  const html = songTemplate
    .replace(songTitle, () => `<title>${htmlEscape(`${song.title} · yehry3`)}</title>`)
    .replace(songDescription, () => `<meta name="description" content="${htmlEscape(description)}" />`)
    .replace("</head>", () => `    ${metadata}\n  </head>`)
    .replaceAll("{{song-id}}", htmlEscape(song.id))
    .replaceAll("{{song-title}}", () => htmlEscape(song.title));
  const directory = path.join(output, "song", song.id);
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, "index.html"), html);
  songPages++;
}
for (const file of await readdir(output, { recursive: true })) {
  if (!file.endsWith(".html")) continue;
  const destination = path.join(output, file);
  let html = await readFile(destination, "utf8");
  if (html.includes("/assets/site.css")) html = html.replace("<html ", "<html data-shared-theme ");
  html = html.replace("<head>", '<head>\n    <script src="/assets/theme.js"></script>');
  html = html.replace("</head>", '<link rel="stylesheet" href="/assets/halloween.css">\n    <script type="module" src="/assets/halloween.js"></script>\n  </head>');
  html = html.replace("</head>", '<link rel="stylesheet" href="/assets/theme.css">\n  </head>');
  if (html.includes('class="site-footer"')) {
    html = html.replace(/<span>\s*YEHRY3 · A little off the record\.\s*<\/span\s*>/i, '<span data-brand-footer>YEHRY3 · A little off the record.</span>');
    html = html.replace("</head>", '<script type="module" src="/assets/branding.js"></script>\n  </head>');
  }
  // The listening room sits on every page with the shared header, beside Fear & Hunger's own players, and on
  // the studio guide, Tommy's page, Œuful and the not-found page. Listening
  // experiments with their own isolated layouts are left out.
  const route = file.replaceAll("\\", "/");
  if (html.includes('class="site-header"') || ["fearhunger/index.html", "deetz/index.html", "404.html"].includes(route) || route.startsWith("wiseau/"))
    html = html.replace("</head>", '<link rel="stylesheet" href="/assets/listeners.css">\n    <script type="module" src="/assets/listeners.js"></script>\n  </head>');
  html = html.replace("</head>", `<meta name="yehry3-code" content="${version}" />\n    <link rel="stylesheet" href="/assets/deployment.css">\n    <script type="module" src="/assets/deployment.js"></script>\n  </head>`);
  html = html.includes("</footer>")
    ? html.replace("</footer>", `${stamp}\n    </footer>`)
    : html.replace("</body>", `<footer class="deployment-footer">${stamp}</footer>\n  </body>`);
  await writeFile(destination, html);
}
console.log(
  `Built static site in dist/ with ${aliases.size} shareable lyric pages, ${songPages} song pages and ${wiseau.clips.length} Tommy pages · Updated at ${updatedLabel} (public files only).`,
);
