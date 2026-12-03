# Local dev server: like `python -m http.server`, but tells browsers (and NZXT CAM) not to cache anything.
# Without it, CAM can keep old copies of some modules and mix them with new ones, which leaves the screen blank.
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class NoCache(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
root = Path(__file__).resolve().parent.parent  # repo root
ThreadingHTTPServer(('', port), partial(NoCache, directory=str(root))).serve_forever()
