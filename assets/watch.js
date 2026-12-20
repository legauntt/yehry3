import videos from "./song-videos.js";

export const watchControls = `<div class="watch-switch" role="group" aria-label="Browse the collection">
  <button type="button" data-watch="all" aria-pressed="true">Listen</button>
  <button type="button" data-watch="films" aria-pressed="false"><svg width="18" height="14" viewBox="0 0 18 14" aria-hidden="true"><rect x="1" y="1" width="16" height="12" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M7 4L12 7L7 10Z" fill="currentColor"/></svg>Watch</button>
</div>
<div class="watch-program" hidden>
  <div class="watch-bill"><span>YEHRY3 PICTURES</span><strong id="watch-heading">Full films</strong></div>
  <div class="watch-cuts" role="group" aria-label="Video length">
    <button type="button" data-cut="films">Full films</button>
    <button type="button" data-cut="clips">Short clips</button>
  </div>
</div>`;

export function watchMode(value) {
  return ["films", "clips"].includes(value) ? value : "all";
}

export function matchesWatch(id, mode) {
  const video = videos[id];
  return mode === "all" || Boolean(video?.src && (mode === "films" ? video.fullLength : !video.fullLength));
}

export function watchButton(song, escape) {
  const video = videos[song.id];
  if (!video?.src) return "";
  const seconds = Math.round(video.duration || 15);
  const duration = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  const label = video.fullLength ? "Film" : "Clip";
  const sound = video.hasAudio ? "With sound" : video.audio ? "Chorus audio" : "Silent";
  return `<button type="button" class="watch-play" aria-haspopup="dialog" data-video-open="${escape(song.id)}"
    aria-label="Watch ${escape(song.title)} · ${duration} · ${sound}"><span aria-hidden="true">▶</span>${label} · ${duration}<small>${sound}</small></button>`;
}

export function updateWatch(main, mode) {
  const on = mode !== "all";
  main.querySelector(".watch-program").hidden = !on;
  main.querySelector("#watch-heading").textContent = mode === "films" ? "Full films" : "Short clips";
  main.querySelector("#collection-title").textContent = on ? "The screening room" : "Pick your next obsession.";
  main.querySelectorAll("[data-watch]").forEach(el => el.setAttribute("aria-pressed", String((el.dataset.watch !== "all") === on)));
  main.querySelectorAll("[data-cut]").forEach(el => el.setAttribute("aria-pressed", String(el.dataset.cut === mode)));
  main.querySelector("#play-all").textContent = on ? "Play audio ↗" : "Play the collection ↗";
  main.querySelector("#shuffle").textContent = on ? "Shuffle audio ↝" : "Shuffle ↝";
}
