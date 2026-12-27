import tempfile, unittest
from pathlib import Path
from common import sha
from voice_models import PROFILE_FILES, VDB_FILES, RVC_FILES, reference_profile, resolve, selected, capabilities, validate_generation_fork


class VoiceModelTests(unittest.TestCase):
    def test_request_defaults_to_v6_and_rejects_unknown_models(self):
        self.assertEqual(selected({'details': {}}), 'v6')
        self.assertEqual(selected({'details': {'voiceModel': 'v7'}}), 'v7')
        self.assertEqual(selected({'details': {'voiceModel': 'v8'}}), 'v8')
        self.assertEqual(selected({'details': {'voiceModel': 'vdb'}}), 'vdb')
        with self.assertRaisesRegex(ValueError, 'unsupported'):
            selected({'details': {'voiceModel': 'latest'}})

    def test_v7_profile_requires_every_pinned_unchanged_asset(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for relative in PROFILE_FILES.values():
                path = root / relative; path.parent.mkdir(parents=True, exist_ok=True); path.write_bytes(relative.encode())
            pins = {key: sha(root / relative) for key, relative in PROFILE_FILES.items()}
            profile = resolve({'voice_models': {'v7': {'root': str(root), 'sha256': pins}}}, 'v7')
            self.assertEqual(profile['name'], 'v7')
            (root / PROFILE_FILES['style']).write_bytes(b'changed')
            with self.assertRaisesRegex(ValueError, 'changed'):
                resolve({'voice_models': {'v7': {'root': str(root), 'sha256': pins}}}, 'v7')

    def test_reference_profiles_are_copied_and_bounded(self):
        profile = {'name': 'v8', 'reference_profiles': {
            'rock': {'median_hz': 175, 'voiced_fraction': .65, 'energy_stratum': 'middle'}}}
        first = reference_profile(profile, 'rock'); first['median_hz'] = 0
        self.assertEqual(reference_profile(profile, 'rock')['median_hz'], 175)
        with self.assertRaisesRegex(ValueError, 'does not support'):
            reference_profile(profile, 'quartet')

    def test_vdb_requires_its_own_pinned_album_profile(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for relative in VDB_FILES.values():
                path = root / relative; path.parent.mkdir(parents=True, exist_ok=True); path.write_bytes(relative.encode())
            pins = {key: sha(root / relative) for key, relative in VDB_FILES.items()}
            entry = {'runtime_kind': 'dvdp-v1', 'root': str(root), 'sha256': pins}
            config = {'voice_models': {'vdb': entry}}
            self.assertEqual(resolve(config, 'vdb')['name'], 'vdb')
            self.assertEqual(capabilities(config), ['voice-vdb-v1'])
            (root / VDB_FILES['bank']).write_bytes(b'changed')
            with self.assertRaisesRegex(ValueError, 'changed'):
                capabilities(config)

    def test_v8_requires_its_own_pinned_profile_and_generation_fork(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for relative in PROFILE_FILES.values():
                path = root / relative; path.parent.mkdir(parents=True, exist_ok=True); path.write_bytes(relative.encode())
            pins = {key: sha(root / relative) for key, relative in PROFILE_FILES.items()}
            config = {'generation_v8': True, 'voice_models': {'v8': {'root': str(root), 'sha256': pins}}}
            self.assertEqual(resolve(config, 'v8')['name'], 'v8')
            self.assertEqual(capabilities(config), ['voice-v8-v1'])
            self.assertEqual(capabilities({**config, 'generation_v8': False}), [])
            self.assertEqual(capabilities({'generation_v8': True, 'voice_models': {'v7': config['voice_models']['v8']}}), [])
            validate_generation_fork('v8', 'v8', {'generation': {'version': 1}})
            for profile, plan in [(None, {}), ('v7', {'generation': {'version': 1}}), ('v8', {})]:
                with self.assertRaisesRegex(ValueError, 'legacy fallback'):
                    validate_generation_fork('v8', profile, plan)
            for voice in ['v6', 'v7']:
                validate_generation_fork(voice, None, {})
            (root / PROFILE_FILES['adapter']).write_bytes(b'changed checkpoint')
            with self.assertRaisesRegex(ValueError, 'changed'):
                capabilities(config)

    def test_an_rvc_profile_pins_its_own_files_and_advertises_v9(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for relative in RVC_FILES.values():
                path = root / relative; path.parent.mkdir(parents=True, exist_ok=True); path.write_bytes(relative.encode())
            pins = {key: sha(root / relative) for key, relative in RVC_FILES.items()}
            entry = {'runtime_kind': 'rvc-v1', 'root': str(root), 'sha256': pins}
            profile = resolve({'voice_models': {'v9': entry}}, 'v9')
            self.assertEqual((profile['label'], profile['runtime_kind']), ('Tony V9', 'rvc-v1'))
            # The renderer freezes these two into every versioned track.
            self.assertEqual(profile['files']['adapter'], str((root / 'model/tony-v9.pth').resolve()))
            self.assertEqual(Path(profile['files']['runtime']).name, 'voice_runtime.py')
            self.assertEqual(capabilities({'voice_models': {'v9': entry}}), ['voice-v9-v1'])
            self.assertEqual(capabilities({'generation_v8': True, 'voice_models': {'v9': entry}}), ['voice-v9-v1'])
            validate_generation_fork('v9', None, {})
            # A fresh-catalog pin set is not an RVC profile, and the other way round.
            with self.assertRaisesRegex(ValueError, 'incomplete'):
                resolve({'voice_models': {'v9': {**entry, 'runtime_kind': 'fresh-catalog-v1'}}}, 'v9')
            with self.assertRaisesRegex(ValueError, 'unsupported voice runtime'):
                resolve({'voice_models': {'v9': {**entry, 'runtime_kind': 'rvc-v2'}}}, 'v9')
            (root / RVC_FILES['index']).write_bytes(b'rebuilt index')
            with self.assertRaisesRegex(ValueError, 'changed'):
                capabilities({'voice_models': {'v9': entry}})


    def test_v91_has_its_own_identity_and_preserves_frozen_revision_jobs(self):
        from common import save
        from tony_reactions import production_profile
        from voice_models import selected_epoch, selected_range

        def install(root):
            for relative in RVC_FILES.values():
                path = root / relative
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes((root.name + relative).encode())
            return {key: sha(root / relative) for key, relative in RVC_FILES.items()}

        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory) / 'runtime-profile'
            release = root.parent / 'runtime-9.1'
            config = {'voice_models': {'v9': {'root': str(root), 'runtime_kind': 'rvc-v1', 'sha256': install(root)}}}
            self.assertEqual(capabilities(config), ['voice-v9-v1'])
            with self.assertRaises(ValueError):
                resolve(config, 'v9.1')
            save(release / 'release.json', {'sha256': install(release)})
            self.assertEqual(capabilities(config), ['voice-v9-v1', 'voice-v9-1-v1'])
            model = resolve(config, 'v9.1')
            self.assertEqual((model['name'], model['label']), ('v9.1', 'Tony V9.1'))
            self.assertEqual(selected({'details': {'voiceModel': 'v9.1'}}), 'v9.1')
            with self.assertRaises(ValueError):
                selected({'details': {'voiceModel': 'v9.2'}})
            v9 = resolve(config, 'v9')
            self.assertEqual(v9, resolve(config, 'v9', 300))
            for key in ('adapter', 'index'):
                self.assertNotEqual(model['files'][key], v9['files'][key])
            legacy = production_profile(dict(config=config, voice_model='v9'))
            self.assertEqual(legacy['name'], 'v9')
            self.assertEqual(legacy['files'], model['files'])
            self.assertNotEqual(legacy['fingerprint'], model['fingerprint'])
            with self.assertRaises(ValueError):
                resolve(config, 'v9.1', 300)
            with self.assertRaises(ValueError):
                selected_epoch({'details': {'voiceModel': 'v9.1', 'voiceEpoch': 300}})
            with self.assertRaises(ValueError):
                selected_range({'details': {'voiceModel': 'v9.1', 'voiceEpochRange': {'start': 10, 'end': 250}}})
            (release / RVC_FILES['index']).write_bytes(b'wrong index')
            with self.assertRaisesRegex(ValueError, 'changed'):
                capabilities(config)

    def test_completion_metadata_carries_verified_v8_identity(self):
        from worker import metadata
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory); files = []
            for ext in ['mp3', 'wav']:
                path = root / (ext + 's') / ('test.' + ext)
                path.parent.mkdir(); path.write_bytes(b'local metadata fixture')
                files.append({'path': str(path), 'bytes': path.stat().st_size, 'sha256': sha(path)})
            config = {'settings': {'output_dir': str(root)}}
            result = {'status': 'verified', 'new_training': False, 'voice_model': 'v8',
                      'generation_profile': 'v8', 'duration': 120, 'files': files}
            with patch('worker.make_sheet', return_value={'text': 'Fixture lyrics'}), patch('worker.export_sheet'):
                _, record = metadata(config, {'title': 'V8 fixture'}, result, 'v8')
                self.assertEqual(record['voiceModel'], 'v8')
                self.assertEqual(record['generationProfile'], 'v8')
                with self.assertRaisesRegex(ValueError, 'generation profile'):
                    metadata(config, {'title': 'V8 fixture'}, {**result, 'generation_profile': None}, 'v8')
                with self.assertRaisesRegex(ValueError, 'voice model'):
                    metadata(config, {'title': 'V8 fixture'}, {**result, 'voice_model': 'v7'}, 'v8')
                for voice in ['v6', 'v7']:
                    legacy = {k: v for k, v in result.items() if k != 'generation_profile'}
                    legacy['voice_model'] = voice
                    _, record = metadata(config, {'title': 'Legacy fixture'}, legacy, voice)
                    self.assertEqual(record['voiceModel'], voice)
                    self.assertNotIn('generationProfile', record)


if __name__ == '__main__': unittest.main()
