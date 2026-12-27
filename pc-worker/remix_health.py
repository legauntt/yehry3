"""Periodically certify retained remix sources without claiming or rendering jobs."""
import json
import time
import urllib.request
from pathlib import Path
from common import APIError, load, save, utc
from remix_sources import archive_vocals, resolve

CHECK_SECONDS = 6 * 60 * 60
RETRY_SECONDS = 15 * 60
# Scheduled polls are two minutes apart. Yield between recordings so that a
# large library cannot take over the worker for several polls.
SLICE_SECONDS = 40


def live_sources(api):
    inventory = api.call('/remix-sources')
    if inventory.get('liveOnly') is True:
        return inventory['sources']
    # Older Chairlift instances include archived songs. Use only the public
    # archive list, without sending worker credentials to the catalog.
    with urllib.request.urlopen(api.base + '/catalog', timeout=10) as response:
        archived = set(json.load(response)['archived'])
    return [s for s in inventory['sources'] if s['songId'] not in archived]


def check_library(config, api, *, deadline=None):
    journal = Path(config['state_dir']) / 'remix-source-health.json'
    sources = live_sources(api)
    report = {'at': utc(), 'sources': [], 'complete': False}
    # Manual checks always start fresh. Scheduled checks resume against a fresh
    # inventory and discard any removed or replaced recording.
    if deadline is not None and journal.exists():
        previous = load(journal)
        if previous.get('complete') is False:
            report['at'] = previous['at']
            current = {s['songId']: s['sha256'] for s in sources}
            report['sources'] = [r for r in previous['sources']
                                 if current.get(r['song_id']) == r['sha256']]
    done = {row['song_id'] for row in report['sources']}
    for source in sources:
        if source['songId'] in done:
            continue
        if deadline is not None and time.monotonic() >= deadline:
            break
        row = {'song_id': source['songId'], 'sha256': source['sha256']}
        marker = {key: source[key] for key in ('version', 'url', 'sha256', 'bytes')}
        try:
            archive_vocals(config, source)
            resolve(config, source)
        except (OSError, ValueError) as error:
            row.update(status='unavailable', reason=str(error))
        else:
            row['status'] = 'ready'
        try:
            path = '/songs/' + source['songId'] + '/remix-source'
            api.call(path + ('/unavailable' if row['status'] == 'unavailable' else ''), marker)
        except APIError as error:
            # The song can leave the catalog between enumeration and the POST.
            missing = error.status == 404 and str(error) == 'Published song not found.'
            row.update(status='skipped' if missing else 'error', reason=str(error))
        except Exception as error:
            row.update(status='error', reason=str(error))
        report['sources'].append(row)
        save(journal, report)
    else:
        report['complete'] = True
    report['counts'] = {status: sum(row['status'] == status for row in report['sources'])
                        for status in ('ready', 'unavailable', 'skipped', 'error')}
    save(journal, report)
    return report


def check_due(config, api, now=None):
    if not config.get('catalog_remix_health'): return
    now = time.time() if now is None else now
    schedule = Path(config['state_dir']) / 'remix-source-health-schedule.json'
    if schedule.exists() and load(schedule).get('next_check', 0) > now: return
    # Persist before network activity. An outage must not hold up normal production.
    save(schedule, {'next_check': now + RETRY_SECONDS, 'at': utc()})
    try:
        report = check_library(config, api, deadline=time.monotonic() + SLICE_SECONDS)
        if not report['complete']:
            save(schedule, {'next_check': now, 'at': utc()})
        elif not report['counts']['error']:
            save(schedule, {'next_check': now + CHECK_SECONDS, 'at': utc()})
    except Exception as error:
        save(Path(config['state_dir']) / 'remix-source-health-error.json', {'at': utc(), 'error': str(error)})
