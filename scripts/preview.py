"""Serve only the generated static site on loopback. No npm or external data needed."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import argparse
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--port", type=int, default=8000)
args = parser.parse_args()
root = Path(__file__).resolve().parents[1] / ".build-pages"
if not (root / "index.html").exists():
    parser.error("Build with python web/build.py first.")
handler = partial(SimpleHTTPRequestHandler, directory=str(root))
with ThreadingHTTPServer(("127.0.0.1", args.port), handler) as server:
    print(f"MoonFall at http://127.0.0.1:{server.server_port}/?view=mujoco", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
