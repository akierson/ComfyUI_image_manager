"""Static dev server for the Playwright specs.

Serves the repo root like ``python -m http.server`` and additionally maps the
backend's ``/image-manager/css/`` route onto ``static/css/`` so index.html's
stylesheet links resolve the same way they do under ComfyUI.
"""
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CSS_PREFIX = "/image-manager/css/"
APP_JS_PREFIX = "/image-manager/app/js/"  # maps to static/js/
APP_ASSETS_PREFIX = "/image-manager/app/assets/"  # maps to dist/assets/ (built Vue shell)


class Handler(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        if path.startswith(CSS_PREFIX):
            path = "/static/css/" + path[len(CSS_PREFIX):]
        if path.startswith(APP_JS_PREFIX):
            path = "/static/js/" + path[len(APP_JS_PREFIX):]
        if path.startswith(APP_ASSETS_PREFIX):
            path = "/dist/assets/" + path[len(APP_ASSETS_PREFIX):]
        if path == "/image-manager/legacy":
            path = "/web/index.html"
        if path == "/image-manager":
            path = "/dist/index.html"
        return super().translate_path(path)


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8766
    ThreadingHTTPServer(("", port), partial(Handler, directory=str(ROOT))).serve_forever()
