"""Read-only comparison of a completed Eleven Music job and today's request builder."""
import argparse
import json
from pathlib import Path

from common import fingerprint, load, sha
from music_backend import composition, verify
from paid_music import provider_request, validated_request


def audit(job):
    request = load(job / 'render-request.json')
    work = Path(load(job / 'render-result.json')['work_path'])
    verify(work, load(work / 'desktop-job.json'))
    inputs, frozen, duration, _ = validated_request(work)
    receipt = load(work / 'paid-receipt.json')
    original = provider_request(frozen)
    if (request['prompt_id'] != inputs['prompt_id'] or receipt['prompt_id'] != inputs['prompt_id']
            or receipt['request_hash'] != inputs['request_hash']
            or receipt['provider_request_hash'] != fingerprint(original)
            or receipt['sha256'] != sha(work / 'paid-original.mp3')):
        raise ValueError('Job, provider request or original audio differs from the receipt')

    plan = request['plan']
    revised = provider_request(composition(plan, frozen['seed']))
    def without_styles(body):
        return [(chunk['text'], chunk['duration_ms']) for chunk in body['composition_plan']['chunks']]

    if (original['model_id'] != revised['model_id'] or original['seed'] != revised['seed']
            or without_styles(original) != without_styles(revised)):
        raise ValueError('Model, seed, section wording or timing changed')

    def copies(body):
        return sum(plan['arrangement'] in c['positive_styles'] for c in body['composition_plan']['chunks'])

    if copies(revised):
        raise ValueError('Full arrangement still present in the new styles')
    return dict(title=plan['title'], duration_ms=duration, attempt=receipt['attempt'],
                sections=len(without_styles(original)), original_arrangements=copies(original),
                revised_arrangements=copies(revised), receipt_verified=True, lyrics_and_timing_unchanged=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('jobs', nargs='+', type=Path, help='Completed worker job directories')
    for job in parser.parse_args().jobs:
        print(json.dumps(audit(job), ensure_ascii=False))
