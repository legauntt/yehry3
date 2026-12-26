"""Optional Tony 9.1 release. Only new plans can opt into its private assets."""
from pathlib import Path
import shutil

from common import load, sha
from voice_models import resolve

STYLES = ('easy', 'low')
POSITIONS = ('early', 'middle', 'late')
RECIPES = ('new', 'reinterpretation')
SCHEMA = {'type': 'array', 'maxItems': 1, 'items': {
    'type': 'object', 'additionalProperties': False, 'required': ['style', 'section'],
    'properties': {'style': {'type': 'string', 'enum': list(STYLES)},
                   'section': {'type': 'string', 'enum': list(POSITIONS)}}},
    'description': 'Normally empty. One optional continuous spoken reaction in a vocal rest.'}
GUIDANCE = """
Plan laugh_cues explicitly. Default to []. For a new original or reinterpretation, if requested or a
specific joke really lands better with a reaction, plan at most ONE Tony laugh for the entire song.
Use easy for his relaxed natural heh-heh, low for a lower, slurred drawl. Honor a requested style,
silence or no laughs. Avoid sincere, instrumental, nonverbal and solemn passages. Never repeat it.
Pick early, middle or late, leave a 4.5-second instrumental answer after a line there, and describe
only the rest in arrangement. For a suite use the first, middle or last movement respectively.
Keep the laugh, stage directions and phonetic imitations out of the lyrics and composition prompt.
The mixer adds the approved performance separately. Use [] for all other recipes.
"""


def release_path(config):
    profile = (config.get('voice_models') or {}).get('v9') or {}
    if profile.get('root') and profile.get('runtime_kind') == 'rvc-v1':
        return Path(profile['root']).parent / 'runtime-9.1' / 'release.json'


def enabled(config, details):
    path = release_path(config)
    return details.get('voiceModel') == 'v9' and path is not None and path.is_file()


def validate(plan):
    items = plan.get('laugh_cues', [])
    if not isinstance(items, list) or len(items) > 1:
        raise ValueError('Plan zero or one Tony laugh')
    if 'voice_revision' in plan and (plan['voice_revision'] != '9.1' or plan['recipe'] not in RECIPES):
        raise ValueError('Unsupported Tony revision')
    if not items:
        return
    cue = items[0]
    if (plan['recipe'] not in RECIPES or plan.get('vocal_mode', 'lyrics') != 'lyrics'
            or not isinstance(cue, dict) or set(cue) != {'style', 'section'}
            or cue['style'] not in STYLES or cue['section'] not in POSITIONS):
        raise ValueError('Choose one easy or low reaction in an early, middle or late vocal rest')


def freeze(plan, details, available):
    # The model must never choose a checkpoint. Save the trusted choice with the creative plan.
    if 'voice_revision' in plan:
        raise ValueError('Voice revision is a worker setting')
    if plan.get('laugh_cues') and not available:
        raise ValueError('Tony reactions require the installed V9.1 release')
    if (available and plan['recipe'] in RECIPES and details.get('voiceEpoch') is None
            and details.get('voiceEpochRange') is None):
        plan = {**plan, 'voice_revision': '9.1'}
    return plan


def for_movement(plan, index):
    cues = plan['laugh_cues']
    if not cues:
        return []
    count = len(plan['movements'])
    target = dict(early=0, middle=count // 2, late=count - 1)[cues[0]['section']]
    return cues if target == index else []


def production_profile(request):
    if (request.get('voice_model') != 'v9' or request.get('voice_epoch') is not None
            or request.get('voice_epoch_range') is not None):
        raise ValueError('A Tony 9.1 plan cannot replace another checkpoint')
    path = release_path(request['config'])
    if not path or not path.is_file():
        raise ValueError('Restore the Tony 9.1 release to resume this recording')
    settings = dict(root=str(path.parent), label='Tony V9.1', runtime_kind='rvc-v1',
                    sha256=load(path)['sha256'])
    return resolve({'voice_models': {'v9': settings}}, 'v9')


def configure(request, work, track, finish):
    plan = request['plan']
    validate(plan)
    if not plan.get('laugh_cues'):
        return finish
    if request.get('voice_model') != 'v9':
        raise ValueError('A Tony reaction requires the V9 voice family')
    cue = plan['laugh_cues'][0]
    path = release_path(request['config'])
    expected = load(path)['reactions'][cue['style']]
    source = path.parent / (cue['style'] + '.wav')
    target = work / 'tony-reaction.wav'
    marker = "mix=backing+voice*10**(cfg['vocal_gain_db']/20)"
    if finish.count(marker) != 1:
        raise ValueError('Unknown finishing recipe for Tony reactions')
    shutil.copyfile(source, target)
    if sha(target) != expected:
        raise ValueError('Tony reaction audio changed')
    shutil.copyfile(Path(__file__).with_name('reaction_mix.py'), work / 'reaction_mix.py')
    track['tony_reaction'] = {**cue, 'sha256': expected}
    # Freeze the mixer with each job. Run after dropout checks, before the shared WAV/MP3 master.
    return finish.replace(marker, marker + """
import runpy
reaction_mix = runpy.run_path(str(WORK/'reaction_mix.py'))['mix_reaction']
save('tony-reaction.json',reaction_mix(WORK,track['tony_reaction'],mix,voice,source,SR,effective_last_voice))
""")
