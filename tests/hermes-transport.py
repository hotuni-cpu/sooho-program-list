"""Hermes archive adapter tests. Only synthetic data and local HTTP stubs."""
import io
import json
import sys
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "hermes-bridge"))
import server


class ArchiveRequests(unittest.TestCase):
    @patch.object(server.request, "build_opener")
    def test_service_identity_and_authentication(self, factory):
        with self.assertRaises(server.ApiError) as err:
            server.worker(None, "voice-read", id="voice-0000000000")
        self.assertEqual(err.exception.status, 403)
        factory.assert_not_called()
        factory.return_value.open.return_value = io.BytesIO(b'{"lines":[]}')
        self.assertEqual(server.worker("example", "voice-read", id="voice-0000000000"), {"lines":[]})
        req = factory.return_value.open.call_args.args[0]
        self.assertEqual(req.full_url, server.WORKER)
        self.assertEqual(req.get_header("User-agent"), "Sooho-Hermes-Memory/1.0")
        self.assertEqual(req.get_header("Origin"), server.ORIGIN)
        self.assertEqual(json.loads(req.data), {"action":"voice-read", "key":"example", "id":"voice-0000000000"})
        self.assertIsInstance(factory.call_args.args[0], server.NoRedirect)

    @patch.object(server.request, "build_opener")
    def test_auth_and_gateway_denials(self, factory):
        for body, expected in ((b'{}',403), (b'{"error_code":1010}',502),
                               (b'<html>access denied</html>',502), (b'{"error":"other"}',502)):
            with self.subTest(body=body):
                factory.return_value.open.side_effect = HTTPError(server.WORKER,403,"",{},io.BytesIO(body))
                with self.assertRaises(server.ApiError) as err:
                    server.worker("example", "voice-read", id="voice-0000000000")
                self.assertEqual(err.exception.status,expected)
                if b"1010" in body:
                    self.assertIn("1010",err.exception.message)


if __name__ == "__main__":
    unittest.main()
