"""Checks the "most replayed" finder and the part download. No internet needed: the video is served from this computer.

Run from the project folder:  python tests/link_test.py
"""
import functools
import http.server
import pathlib
import subprocess
import sys
import tempfile
import threading

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

from fastapi.testclient import TestClient  # noqa: E402

from app import ingest, main  # noqa: E402

failed = 0


def check(name, ok, note=""):
    global failed
    print(f"{'ok  ' if ok else 'FAIL'} {name} {note}")
    failed += not ok


# A 20-minute video: high at the very start (as always on YouTube), one big peak at 10:06 and a smaller one at 15:06.
values = [1.0, 0.8, 0.5, 0.3] + [0.2] * 96
values[50], values[75] = 0.95, 0.7
heat = [{"start_time": i * 12, "end_time": i * 12 + 12, "value": v} for i, v in enumerate(values)]
found = ingest.most_replayed(heat, 1200)
check("the biggest real peak comes first, not the opening", found[0]["start"] < 606 < found[0]["end"], str(found[0]))
check("the second peak is found too", found[1]["start"] < 906 < found[1]["end"], str(found[1]))
check("flat parts are left out", len(found) <= 3, f"{len(found)} moments")
check("moments never overlap", all(a["end"] <= b["start"] or b["end"] <= a["start"] for a in found for b in found if a is not b))
check("a video without a graph gives no moments", ingest.most_replayed([], 1200) == [])

with tempfile.TemporaryDirectory() as tmp:
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=640x360:r=25", "-f", "lavfi", "-i", "sine=f=300", "-t", "30",
                    "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", f"{tmp}/talk.mp4"], check=True)
    http.server.SimpleHTTPRequestHandler.log_message = lambda *a: None
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=tmp)
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    server.handle_error = lambda *a: None  # the downloader hangs up as soon as it has what it needs
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}/talk.mp4"
    client = TestClient(main.app)
    ask = {"url": url, "start": 10, "end": 18}
    check("no permission given, nothing downloaded", client.post("/api/part", json=ask).status_code == 400)
    check("'allowed' needs a note saying where", client.post("/api/part", json={**ask, "basis": "allowed"}).status_code == 400)
    res = client.post("/api/part", json={**ask, "basis": "mine"})
    check("the part is fetched", res.status_code == 200, res.text[:200])
    if res.status_code == 200:
        file = main.config.PARTS / res.json()["file"].split("/parts/")[1]
        length = float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(file)]))
        check("it is only the asked seconds", abs(length - 8) < 0.5, f"{length:.2f} s")
        check("the studio can open it", client.get(res.json()["file"]).status_code == 200)
        main.shutil.rmtree(file.parent)
    server.shutdown()
sys.exit(1 if failed else 0)
