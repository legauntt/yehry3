import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np
import soundfile as sf

from common import load, save, sha
from planner import make_plan, validate
from public_plan import public_plan
from reaction_mix import mix_reaction
from test_planner import fixture
import tony_reactions as reactions


class TonyReactions(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.release = self.root / 'runtime-9.1'
        self.release.mkdir()
        self.config = {'settings': {'studio_dir': str(self.root)}, 'codex': 'mock', 'planner_model': 'mock',
                       'voice_models': {'v9': {'root': str(self.root / 'runtime-profile'), 'runtime_kind': 'rvc-v1'}}}
        self.cue = {'style': 'low', 'section': 'middle'}
        self.plan = {**fixture(), 'laugh_cues': [self.cue]}
        self.request = dict(config=self.config, plan=self.plan, voice_model='v9.1')
        (self.root / 'PREFERENCES.md').write_text('Leave room for reactions.')
        sf.write(self.release / 'low.wav', np.full(28520, .1), 8000)
        save(self.release / 'release.json', {'reactions': {'low': sha(self.release / 'low.wav')}})

    def test_planning_and_cached_revision(self):
        brief = {'prompt': 'A low chuckle in the bridge', 'details': {'voiceModel': 'v9.1'}}
        def model(command, *args, **kwargs):
            self.assertIn('laugh_cues', kwargs['input_text'])
            schema = load(self.root / 'plan-schema.json')
            self.assertIn('laugh_cues', schema['required'])
            save(Path(command[command.index('--output-last-message') + 1]), self.plan)
        with patch('planner.run_owned', side_effect=model) as call:
            result = make_plan(self.config, brief, self.root, [])
            self.assertNotIn('voice_revision', result)
            self.assertEqual(result['laugh_cues'], [self.cue])
            self.assertNotIn('laugh_cues', public_plan(result))
            self.assertEqual(result['lyrics'], fixture()['lyrics'])
            (self.release / 'release.json').unlink()
            self.assertEqual(make_plan(self.config, brief, self.root, []), result)
            self.assertEqual(call.call_count, 1)
        with self.assertRaises(ValueError):
            reactions.production_profile(self.request)

    def test_legacy_and_epoch_choices(self):
        self.assertEqual(validate(fixture(), []), fixture())
        self.assertFalse(reactions.enabled(self.config, {'voiceModel': 'v6'}))
        legacy = dict(self.plan, voice_revision='9.1')
        self.assertEqual(validate(legacy, []), legacy)
        self.assertTrue(reactions.enabled(self.config, {'voiceModel': 'v9'}))
        self.assertNotIn('voice_revision', reactions.freeze(self.plan, {'voiceModel': 'v9'}, True))
        for details in ({'voiceEpoch': 300}, {'voiceEpochRange': {'start': 10, 'end': 250}}):
            self.assertNotIn('voice_revision', reactions.freeze(self.plan, dict(details, voiceModel='v9'), True))
            with self.assertRaises(ValueError):
                reactions.freeze(self.plan, dict(details, voiceModel='v9.1'), True)
        with self.assertRaises(ValueError):
            reactions.production_profile({**self.request, 'voice_epoch': 300})
        with self.assertRaises(ValueError):
            reactions.freeze({**self.plan, 'voice_revision': '9.1'}, {}, True)
        with self.assertRaises(ValueError):
            reactions.freeze(self.plan, {}, False)

    def test_validation_and_suites(self):
        for invalid in ([self.cue] * 2, ['low'], [dict(self.cue, file='x')], [dict(self.cue, style='ha')],
                        [dict(self.cue, section='verse')], None):
            with self.assertRaises(ValueError):
                validate(dict(self.plan, laugh_cues=invalid), [])
        for other in ({'recipe': 'barbershop'}, {'recipe': 'needs_attention'}, {'vocal_mode': 'nonverbal'}):
            with self.assertRaises(ValueError):
                validate({**self.plan, **other}, [])
        for section in reactions.POSITIONS:
            for count in range(3, 7):
                suite = dict(self.plan, movements=[{}]*count, laugh_cues=[dict(self.cue, section=section)])
                self.assertEqual(sum(len(reactions.for_movement(suite, i)) for i in range(count)), 1)

    def test_frozen_mixer_skips_either_busy_stem_and_detects_changes(self):
        track = {}
        recipe = "mix=backing+voice*10**(cfg['vocal_gain_db']/20)"
        code = reactions.configure(self.request, self.root, track, recipe)
        rate = 16000
        busy = np.ones((20*rate, 2), dtype='float32') * .12
        quiet = busy.copy()
        quiet[8*rate:13*rate] = 0
        def run(voice, source):
            env = dict(WORK=self.root, track=track, save=lambda k,v:save(self.root/k,v), source=source,
                       cfg={'vocal_gain_db':0}, voice=voice, backing=np.zeros_like(voice), SR=rate,
                       effective_last_voice=19.)
            exec(code, env)
            return load(self.root / 'tony-reaction.json'), env['mix']
        for voice, source in [(busy, quiet), (quiet, busy)]:
            report, mix = run(voice, source)
            self.assertEqual(report['status'], 'skipped')
            np.testing.assert_array_equal(mix, voice)
        report, mixed = run(quiet, quiet)
        self.assertEqual(report['status'], 'mixed')
        self.assertTrue(8.19 < report['start_sample']/rate < 9.24)
        self.assertAlmostEqual(report['seconds'], 3.565, places=3)
        self.assertEqual(mixed.shape, quiet.shape)
        self.assertAlmostEqual(float(mixed[10*rate, 0]), .084, places=3)
        np.testing.assert_array_equal(mixed, run(quiet, quiet)[1])
        (self.root / 'tony-reaction.wav').write_bytes(b'bad')
        with self.assertRaisesRegex(ValueError, 'frozen'):
            run(quiet, quiet)
