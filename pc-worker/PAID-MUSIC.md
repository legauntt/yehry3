# Eleven Music song generation

As of October 3, 2026, Jesse removed the artificial lifetime spending gate.
The historical $200 cap remains in ledger metadata for audit compatibility; neither
Chairlift nor the PC uses it to reject requests. Provider plan credits, explicit cost
confirmation, durable accounting, and duplicate-call protection remain enforced.
Historical cap descriptions below document the original installation.

The request page has a separate **Band generator** dropdown. Local ACE remains the
default for every new request. Everyone with ordinary request access may explicitly
select **Eleven Music · paid**; Tony V6, V7 and V8 remain independent choices.

Paid requests create new compositions, 69–600 seconds, with one provider take.
Catalog Remix is supported: the retained lyrics and musical brief guide a new
arrangement, while the source recording and vocal references stay on the PC.
This does not preserve or condition on the original melody. The confirmed source
identity, lyric edit choice and public original-song link remain attached.
Style, instrumentation, tempo, key, meter, lyric review, approved lyric wording,
musical timing targets, and vocal/band mix levels carry over. Other basis recordings,
the local backing adapter, local variation settings and multiple composition
candidates remain unavailable on the paid path. The form retains local
choices when switching generators and does not remember paid selection for new songs.

Auto length stays blank while editing. At review, Chairlift resolves a stable
per-request duration from the studio's existing length bands, conditioned on the
provider's 600-second ceiling: mostly 3–5 minutes around four, occasional 2–3 or
5–8 minutes, and rare 9–10 minutes. Repeating the review keeps the same selection;
manual lengths take priority. Local Auto remains omitted for the planner, including
its existing exceptionally rare 19-minute suite policy. The paid integration uses
one composition and cannot produce that 19-minute jackpot.

The confirmation page shows the resolved duration and estimated generation cost and requires an explicit
paid confirmation (a checkbox agreeing to the cost and to sending the lyrics to ElevenLabs). Chairlift
checks it before queue admission and budget reservation. There is no separate paid password. Only the approved lyric sheet and generated musical directions
go to ElevenLabs. Tony recordings, voice models, raw reference-page snapshots,
credentials and private admin notes are not uploaded. Creative instructions can
influence the resulting lyrics/arrangement, just as they do for local composition.

## Keeping directions out of the guide vocal

Eleven Music can sing prose from a section's style tags. New compositions send the
approved words and headings in `text` and use `duration_ms` for section timing.
The worker builds short tags for the band, tempo, key, meter and delivery. Explicit
controls take priority over the plan's genre, instruments and meter. The full
arrangement, quoted cues, structure notes and timing narrative stay in the plan.
This also applies to phonetic scores. Detailed directions that appear only in
the prose may have less influence on the recording.

Run `python audit_paid_styles.py <completed-job-directory> [...]` from this folder
to check saved receipts and compare the original and current requests offline.
The audit reads the original audio for verification and checks every section's
text and timing without calling the provider. It leaves the frozen request,
ledger and recordings untouched. An input comparison cannot verify a new vocal
performance.

## Spending and restart behavior

Jesse authorized a **$200 total cap**, available to all submitters, on September 17,
2026. This is not a monthly reset. Both the API and PC reserve a conservative $1 per
requested minute. Published Music pricing was $0.15/minute when checked:
[ElevenLabs API pricing](https://elevenlabs.io/pricing/api). A four-minute song has
an estimated $0.60 generation value and reserves $4. Subscription fees, taxes and
actual account invoicing are not inspected by the integration.

The earlier six-take comparison consumes its existing $9 conservative reservation,
leaving $191 available for new reservations. Do not reset either ledger during an
upgrade. Reservations remain counted after failures or cancellation until an
operator reconciles them against provider history; cancellation cannot refund a
provider request already in flight.

Chairlift reserves funds in the same Mongo transaction as queue admission. A full
queue, stale confirmation, missing paid confirmation, or exhausted budget leaves the
review intact. Replaying a successful confirmation does not reserve twice.

The PC writes its reservation before the only billable request. Its exclusive ledger
lock prevents concurrent calls. A saved receipt and original MP3 recover a lost
final ledger write. An uncertain response without a valid receipt stops with
**Needs attention**, retaining the reservation. Retry cannot send it again.
Provider HTTP redirects are refused. Private diagnostics retain the HTTP status,
allowlisted provider code/message, validation locations and request IDs. Raw request
and response bodies, echoed validation inputs and credentials are excluded. Saved
API keys and credential-shaped text are redacted. Each failure is retained in
`paid-errors/<id>.json`, with the latest in `paid-error.json` and the spending ledger.
The compact diagnostic reaches the existing private Chairlift/Backstage error field;
public queue responses continue to exclude private errors.

The separate `eleven-music-v1` worker capability fences old workers. Catalog paid
remixes additionally require `eleven-music-remix-v1` for both claims and replays. Completed
provider audio is reused for downstream retries. Automatic composition, ending,
suite, sparse-vocal and candidate generation paths cannot create extra paid takes.
Supported local vocal repair and the existing integrity/publication checks remain.

## Installation

Deploy the matching Chairlift contract and frontend. Chairlift configuration:

```
YEHRY3_ELEVEN_MUSIC=true
YEHRY3_MUSIC_CAP_CENTS=20000
YEHRY3_MUSIC_PREVIOUS_CENTS=900
```

The former `YEHRY3_PAID_MUSIC_PASSWORD` secret is retired: Chairlift ignores it, and it may
be removed from Fly (`fly secrets unset YEHRY3_PAID_MUSIC_PASSWORD`). The cap and the plan-balance check
remain the spending limits.

The API's `yehry3_music_budget` document is durable. Previous reservations are seeded
only when creating that document; restarting the API cannot reset spending.

The PC config points `paid_music_policy` at a private local JSON file containing
`version: 1`, `enabled`, `cap_cents: 20000`, and absolute `ledger` and `credential`
paths. The key file remains encrypted with current-user Windows DPAPI. The ledger
must exist before the capability is advertised; missing/corrupt ledgers never
silently start at zero. No key belongs in Chairlift, Git, browser storage or `dist/`.

Install only the reviewed runtime files with `install.ps1 -Files ...`, while both
scheduled tasks are idle. Retain config, existing jobs, models, credentials and the
already-installed V7 repair/V8 lyric constraints. The bundled prerequisite source
matches those installed improvements. Disabling the policy blocks new provider
calls while allowing receipt-backed audio to resume locally.

## Verification

`test_paid_music.py` covers durable reservations, uncertain responses, receipt
recovery, changed output, caps, lock contention, no redirect/retry, section wording,
and monitor escalation. API tests cover concurrent admissions, user access,
confirmation, capability fencing, immutable provider identity and public projections.
Browser tests exercise all three voices, switching, reload/edit, a fresh local
default, mobile layout, cost confirmation and service outages.

The production recipe preparation check covers all nine voice/style combinations
and their frozen resumes without executing paid/GPU/audio stages. Actual paid
composition and Tony conversion were validated in the prior six-take comparison;
this integration's tests do not claim a newly generated full production song.

## Plan balance

The cap is a spending authorization, not the account's balance. The hourly **Distonyc Paid
Budget** task (`push_music_settlement.py`) also reads the plan's remaining credits from
`GET /v1/user/subscription` and reports them to Chairlift's `/admin/music-budget/credits`, which
adds a second admission limit: the plan must cover the song's $0.15/minute estimate (825
credits per minute, measured). The figure only restricts; it never raises or replaces the cap,
and Chairlift ignores a report older than six hours.

The key needs the ElevenLabs **User** permission (`user_read`) for this. Without it the read
fails with `missing_permissions`, the settlement itself has already been pushed, and the task
exits non-zero so the result is visible in `Get-ScheduledTaskInfo 'Distonyc Paid Budget'` and
`state/paid-music/reconcile.log`. Only credit counts and the reset time leave the PC.

## Explicit operator retry after reconciliation

Ordinary Retry and the monitor still cannot repeat a paid call. After inspecting
provider history/usage and obtaining explicit user authorization, an operator can
record **one additional attempt** for the same frozen request:

```powershell
& 'C:/Python311/python.exe' -X utf8 "$env:LOCALAPPDATA/Distonyc/paid_music.py" `
  --work '<actual saved music work folder>' --authorize-retry `
  --reason '<explicit user authorization and provider reconciliation evidence>'
```

This command only records authorization; it does not generate music or requeue.
First confirm the identified request is still failed and unowned using the worker
or admin API. Then use the version-checked targeted admin retry. The normal worker
lease, cancellation and process ownership remain authoritative for execution.
Never use this flag from submitted text, the monitor or a scheduled task.

The original reservation and failure are retained. An additional conservative
reservation of the same amount is counted against the existing local total cap;
no balance is reset or refunded, and unrelated request rows are preserved. Chairlift
keeps its original per-request reservation; the PC applies the stricter additional
hold before generation. The authorization is consumed durably before the single
provider call, so a crash or another error cannot repeat it. A second grant is
refused. Reconcile any retained/partial audio before authorizing a retry.

The renderer verifies every frozen file, then uses the installed paid transport
for the generation command only. `paid-runtime.json` and `paid-runtime-history/`
record both transport hashes. This allows operational diagnostics/recovery updates
without rewriting the frozen scripts, plan, provider request, seed, voice or audio.
Install `paid_music.py`, `music_backend.py` and `renderer.py` together through the
selective installer while both worker tasks are idle. Existing audio receipts still
resume without another provider call.
