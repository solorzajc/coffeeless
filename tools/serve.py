# Local dev server: like `python -m http.server`, but tells browsers (and NZXT CAM) not to cache anything.
# Without it, CAM can keep old copies of some modules and mix them with new ones, which leaves the screen blank.
#
#   python tools/serve.py [port]           normal
#   python tools/serve.py [port] --fresh   start as a new user: each browser (CAM included) deletes what coffeeless
#                                          had saved at this address, once, the next time it loads the page
import sys
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

args = sys.argv[1:]
fresh = '--fresh' in args
port = int(next((a for a in args if a.isdigit()), 8765))
root = Path(__file__).resolve().parent.parent  # repo root

mark = time.time_ns()
# Runs before the app. The mark is different on every start, so later reloads keep what you do from then on.
RESET = f"""<script>
      if (localStorage.getItem('coffeeless.fresh') !== '{mark}') {{
        localStorage.clear();
        indexedDB.deleteDatabase('coffeeless');
        localStorage.setItem('coffeeless.fresh', '{mark}');
      }}
    </script>"""


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def do_GET(self):
        if not fresh or self.path.split('?')[0] not in ('/', '/index.html'):
            return super().do_GET()
        page = (root / 'index.html').read_text(encoding='utf-8').replace('<head>', '<head>\n    ' + RESET, 1).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(page)))
        self.end_headers()
        self.wfile.write(page)


class Server(ThreadingHTTPServer):
    # On Windows, "reuse address" would let two servers share the port without any error.
    allow_reuse_address = sys.platform != 'win32'


try:
    server = Server(('', port), partial(Handler, directory=str(root)))
except OSError:
    sys.exit(f'Port {port} is already in use. Stop the other server first (Ctrl+C in its window).')
print(f'coffeeless at http://localhost:{port}/' + (' (fresh: starts as a new user)' if fresh else ''), flush=True)
try:
    server.serve_forever()
except KeyboardInterrupt:
    pass
