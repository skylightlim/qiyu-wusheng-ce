#!/usr/bin/env python3
"""展位本地服务器：python3 serve.py [端口]，自动打开浏览器。
摄像头、麦克风只允许在 http://localhost 或 https 下使用，所以不能双击 index.html。"""
import functools, http.server, os, sys, webbrowser

PORT = int(sys.argv[1]) if len(sys.argv) > 1 and sys.argv[1].isdigit() else 8080
ROOT = os.path.dirname(os.path.abspath(__file__))


class H(http.server.SimpleHTTPRequestHandler):
    # 部分 Windows 注册表会把 .js 认成 text/plain，模块就加载不了，这里写死
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm',
                      '.css': 'text/css', '.html': 'text/html', '.woff2': 'font/woff2', '.task': 'application/octet-stream'}

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

    def log_message(self, *a):
        pass


if __name__ == '__main__':
    url = f'http://localhost:{PORT}/'
    with http.server.ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(H, directory=ROOT)) as s:
        print(f'器语无声 已启动：{url}（Ctrl+C 停止）')
        if '--no-open' not in sys.argv:
            webbrowser.open(url)
        try:
            s.serve_forever()
        except KeyboardInterrupt:
            pass
