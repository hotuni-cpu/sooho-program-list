"""Authenticated recall using the official Hermes session store and Sooho's private R2 archive.
The R2 archive is authoritative. Each search rebuilds a temporary session in Hermes.
No model calls, raw conversation logging, polling, or persistent local copies.
"""
import base64
import hashlib
import json
import os
import re
import socket
import tempfile
from http.server import BaseHTTPRequestHandler, HTTPServer
from importlib.metadata import version
from pathlib import Path
from urllib import request, error

ORIGIN = "https://hotuni-cpu.github.io"
WORKER = "https://sooho-sound.hotuni.workers.dev/admin-room"
# Cloudflare error 1010 can reject urllib's default identity before the Worker sees
# the request. Identify this service truthfully, without changing authorization.
ARCHIVE_CLIENT = "Sooho-Hermes-Memory/1.0"
PREFIX = "SOOHO-HERMES-RAW/1 "
ROOM = re.compile(r"voice-[a-f0-9]{10}\Z")
MAX_FILE = 1024 * 1024
MAX_REPLY = 5 * 1024 * 1024

class ApiError(Exception):
    def __init__(self, status, message):
        self.status, self.message = status, message

class NoRedirect(request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def worker(key, action, **params):
    if not isinstance(key, str) or not key or len(key) > 1024:
        raise ApiError(403, "관리자 인증이 필요합니다.")
    body = json.dumps(dict(params, action=action, key=key)).encode()
    req = request.Request(WORKER, data=body, headers={
        "Content-Type": "application/json", "Origin": ORIGIN, "User-Agent": ARCHIVE_CLIENT,
        "Accept": "application/json", "Cache-Control": "no-store",
    }, method="POST")
    try:
        with request.build_opener(NoRedirect()).open(req, timeout=18) as resp:
            data = resp.read(MAX_REPLY + 1)
            if len(data) > MAX_REPLY:
                raise ApiError(413, "대화가 검색 한도를 초과했습니다.")
            return json.loads(data)
    except error.HTTPError as exc:
        if exc.code == 403:
            # Only the admin-room Worker returns an empty JSON object on denied
            # access. Edge blocks must not log the administrator out of the UI.
            try:
                denied = json.loads(exc.read(8192))
            except (OSError, ValueError):
                denied = None
            finally:
                exc.close()
            if denied == {}:
                raise ApiError(403, "관리자 인증이 필요합니다.") from None
            if isinstance(denied, dict) and str(denied.get("error_code")) == "1010":
                raise ApiError(502, "저장소 연결이 차단되었습니다. 서버 연결을 확인하세요. (Cloudflare 1010)") from None
            raise ApiError(502, "헤르메스 서버에서 저장소로 연결할 수 없습니다.") from None
        if exc.code == 404:
            raise ApiError(404, "선택한 대화가 없습니다.") from None
        raise ApiError(503, "기존 비공개 저장소에 연결되지 않았습니다.") from None
    except (error.URLError, TimeoutError, OSError, ValueError):
        raise ApiError(503, "기존 비공개 저장소에 연결되지 않았습니다.") from None

def original_file(lines):
    if not lines or not lines[0].get("text", "").startswith(PREFIX):
        return None
    try:
        meta = json.loads(lines[0]["text"][len(PREFIX):])
        raw = base64.b64decode("".join(row["text"] for row in lines[1:]), validate=True)
        if len(raw) != meta["bytes"] or len(raw) > MAX_FILE or hashlib.sha256(raw).hexdigest() != meta["sha256"]:
            raise ValueError("incomplete")
        return meta, raw.decode("utf-8-sig")
    except (ValueError, KeyError, TypeError):
        raise ApiError(409, "원문 파일이 아직 완전히 저장되지 않았거나 손상되었습니다.") from None

def records(lines):
    original = original_file(lines)
    if original is not None:
        meta, text = original
        # Keep each subtitle block intact, including timecodes. TXT/MD line boundaries
        # provide useful evidence without fabricating speaker identities.
        blocks = re.split(r"(?<=\n)\s*\r?\n", text) if "-->" in text else text.splitlines(keepends=True)
        if not blocks:
            blocks = [text]
        return [
            {"who": "원문", "text": part, "location": f"{i+1}번 원문 구간", "file": meta.get("name", "")}
            for i, block in enumerate(blocks)
            for part in (block[j:j+8000] for j in range(0, len(block), 8000))
            if part.strip()
        ]
    result = []
    for i, row in enumerate(lines):
        if not isinstance(row, dict) or row.get("who") not in ("user", "gpt", "claude") or not isinstance(row.get("text"), str):
            raise ApiError(409, "지원하지 않는 대화 기록 형식입니다.")
        if row["text"].strip():
            result.append({"who": row["who"], "text": row["text"], "location": f"{i+1}번 발화"})
    return result

def recall(lines, query, limit=20, require_native=False):
    from hermes_state import SessionDB
    rows = records(lines)
    # Bounded input protects the 512 MB free instance without pretending to search everything.
    if len(rows) > 12000 or sum(len(r["text"].encode()) for r in rows) > MAX_REPLY:
        raise ApiError(413, "이 대화는 한 번에 검색할 수 있는 한도를 초과합니다.")
    with tempfile.TemporaryDirectory(prefix="hermes-recall-") as directory:
        db = SessionDB(Path(directory) / "state.db")
        try:
            db.create_session("roo", "cli")
            by_id = {}
            for i, row in enumerate(rows):
                role = "assistant" if row["who"] in ("gpt", "claude") else "user"
                mid = db.append_message("roo", role, row["text"])
                by_id[str(mid)] = i
            needle = query.casefold()
            # Hermes full-text search plus literal matching for Korean partial-word queries.
            native = db.search_messages('"' + query.replace('"', '""') + '"', limit=limit)
            indexes = {by_id[str(hit["id"])] for hit in native if str(hit["id"]) in by_id}
            if require_native and not indexes:
                raise RuntimeError("Hermes search failed")
            matches = indexes | {i for i, row in enumerate(rows) if needle in row["text"].casefold()}
            ordered = sorted(matches)[:limit]
            hits = [{"match": rows[i], "previous": rows[i-1] if i else None,
                     "next": rows[i+1] if i+1 < len(rows) else None} for i in ordered]
            return {"hits": hits, "scanned": len(rows), "matched": len(matches),
                    "native_matches": len(indexes), "limit": limit, "complete": True}
        finally:
            db.close()

def smoke_test():
    lines = [{"who": "user", "text": "기억 검증 고유문장"}, {"who": "gpt", "text": "답변"}]
    x = recall(lines, "고유문장", require_native=True)
    assert x["hits"][0]["match"]["text"] == lines[0]["text"]
    assert recall(lines, "없는문장")["matched"] == 0
    raw = "1\r\n00:00:00,000 --> 00:00:01,000\r\n한글 원문\r\n".encode()
    meta = {"name":"test.srt","bytes":len(raw),"sha256":hashlib.sha256(raw).hexdigest()}
    encoded = [{"who":"user","text":PREFIX+json.dumps(meta)}, {"who":"user","text":base64.b64encode(raw).decode()}]
    assert original_file(encoded)[1].encode() == raw
    assert recall(encoded, "한글")["matched"] == 1
    print("Hermes native search, Korean recall and original-file integrity smoke tests passed", flush=True)

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_args):
        # No body, query, admin key, transcript or exception text in logs.
        pass
    def respond(self, status, body):
        data = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Length", str(len(data)))
        if self.headers.get("Origin") == ORIGIN:
            self.send_header("Access-Control-Allow-Origin", ORIGIN)
            self.send_header("Vary", "Origin")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)
    def do_GET(self):
        if self.path in ("/", "/healthz"):
            return self.respond(200, {"engine":"hermes-agent","version":version("hermes-agent"),
                "search":"passed","archive_client":ARCHIVE_CLIENT,"storage":"private-r2-archive","storage_auth":"per-request"})
        self.respond(404, {"error":"not found"})
    do_HEAD = do_GET
    def do_OPTIONS(self):
        if self.headers.get("Origin") != ORIGIN or self.path != "/api/search":
            return self.respond(403, {"error":"origin"})
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", ORIGIN)
        self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
    def do_POST(self):
        if self.path != "/api/search":
            return self.respond(404, {"error":"not found"})
        if self.headers.get("Origin") != ORIGIN:
            return self.respond(403, {"error":"origin"})
        try:
            if not self.headers.get("Content-Type", "").startswith("application/json"):
                raise ApiError(415, "JSON required")
            n = int(self.headers.get("Content-Length", "0"))
            if not 0 < n <= 16000:
                raise ApiError(413, "요청 크기를 확인하세요.")
            payload = json.loads(self.rfile.read(n))
            if not isinstance(payload, dict):
                raise ApiError(400, "요청 형식을 확인하세요.")
            room, query = payload.get("room"), payload.get("query")
            if not isinstance(room, str) or not ROOM.fullmatch(room) or not isinstance(query, str) or not 1 <= len(query.strip()) <= 150:
                raise ApiError(400, "대화방과 검색어를 선택하세요.")
            # Only the existing administrator-authenticated read operation may run.
            data = worker(payload.get("key"), "voice-read", id=room)
            if not isinstance(data.get("lines"), list):
                raise ApiError(503, "저장소 응답을 확인하지 못했습니다.")
            self.respond(200, {"room":room, **recall(data["lines"], query.strip())})
        except ApiError as exc:
            self.respond(exc.status, {"error":exc.message})
        except (ValueError, TypeError, AttributeError):
            self.respond(400, {"error":"요청 형식을 확인하세요."})
        except Exception:
            self.respond(503, {"error":"헤르메스 원문 검색에 실패했습니다."})

if __name__ == "__main__":
    smoke_test()
    if os.environ.get("HERMES_TEST_ONLY") != "1":
        # Single request at a time; no idle background jobs or inter-user index.
        server = HTTPServer(("0.0.0.0", int(os.environ.get("PORT", "10000"))), Handler)
        server.timeout = 15
        server.serve_forever()
