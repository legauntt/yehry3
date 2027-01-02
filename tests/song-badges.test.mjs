import { test } from "node:test";
import assert from "node:assert/strict";
import { songBadges, voiceModelBadge } from "../assets/song-badges.js";
import { remixBadge, remixOrigin } from "../assets/remix-badge.js";

const source = { songId: "distonyc-aaaaaaaaaaaaaaaaaaaaaaaa", title: "The <original>" };

test('V9.1 keeps its voice identity without V9 checkpoint text', () => {
  for (const item of ['v9.1', { voiceModel: 'v9.1', voiceEpoch: 300 },
    { details: { voiceModel: 'v9.1' } }, { originalPrompt: { voiceModel: 'v9.1' } }]) {
    const html = voiceModelBadge(item);
    assert.match(html, /class="voice-model-badge v9-1"/);
    assert.match(html, /aria-label="Tony’s voice: V9\.1"/);
    assert.match(html, /voice-icons\/v9\.1\.svg" alt="" aria-hidden="true">V9\.1</);
    assert.doesNotMatch(html, /epoch|V6/);
  }
});

test('explicit V9 epochs follow the voice badge through requests and recordings', () => {
  for (const item of [{ voiceModel: 'v9', voiceEpoch: 100 },
    { details: { voiceModel: 'v9', voiceEpoch: 100 } },
    { originalPrompt: { voiceModel: 'v9', voiceEpoch: 100 } }])
  {
    assert.match(voiceModelBadge(item), />V9<span class="voice-epoch-number" aria-hidden="true">100<\/span>/);
    assert.match(voiceModelBadge(item), /title="Tony’s voice: V9 · epoch 100"/);
  }
  for (const item of [{ voiceModel: 'v7', voiceEpoch: 100 },
    { voiceModel: 'v8', voiceEpoch: '<img>' }])
    assert.doesNotMatch(voiceModelBadge(item), /epoch|<img>/);
  for (const item of [{ voiceModel: 'v9' }, { voiceModel: 'v9', voiceEpoch: '<img>' }, 'v9']) {
    const html = voiceModelBadge(item);
    assert.match(html, /title="Tony’s voice: V9"/);
    assert.doesNotMatch(html, /epoch|>300<|<img>/);
  }
});

test("the badge row keeps one shape for songs, queued requests and drafts", () => {
  const published = { id: "one", voiceModel: "v8", musicBackend: "eleven_music", remixOf: source };
  const queued = { id: "two", originalPrompt: { voiceModel: "v7", musicBackend: "local" }, remixOf: source };
  const draft = { id: "three", details: { voiceModel: "v7", musicBackend: "eleven_music", remixSource: source } };
  for (const item of [published, queued, draft]) {
    const html = songBadges(item);
    assert.match(html, /^<span class="song-badges">/);
    assert.match(html, /class="voice-model-badge/);
    assert.match(html, /class="music-backend-badge/);
    assert.match(html, /class="remix-badge"/);
  }
  assert.match(songBadges(published), /voice-icons\/v8\.svg" alt="" aria-hidden="true">V8</);
  assert.match(songBadges(queued), /voice-icons\/v7\.svg" alt="" aria-hidden="true">V7</);
  assert.match(songBadges(queued), />FREE</);
  assert.match(songBadges(published), />EMP</);
  assert.equal(songBadges(null), "");
});

test("an unlabeled recording keeps the established V6 voice and no invented generator", () => {
  const html = songBadges({ id: "legacy" });
  assert.match(html, /voice-model-badge"[^>]*><img[^>]*voice-icons\/v6\.svg" alt="" aria-hidden="true">V6</);
  assert.doesNotMatch(html, /music-backend-badge|remix-badge/);
  assert.match(voiceModelBadge("v7"), /voice-model-badge v7"/);
  assert.match(voiceModelBadge({ voiceModel: "V8" }), /voice-model-badge v8"[^>]*><img[^>]*voice-icons\/v8\.svg" alt="" aria-hidden="true">V8</);
  assert.match(voiceModelBadge({ originalPrompt: { voiceModel: "vdb" } }), /voice-model-badge vdb"[^>]*><img[^>]*voice-icons\/vdb\.svg" alt="" aria-hidden="true">VDB</);
});

test("a remix is marked from its frozen source, with the parent title escaped", () => {
  assert.equal(remixOrigin({ details: { remixSource: source } }), source);
  assert.equal(remixOrigin({ remixOf: { title: "No ID" } }), null);
  assert.equal(remixBadge({}), "");
  const html = remixBadge({ remixOf: source });
  assert.match(html, /title="Remix of “The &lt;original&gt;”"/);
  assert.equal(remixBadge({ remixOf: { songId: "x" } }), '<span class="remix-badge" title="Remix of another recording">Remix</span>');
});

test("a pitch badge marks songs and requests that recorded one, and only those", () => {
  const cases = [
    [{ id: "a", pitchRepair: "clean" }, "clean", "Clean"],
    [{ id: "b", originalPrompt: { generation: { pitchRepair: "haunted" } } }, "haunted", "Haunted"],
    [{ id: "c", details: { generation: { version: 1, pitchRepair: "wild" } } }, "wild", "Wild"],
  ];
  for (const [item, mode, label] of cases) {
    const html = songBadges(item);
    assert.match(html, new RegExp(`class="pitch-badge ${mode}"[^>]*aria-label="Tony’s pitch: ${label}">${label}<`));
  }
  assert.doesNotMatch(songBadges({ id: "older" }), /pitch-badge/);
  assert.doesNotMatch(songBadges({ id: "odd", pitchRepair: "possessed" }), /pitch-badge/);
  assert.doesNotMatch(songBadges({ id: "odd", pitchRepair: "toString" }), /pitch-badge/);
});
