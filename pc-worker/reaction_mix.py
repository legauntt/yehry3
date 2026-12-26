"""Job-local Tony reaction mixer. No change to lead stems, duration or reference lyrics."""
import hashlib
import math

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly


def quiet_blocks(samples, hop):
    # Reject breaths and short syllables even when the full pause averages out as quiet.
    frames = len(samples) // hop
    blocks = samples[:frames * hop].reshape(frames, -1)
    return np.max(np.abs(blocks), axis=1) < .009


def mix_reaction(work, cue, mix, voice, source, rate, last_voice):
    path = work / 'tony-reaction.wav'
    if hashlib.sha256(path.read_bytes()).hexdigest() != cue['sha256']:
        raise ValueError('Restore the frozen Tony reaction before mixing')
    clip, sr = sf.read(path, dtype='float32', always_2d=True)
    if not (3.5 < len(clip) / sr < 3.7 and np.isfinite(clip).all() and clip.shape[1] == 1):
        raise ValueError('Expected an intact continuous Tony reaction')
    if sr != rate:
        factor = math.gcd(sr, rate)
        clip = resample_poly(clip, rate // factor, sr // factor, axis=0)
    hop = round(.025 * rate)
    pad = math.ceil(.2 * rate / hop)
    width = math.ceil(len(clip) / hop) + 2 * pad
    # A final tail edit can shorten delivery. Keep the cue inside the sung performance.
    end = min(len(mix) - 2 * rate, int(last_voice * rate))
    report = dict(style=cue['style'], section=cue['section'], status='skipped', reason='no clear vocal rest')
    if end < width * hop:
        return report
    clear = quiet_blocks(voice[:end], hop) & quiet_blocks(source[:end], hop)
    active = np.r_[0, np.cumsum(~clear)]
    rests = np.flatnonzero(active[width:] == active[:-width])
    starts = (rests + pad) * hop
    mid = starts + len(clip) // 2
    goal = {'early': .22, 'middle': .52, 'late': .82}[cue['section']]
    viable = (starts >= rate) & (np.abs(mid / end - goal) <= .18)
    if not viable.any():
        return report
    delta = np.abs(mid[viable] - goal * end)
    start = int(starts[viable][delta.argmin()])
    # Preserve the approved continuous take, including its internal breath and release.
    mix[start:start + len(clip)] += .84 * clip
    return dict(style=cue['style'], section=cue['section'], status='mixed', start_sample=start,
                sample_rate=rate, seconds=len(clip)/rate, gain=.84)
