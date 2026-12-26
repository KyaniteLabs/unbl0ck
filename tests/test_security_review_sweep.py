"""End-to-end offline sweep behavior for the trusted review relay."""
import contextlib
import io
import json
import os
import sys
import unittest
import urllib.error
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parents[1] / "scripts"))
import security_review as relay

ENDPOINT = "https://gateway.example/p/security/webhooks/github-pr-security"
SECRET = "synthetic-key-for-offline-test-only-123456789"


def pr(number):
    return {
        "number": number, "state": "open", "draft": False,
        "head": {"sha": "a" * 40},
        "base": {"sha": "b" * 40, "repo": {"id": relay.REPOSITORY_ID, "full_name": relay.REPOSITORY}},
    }


def approved(number):
    identity, _ = relay.Snapshot.from_pr(pr(number)).payload()
    marker = {"review_id": identity, "head_sha": "a" * 40, "base_sha": "b" * 40, "verdict": "pass"}
    return {
        "id": 9, "user": {"id": 1234}, "state": "APPROVED", "commit_id": "a" * 40,
        "body": "<!-- unbl0ck-security-review " + json.dumps(marker) + " -->",
    }


class Response(io.BytesIO):
    def __init__(self, status, obj):
        super().__init__(json.dumps(obj).encode())
        self.status = status


class OfflineOpener:
    def __init__(self, *, api_failure=False, receiver_failure=False):
        self.api_failure = api_failure
        self.receiver_failure = receiver_failure
        self.requests = []

    def open(self, req, timeout):
        url = req.full_url
        self.requests.append(url)
        if url == ENDPOINT:
            if self.receiver_failure:
                raise urllib.error.URLError("fixture outage")
            payload = json.loads(req.data)
            return Response(202, {
                "status": "accepted", "delivery_id": payload["review_id"],
                "route": relay.ROUTE, "event": relay.EVENT,
            })
        prefix = f"https://api.github.com/repos/{relay.REPOSITORY}/"
        assert url.startswith(prefix)
        path = url[len(prefix):]
        if path.startswith("pulls?"):
            return Response(200, [pr(1), pr(2), pr(3)])
        number = int(path.split("/")[1].split("?")[0])
        if number == 1 and self.api_failure:
            raise urllib.error.URLError("fixture PR-specific outage")
        if "/reviews?" in path:
            return Response(200, [approved(number)] if number == 2 else [])
        return Response(200, pr(number))


class TestSweepReconciliation(unittest.TestCase):
    def run_fixture(self, **kwargs):
        opener = OfflineOpener(**kwargs)
        transport = relay.Transport(opener=opener, sleep=lambda _: None)
        env = {
            "GITHUB_TOKEN": "fake-read-token", "HERMES_SECURITY_WEBHOOK_URL": ENDPOINT,
            "HERMES_SECURITY_WEBHOOK_SECRET": SECRET, "HERMES_SECURITY_GITHUB_USER_ID": "1234",
        }
        stdout, stderr = io.StringIO(), io.StringIO()
        with (
            patch.object(relay, "Transport", return_value=transport),
            patch.dict(os.environ, env, clear=True),
            patch.object(sys, "argv", ["security_review.py"]),
            contextlib.redirect_stdout(stdout),
            contextlib.redirect_stderr(stderr),
        ):
            self.assertEqual(relay.main(), 1)
        return opener.requests, [json.loads(line) for line in stdout.getvalue().splitlines()], stderr.getvalue()

    def test_pr_read_failure_does_not_skip_other_prs(self):
        calls, rows, err = self.run_fixture(api_failure=True)
        self.assertEqual([(row["number"], row["status"]) for row in rows], [(2, "pass"), (3, "pending")], err)
        self.assertEqual(calls.count(ENDPOINT), 1)

    def test_receiver_outage_defers_only_delivery_not_verdict_reconciliation(self):
        calls, rows, err = self.run_fixture(receiver_failure=True)
        self.assertEqual([(row["number"], row["status"]) for row in rows], [(2, "pass"), (3, "pending")], err)
        self.assertEqual(next(row for row in rows if row["number"] == 3)["delivery"], "deferred")
        self.assertEqual(calls.count(ENDPOINT), 4)


if __name__ == "__main__":
    unittest.main(verbosity=2)
