#!/usr/bin/env python3
import hashlib
import importlib.util
import json
from pathlib import Path
import sys
import tempfile
import unittest
import urllib.error
from types import SimpleNamespace
from unittest.mock import patch

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('proof', Path(__file__).resolve().parents[1] / 'scripts/positronic-docker-session-proof.py')
proof = importlib.util.module_from_spec(spec)
spec.loader.exec_module(proof)


class ProofTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.args = SimpleNamespace(evidence=Path(self.temp.name) / 'proof.json', url='http://localhost', password_file=None, ca_file=None,
                                    deadline=5, timeout=1, attempts=2, interval=0.001, prompt='fixture')

    def evidence(self):
        return json.loads(self.args.evidence.read_text().splitlines()[-1])

    @patch.object(proof, 'request')
    def test_observes_ids_and_never_writes_contents(self, request):
        def response(base, route, password, timeout, payload=None, ca_file=None):
            if route.startswith('/api/session/ses_') and route.count('/') == 3:
                raise urllib.error.HTTPError(route, 404, 'absent', None, None)
            if route == '/api/session':
                return {'data': {'id': payload['id']}}
            if route.endswith('/prompt'):
                return {'data': {'id': payload['id'], 'sessionID': route.split('/')[3]}}
            if '/history?' in route:
                return {'data': [{'type': 'session.next.step.started', 'durable': {'seq': 1}, 'data': {}},
                    {'type': 'session.next.tool.called', 'durable': {'seq': 2}, 'data': {'callID': 'call-fixture', 'assistantMessageID': 'msg-assistant', 'tool': 'deployment_submit', 'input': {'requestId': 'req-fixture', 'password': 'secret'}}},
                    {'type': 'session.next.step.ended', 'durable': {'seq': 3}, 'data': {}}], 'hasMore': False}
            return {'data': {}}
        request.side_effect = response
        self.assertEqual(proof.run(self.args), 0)
        result = self.evidence()
        self.assertEqual(result['callIDs'], ['call-fixture'])
        source = json.dumps(['positronic-runtime-v1', result['sessionID'], 'msg-assistant', 'call-fixture'], separators=(',', ':'))
        self.assertEqual(result['requestIDs'], [hashlib.sha256(source.encode()).hexdigest(), 'req-fixture'])
        self.assertEqual(result['status'], 'observed')
        self.assertNotIn('secret', self.args.evidence.read_text())
        self.assertEqual(sum(call.args[4] is not None for call in request.call_args_list), 2)

    @patch.object(proof, 'request')
    def test_uncertain_admission_keeps_ids_and_is_not_retried(self, request):
        def response(base, route, password, timeout, payload=None, ca_file=None):
            if route.startswith('/api/session/ses_') and route.count('/') == 3:
                raise urllib.error.HTTPError(route, 404, 'absent', None, None)
            if route == '/api/session':
                return {'data': {'id': payload['id']}}
            raise TimeoutError()
        request.side_effect = response
        self.assertEqual(proof.run(self.args), 1)
        self.assertEqual(request.call_count, 3)
        self.assertEqual(self.evidence()['stage'], 'admission-uncertain')
        self.assertTrue(self.evidence()['messageID'].startswith('msg_'))

    @patch.object(proof, 'request')
    def test_tool_failure_is_not_qualification_success(self, request):
        def response(base, route, password, timeout, payload=None, ca_file=None):
            if route.startswith('/api/session/ses_') and route.count('/') == 3:
                raise urllib.error.HTTPError(route, 404, 'absent', None, None)
            if route == '/api/session':
                return {'data': {'id': payload['id']}}
            if route.endswith('/prompt'):
                return {'data': {'id': payload['id'], 'sessionID': route.split('/')[3]}}
            if '/history?' in route:
                return {'data': [{'type': 'session.next.step.started', 'durable': {'seq': 1}, 'data': {}},
                    {'type': 'session.next.tool.failed', 'durable': {'seq': 2}, 'data': {'callID': 'call-failed'}},
                    {'type': 'session.next.step.ended', 'durable': {'seq': 3}, 'data': {}}], 'hasMore': False}
            return {'data': {}}
        request.side_effect = response
        self.assertEqual(proof.run(self.args), 1)
        self.assertEqual(self.evidence()['status'], 'failed')
        self.assertEqual(self.evidence()['callIDs'], ['call-failed'])

    @patch.object(proof, 'request')
    def test_empty_history_does_not_claim_success(self, request):
        def response(base, route, password, timeout, payload=None, ca_file=None):
            if route.startswith('/api/session/ses_') and route.count('/') == 3:
                raise urllib.error.HTTPError(route, 404, 'absent', None, None)
            if route == '/api/session':
                return {'data': {'id': payload['id']}}
            if route.endswith('/prompt'):
                return {'data': {'id': payload['id'], 'sessionID': route.split('/')[3]}}
            return {'data': [] if '/history?' in route else {}, 'hasMore': False}
        request.side_effect = response
        self.assertEqual(proof.run(self.args), 1)
        self.assertEqual(self.evidence()['status'], 'blocked')
        self.assertEqual(sum(call.args[4] is not None for call in request.call_args_list), 2)


if __name__ == '__main__':
    unittest.main()
