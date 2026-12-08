"""Helpers for the REPORT-PHASE2 API tests. The password of the throwaway test accounts of the scratch copy comes from the environment variable RCPW (never stored)."""
import json, os, sys, time, urllib.request, urllib.error
BASE = os.environ.get("RC_BASE", "http://localhost:5100/api")
PW = os.environ["RCPW"]

class Session:
    def __init__(self, username):
        self.username = username
        status, body, _ = raw("POST", "/auth/login", {"username": username, "password": PW})
        if status != 200:
            raise SystemExit(f"login {username} failed: {status} {body[:200]}")
        self.token = json.loads(body)["accessToken"]
    def call(self, method, path, body=None, headers=None, binary=False):
        return raw(method, path, body, {"Authorization": "Bearer " + self.token, **(headers or {})}, binary)
    def json(self, method, path, body=None, headers=None):
        status, text, _ = self.call(method, path, body, headers)
        try: data = json.loads(text) if text else None
        except ValueError: data = text
        return status, data
    def signature(self):
        status, body, _ = raw("POST", "/auth/verify-signature", {"username": self.username, "password": PW}, {"Authorization": "Bearer " + self.token})
        if status != 200: raise SystemExit(f"verify-signature failed {status} {body[:200]}")
        return json.loads(body)["signatureToken"]

def raw(method, path, body=None, headers=None, binary=False):
    data = None if body is None else json.dumps(body).encode()
    request = urllib.request.Request(BASE + path, data=data, method=method, headers={"Content-Type": "application/json", **(headers or {})})
    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            content = response.read()
            return response.status, (content if binary else content.decode("utf-8", "replace")), dict(response.headers)
    except urllib.error.HTTPError as error:
        content = error.read()
        return error.code, (content if binary else content.decode("utf-8", "replace")), dict(error.headers)

RESULTS = []
def check(name, condition, detail=""):
    RESULTS.append((name, bool(condition)))
    print(("PASS " if condition else "FAIL ") + name + ((" :: " + str(detail)[:300]) if (detail and not condition) else ""), flush=True)
    return condition

def summary():
    bad = [n for n, ok in RESULTS if not ok]
    print(f"\n{len(RESULTS) - len(bad)}/{len(RESULTS)} passed" + ("" if not bad else "; FAILED: " + "; ".join(bad)))
    return 1 if bad else 0
