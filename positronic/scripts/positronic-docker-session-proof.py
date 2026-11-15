#!/usr/bin/env python3
"""Admit one prompt in a fresh V2 session and observe without repeating effects."""
import argparse
import base64
import hashlib
import json
import os
import re
from pathlib import Path
import secrets
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def request(base, route, password, timeout, payload=None, ca_file=None):
    headers = {'Accept': 'application/json'}
    if password is not None:
        headers['Authorization'] = 'Basic ' + base64.b64encode(('opencode:' + password).encode()).decode()
    body = None if payload is None else json.dumps(payload).encode()
    if body is not None:
        headers['Content-Type'] = 'application/json'
    req = urllib.request.Request(base + route, data=body, headers=headers)
    handlers = [NoRedirect()]
    if ca_file:
        handlers.append(urllib.request.HTTPSHandler(context=ssl.create_default_context(cafile=str(ca_file))))
    with urllib.request.build_opener(*handlers).open(req, timeout=timeout) as response:
        return json.load(response)


def request_ids(value):
    if isinstance(value, str):
        if len(value) > 65536:
            return []
        try:
            return request_ids(json.loads(value))
        except (ValueError, RecursionError):
            return []
    if isinstance(value, list):
        return [item for child in value for item in request_ids(child)]
    if not isinstance(value, dict):
        return []
    result = [item for key, item in value.items() if key in ('requestID', 'requestId')
              and isinstance(item, str) and re.fullmatch(r'[A-Za-z0-9_.:-]{1,200}', item)]
    return result + [item for child in value.values() for item in request_ids(child)]


def run(args):
    token = secrets.token_hex(16)
    session = 'ses_d5' + token
    message = 'msg_d5' + token
    result = {'sessionID': session, 'messageID': message, 'requestIDs': [], 'callIDs': [], 'status': 'incomplete', 'stage': 'prepared'}
    fd = os.open(args.evidence, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'w') as out:
        def save():
            out.write(json.dumps(result, separators=(',', ':')) + '\n')
            out.flush()
            os.fsync(out.fileno())
        save()
        deadline = time.monotonic() + args.deadline
        base = args.url.rstrip('/')
        password = None
        def call(route, payload=None):
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise TimeoutError('deadline reached')
            return request(base, route, password, min(args.timeout, remaining), payload, args.ca_file)
        try:
            password = args.password_file.read_text().strip() if args.password_file else None
            # A caller-supplied ID is adoptive; refuse an existing Session before creation.
            try:
                call('/api/session/' + session)
            except urllib.error.HTTPError as error:
                if error.code != 404:
                    raise
                error.close()
            else:
                raise ValueError('generated session already exists')
            # IDs are durable before either mutating request. Never retry a POST.
            result['stage'] = 'creating-session-uncertain'
            save()
            created = call('/api/session', {'id': session})
            if created.get('data', {}).get('id') != session:
                raise ValueError('create returned unexpected session ID')
            result['stage'] = 'admission-uncertain'
            save()
            admitted = call('/api/session/' + session + '/prompt', {'id': message, 'prompt': {'text': args.prompt}})
            if admitted.get('data', {}).get('id') != message or admitted.get('data', {}).get('sessionID') != session:
                raise ValueError('admission returned unexpected IDs')
            result['stage'] = 'observing'
            save()
            after = 0
            saw_step = False
            settled = False
            tool_failed = False
            for _ in range(args.attempts):
                page = call('/api/session/' + session + '/history?after=' + str(after))
                events = page.get('data')
                if not isinstance(events, list):
                    raise ValueError('invalid session history')
                for event in events:
                    seq = event.get('durable', {}).get('seq')
                    if not isinstance(seq, int) or seq <= after:
                        raise ValueError('invalid history sequence')
                    after = seq
                    data = event.get('data', {})
                    call_id = data.get('callID')
                    if isinstance(call_id, str) and re.fullmatch(r'[A-Za-z0-9_.:-]{1,200}', call_id) and call_id not in result['callIDs']:
                        result['callIDs'].append(call_id)
                    # Runtime derives its durable request ID from the Session and tool-call IDs.
                    if (event.get('type') == 'session.next.tool.called' and data.get('tool') in
                            ('deployment_submit', 'image_build', 'image_scan', 'image_job', 'image_authorize', 'image_remove')
                            and isinstance(data.get('assistantMessageID'), str) and isinstance(call_id, str)
                            and all(re.fullmatch(r'[A-Za-z0-9_.:-]{1,200}', value) for value in (data['assistantMessageID'], call_id))):
                        source = json.dumps(['positronic-runtime-v1', session, data['assistantMessageID'], call_id], separators=(',', ':'))
                        derived = hashlib.sha256(source.encode()).hexdigest()
                        if derived not in result['requestIDs']:
                            result['requestIDs'].append(derived)
                    for request_id in request_ids({key: data.get(key) for key in ('input', 'result', 'structured', 'content', 'error')}):
                        if request_id not in result['requestIDs']:
                            result['requestIDs'].append(request_id)
                    kind = event.get('type')
                    if kind == 'session.next.step.started':
                        saw_step, settled = True, False
                    if kind == 'session.next.tool.failed':
                        tool_failed = True
                    if kind == 'session.next.step.failed':
                        result.update(status='failed', stage='provider-step-failed')
                        save()
                        return 1
                    if kind == 'session.next.step.ended':
                        settled = True
                result['lastSequence'] = after
                save()
                if page.get('hasMore'):
                    continue
                active = call('/api/session/active').get('data')
                if not isinstance(active, dict):
                    raise ValueError('invalid active-session response')
                if saw_step and settled and session not in active:
                    result.update(status='failed' if tool_failed else 'observed', stage='idle-after-step')
                    save()
                    return 1 if tool_failed else 0
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    break
                time.sleep(min(args.interval, remaining))
            result.update(status='blocked', stage='observation-incomplete')
        except (OSError, TimeoutError, ValueError, KeyError, TypeError) as error:
            result.update(status='blocked', diagnostic=type(error).__name__)
        save()
        return 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url', required=True)
    parser.add_argument('--password-file', type=Path)
    parser.add_argument('--ca-file', type=Path, help='trusted CA for the HTTPS server')
    parser.add_argument('--evidence', type=Path, required=True)
    parser.add_argument('--prompt', required=True)
    parser.add_argument('--deadline', type=float, default=120)
    parser.add_argument('--timeout', type=float, default=10)
    parser.add_argument('--attempts', type=int, default=30)
    parser.add_argument('--interval', type=float, default=2)
    args = parser.parse_args()
    url = urllib.parse.urlsplit(args.url)
    if url.scheme not in ('http', 'https') or not url.hostname or url.username or url.password or url.query or url.fragment:
        parser.error('URL must be an HTTP(S) origin without credentials, query or fragment')
    if min(args.deadline, args.timeout, args.attempts, args.interval) <= 0 or not args.prompt:
        parser.error('prompt, deadline, timeout, interval and attempts must be positive')
    return run(args)


if __name__ == '__main__':
    raise SystemExit(main())
