import { test } from "node:test";
import assert from "node:assert/strict";
import videos from "../assets/song-videos.js";
import { videoVersions } from "../assets/song-video-versions.js";
import { matchesWatch, watchMode, watchButton } from "../assets/watch.js";
import { sleeveDirection, makePrompt, sourcePacket } from "../scripts/artwork-policy.mjs";
import { stat } from "node:fs/promises";

test("each active video belongs to exactly one Watch program", () => {
  for (const [id, video] of Object.entries(videos)) {
    assert.equal(matchesWatch(id, "films"), Boolean(video.fullLength));
    assert.equal(matchesWatch(id, "clips"), !video.fullLength);
    assert.equal(matchesWatch(id, "all"), true);
  }
  assert.equal(matchesWatch("no-video", "clips"), false);
  assert.equal(matchesWatch("no-video", "films"), false);
  assert.equal(matchesWatch("no-video", watchMode("unknown")), true);
});

test("pilot can be watched with sound, without replacing the original sleeve", async () => {
  const [id, video] = Object.entries(videos).find(([, v]) => v.treatment === "little-skip");
  const cuts = videoVersions(id);
  assert.deepEqual(cuts.map(v => [v.label, v.treatment]), [["A", "kitchen"], ["B", "little-skip"]]);
  for (const url of [cuts[0].src, video.src, video.captions, video.poster.src]) {
    assert.ok((await stat(new URL(".." + url, import.meta.url))).size);
  }
  assert.match(watchButton({id,title:"Song"}, String), /Clip · 0:21.*With sound/);
});

test("genre directions survive both artwork stages and keep the no-text instruction", () => {
  const directions = new Set();
  for (const genre of ["industrial", "comedy", "blues", "opera", "electronic", "folk"]) {
    const packet = sourcePacket({id: "song", songPlan:{genre}, lyrics:"A test song"});
    const direction = sleeveDirection(packet.song);
    directions.add(direction);
    for (const treatment of ["incubating","mature"]) {
      const prompt = makePrompt(packet,treatment);
      assert.ok(prompt.includes(direction));
      assert.match(prompt,/No text, letters/);
      assert.match(prompt,/64 pixels/);
    }
  }
  assert.equal(directions.size,6);
});
