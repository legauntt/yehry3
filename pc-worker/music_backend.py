"""Backend selection is independent of the saved Tony voice profile."""
import copy
import math
from pathlib import Path
import re
import shutil

from common import fingerprint, load, save, sha

PAID = 'eleven_music'
CAPABILITY = 'eleven-music-v1'
REMIX_CAPABILITY = 'eleven-music-remix-v1'
# Tony follows the guide's pitch. Keep the installed solo, low-register guide
# defaults and the exceptions for effects that the arrangement calls for.
GUIDE_VOCAL = ('dry centred solo male baritone', 'low-to-middle register', 'steady pitch',
               'clear diction', 'connected vowels', 'clear closing lyrics')
# Each entry is withheld when the approved arrangement itself asks for it.
GUIDE_VOCAL_AVOID = {
    'distorted vocals': ('distorted voc', 'distorted voice', 'distorted lead', 'vocal distortion'),
    'megaphone vocals': ('megaphone',), 'vocoder': ('vocoder', 'talkbox'),
    'stacked vocal harmonies': ('harmonies', 'harmony voc', 'harmonized'), 'doubled vocals': ('doubled voc', 'vocal double'),
    'backing vocals': ('backing voc', 'gang voc', 'call and response', 'call-and-response'),
    'choir': ('choir', 'choral'), 'heavy vocal reverb': ('vocal reverb', 'reverb on the vo'),
    'vocal delay throws': ('vocal delay', 'delay throw', 'vocal echo'),
    'growled vocals': ('growl',), 'screamed vocals': ('scream',), 'whispered vocals': ('whisper',),
}


def selected(prompt):
    value = (prompt.get('details') or {}).get('musicBackend', 'local')
    if value not in ('local', PAID): raise ValueError('Unsupported band generator')
    return value


def capabilities(config):
    path = config.get('paid_music_policy')
    if not path: return []
    from paid_music import policy, validate_ledger
    cfg = policy(path)
    if not cfg.get('enabled'): return []
    validate_ledger(load(cfg['ledger']))
    if not Path(cfg['credential']).is_file(): return []
    return [CAPABILITY, REMIX_CAPABILITY]


def plan_constraints(plan, brief):
    if selected(brief) != PAID: return plan
    options = brief['details'].get('generation') or {}
    if (not options or options.get('candidates', 1) != 1 or options.get('variation', 'balanced') != 'balanced'
            or type(options.get('duration')) is not int or not 69 <= options['duration'] <= 600):
        raise ValueError('Eleven Music requires one composition and an explicit 69–600-second length')
    if brief['details'].get('basisSongIds') or brief['details'].get('source'):
        raise ValueError('Use local generation for basis recordings')
    recipe = 'reinterpretation' if brief['details'].get('remixSource') else 'new'
    if plan['recipe'] == 'needs_attention': return plan
    if plan['recipe'] != recipe or plan['duration'] != options['duration'] or plan.get('movements'):
        raise ValueError('Eleven Music requires the matching composition recipe at the confirmed duration, without suite movements')
    if not plan['preserve_generated_backing']:
        raise ValueError('Retain the Eleven Music accompaniment; do not apply the local band adapter')
    return plan


def planning_guidance(brief):
    if selected(brief) != PAID: return ''
    recipe = 'reinterpretation' if brief['details'].get('remixSource') else 'new'
    return f'''\nELEVEN MUSIC BACKEND: Compose new music at exactly details.generation.duration seconds.
Use recipe={recipe}, preserve_generated_backing=true and no movements. Tony's selected local voice
is applied after Eleven Music supplies the composition and guide vocal. For a catalog remix,
use the retained source lyrics and musical brief to guide the new version. Source audio and vocal
references stay local and do not condition Eleven Music; do not promise its original melody. Basis audio, faithful
remakes and the local band adapter are unavailable. Honor the supplied lyric sheet, style,
instruments, tempo, key, meter, vocal-entry and ending targets. Use standard section headings.
Eleven's singer is only a guide: Tony's voice model keeps its melody, timing and words and replaces
its timbre, and his roughness is added locally. In arrangement describe the lead's melody, phrasing
and energy, and ask for one clear, steadily pitched lead. Leave rasp, smoke, growl, whisper, vocal
effects, doubles and stacked or backing voices out unless the brief itself asks for them.
Use compact musical labels for musicalSettings.genre, instruments and meter. These supply
style tags for automatic choices. Keep timestamps, directions and quotes out of those labels.
Only performed words and standard headings belong in lyrics. The full arrangement stays in
the song plan. Keep private notes and account information out of all creative fields.
Never request additional paid takes or repairs.
'''


def is_style_label(value):
    """Accept compact musical names, leaving prose, timecodes and quoted lines out."""
    value = value.strip()
    return (0 < len(value) <= 80 and len(value.split()) <= 10
            and re.fullmatch(r"[\w&+#/()'’ ‐‑–-]+", value) is not None
            and not value.startswith(("'", '’'))
            and not re.search(r'\b(?:verse|chorus|bridge|intro|outro|lyrics?|sing|seconds?)\b', value, re.I))


def composition_styles(plan):
    """Build descriptors only. Eleven can sing prose even in positive_styles."""
    options = plan['generation']
    settings = plan.get('musicalSettings') or {}
    instruments = options.get('instruments') or settings.get('instruments', [])
    avoid = [name.strip() for name in options.get('avoidInstruments', []) if is_style_label(name)]
    excluded = {name.casefold() for name in avoid}
    styles = []
    for genre in (options.get('genre'), settings.get('genre')):
        if genre and is_style_label(genre):
            styles.append(genre.strip())
            break
    styles.extend(name.strip() for name in instruments
                  if is_style_label(name) and name.strip().casefold() not in excluded)
    meter = options.get('meter') or settings.get('meter', '')
    if re.fullmatch(r'\d{1,2}/\d{1,2}', meter):
        styles.append(meter)
    styles.extend([f"{plan['bpm']} BPM", plan['keyscale']])
    if options.get('instrumentalHeavy'):
        styles.append('instrumental-heavy arrangement')
    energy = {'build': 'gradual crescendo', 'waves': 'alternating dynamics',
              'steady': 'steady groove'}.get(options.get('energy'))
    if energy:
        styles.append(energy)

    # Match the worker's guide exclusions locally without copying the prose.
    asked = plan['arrangement'].lower()
    avoid.extend(style for style, words in GUIDE_VOCAL_AVOID.items()
                 if not any(word in asked for word in words))
    if plan.get('vocal_mode') == 'nonverbal':
        styles.append('Entirely nonverbal')
        vocal = ['solo male vocalizations', 'phonetic syllables']
        avoid.extend(['English words', 'intelligible real-language lyrics', 'spoken narration'])
    else:
        delivery = {'restrained': 'intimate controlled singing', 'raw': 'raw expressive singing'}
        vocal = [*GUIDE_VOCAL, delivery.get(options.get('performance'), 'natural melodic phrasing')]
    if 'maxBreakSeconds' in options:
        limit = options['maxBreakSeconds']
        vocal.append(f'instrumental breaks up to {limit}s' if limit else 'continuous vocals')
    return styles, vocal, avoid


def composition(plan, seed):
    """Map the approved sheet to bounded v2.5 chunks without changing any lyric words."""
    from lyric_sections import section_label
    options = plan['generation']
    total = plan['duration'] * 1000
    rows, label, lines = [], None, []
    for line in plan['lyrics'].splitlines():
        heading = section_label(line)
        if heading:
            if lines or label is not None: rows.append({'label': label or '[Section]', 'lines': lines})
            # End is a delimiter, never a section whose following words can be discarded.
            label, lines = (None if heading == '[End]' else heading), []
        elif line.strip(): lines.append(line)
    if lines or label is not None: rows.append({'label': label or '[Section]', 'lines': lines})
    if not rows or not any(row['lines'] for row in rows): raise ValueError('A paid composition needs complete lyrics')
    # Every section keeps its original position. Add an instrumental bookend only if absent.
    if rows[0]['lines'] and options.get('vocalEntry', 4) >= 3:
        rows.insert(0, {'label': '[Intro]', 'lines': []})
    if rows[-1]['lines']: rows.append({'label': '[Outro]', 'lines': []})
    fixed = {}
    for i, row in enumerate(rows):
        if not row['lines']:
            seconds = options.get('vocalEntry', 4) if i == 0 else options.get('endingSeconds', 10) if i == len(rows)-1 else 4
            fixed[i] = max(3000, seconds * 1000)
    vocal = [i for i, row in enumerate(rows) if row['lines']]
    available = total - sum(fixed.values())
    if available < len(vocal) * 3000: raise ValueError('Too many lyric sections for the paid song length')
    weights = {i: max(1, len(' '.join(rows[i]['lines']).split())) for i in vocal}
    extra = available - len(vocal) * 3000
    lengths = {i: 3000 + math.floor(extra * weights[i] / sum(weights.values())) for i in vocal}
    lengths[vocal[-1]] += available - sum(lengths.values())
    lengths.update(fixed)
    styles, vocal_styles, negative = composition_styles(plan)
    chunks = []
    for i, row in enumerate(rows):
        words = row['lines']
        count = max(math.ceil(lengths[i] / 120000), math.ceil(len(words) / 29) if words else 1)
        if lengths[i] < count * 3000:
            raise ValueError('Too many lyric lines for the paid composition section duration')
        if count > len(words) and words:
            # Splitting on whitespace preserves the approved ordered words even for one long line.
            words = ' '.join(words).split()
        for part in range(count):
            section = words[len(words)*part//count:len(words)*(part+1)//count]
            duration = lengths[i]//count + (lengths[i] % count if part == count-1 else 0)
            cues = vocal_styles if section else ['instrumental']
            if not section and i == len(rows)-1 and part == count-1:
                cues = ['instrumental', 'final chord resolves with natural decay']
            chunks.append({'text': row['label'] + ('\n' + '\n'.join(section) if section else ''),
                           'duration_ms': duration, 'positive_styles': styles + cues, 'negative_styles': negative})
    result = {'model_id': 'music_v2_5', 'composition_plan': {'chunks': chunks}, 'seed': seed}
    from paid_music import provider_request
    provider_request(result)
    return result


def configure(work, track, spec, request, manifest):
    work = Path(work)
    authorization = request.get('paid_authorization')
    if not isinstance(authorization, dict): raise ValueError('Missing confirmed paid music authorization')
    policy_path = request['config'].get('paid_music_policy')
    if not policy_path: raise ValueError('Paid music is not configured on this worker')
    body = composition(request['plan'], spec['seed'])
    for name in ('paid_music.py', 'common.py'):
        shutil.copy2(Path(__file__).with_name(name), work / name)
    save(work / 'paid-request.json', body)
    save(work / 'paid-inputs.json', {'version': 1, 'prompt_id': request['prompt_id'],
        'request_hash': fingerprint(body), 'authorization': authorization, 'policy_path': policy_path,
        'ffmpeg': request['config']['settings']['ffmpeg']})
    track.update(music_backend=PAID, composition_model='music_v2_5', backing_adapter=None,
        backing_decision='Keep Eleven Music accompaniment; apply the selected local Tony voice.', external_audio_upload=False)
    manifest['tasks'] = [task for task in manifest['tasks'] if task['name'] != 'backing']
    for task in manifest['tasks']:
        if task['name'] == 'generate':
            task['command'] = [request['config']['settings']['python'], str(work / 'paid_music.py'), '--work', str(work)]
    manifest['paid_inputs_sha256'] = {name: sha(work / name) for name in ('paid-request.json', 'paid-inputs.json')}


def verify(work, manifest):
    for name, digest in manifest.get('paid_inputs_sha256', {}).items():
        if sha(Path(work) / name) != digest: raise ValueError('Frozen paid music inputs changed')


def render(request, attempt, recover, warning):
    basis = request['basis']
    if basis and (len(basis) != 1 or basis[0].get('remixSource') is not True):
        raise ValueError('Paid music supports only registered catalog remixes, not other basis recordings')
    plan_constraints(request['plan'], {'details': {'musicBackend': PAID,
        'generation': request['plan'].get('generation'), 'remixSource': bool(basis)}})
    # Only local vocal recovery may run. Composition/outro/candidate retries must never spend.
    for _ in range(3):
        try:
            result = attempt(request)
            work = Path(result['work_path'])
            manifest = load(work / 'desktop-job.json')
            verify(work, manifest)
            receipt = load(work / 'paid-receipt.json')
            if receipt.get('prompt_id') != request['prompt_id'] or sha(work / 'paid-original.mp3') != receipt['sha256']:
                raise ValueError('The retained paid composition changed before delivery')
            result['music_backend'] = PAID
            return result
        except RuntimeError:
            try:
                if recover(request): continue
            except RuntimeError:
                if warning(request): continue
                raise
            if warning(request): continue
            raise
    raise RuntimeError('Local vocal recovery exhausted; the paid composition is retained')


def payment_attention(message):
    text = str(message).casefold()
    return any(term in text for term in ('paid music needs reconciliation', 'paid music budget',
        'paid music is disabled', 'paid music is not configured', 'paid music policy',
        'paid music spending ledger', 'paid music ledger', 'paid music authorization',
        'paid reservation', 'saved elevenlabs credential'))


def execution(work, manifest):
    """Run current paid transport code after verifying the untouched frozen job."""
    work = Path(work)
    verify(work, manifest)
    frozen = work/'paid_music.py'
    if sha(frozen) != manifest['workers'].get('paid_music.py'):
        raise ValueError('The frozen paid worker changed')
    current = Path(__file__).with_name('paid_music.py')
    result = copy.deepcopy(manifest)
    tasks = [task for task in result['tasks'] if task['name'] == 'generate']
    if len(tasks) != 1 or tasks[0]['command'][1:] != [str(frozen), '--work', str(work)]:
        raise ValueError('Unrecognized frozen paid generation command')
    tasks[0]['command'][1] = str(current)
    evidence = {'version': 1, 'frozen_worker_sha256': sha(frozen), 'runtime_sha256': sha(current),
        'runtime': str(current), 'request_hash': load(work/'paid-inputs.json')['request_hash'],
        'frozen_inputs_changed': False}
    history = work/'paid-runtime-history'/(evidence['runtime_sha256']+'.json')
    if not history.exists(): save(history, evidence)
    save(work/'paid-runtime.json', evidence)
    return result
