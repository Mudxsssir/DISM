"""Native Windows window for Stockroom."""
import logging
import threading
from http.server import ThreadingHTTPServer

import app


def main():
    app.DB.parent.mkdir(parents=True, exist_ok=True)
    logging.basicConfig(filename=app.DB.parent / "desktop.log", level=logging.INFO)
    try:
        import webview

        app.initialize()
        server = ThreadingHTTPServer(("127.0.0.1", 0), app.Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            webview.create_window(
                "Stockroom",
                f"http://127.0.0.1:{server.server_port}",
                width=1280,
                height=820,
                min_size=(800, 560),
            )
            webview.start(gui="edgechromium", private_mode=False,
                          icon=str(app.RESOURCE_ROOT / "assets" / "stockroom.ico"),
                          storage_path=str(app.DB.parent / "webview"))
        finally:
            server.shutdown()
            server.server_close()
            thread.join()
    except Exception:
        logging.exception("Stockroom could not start")
        import ctypes
        ctypes.windll.user32.MessageBoxW(
            None,
            "Stockroom could not start. Check that Microsoft Edge WebView2 Runtime is installed. "
            "Details are in the Stockroom desktop.log file in your local application data folder.",
            "Stockroom",
            0x10,
        )


if __name__ == "__main__":
    main()
