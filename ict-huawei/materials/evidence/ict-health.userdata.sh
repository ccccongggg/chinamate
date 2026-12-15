#!/bin/bash
# ============================================================================
# ict-huawei 线 · ECS 云初始化（user_data）
# 用途：在最小规格 ECS 上拉起 8788(API) / 3000(Web) 两个最小健康检查端点。
# 说明：真实业务应用（apps/api、apps/web）由代码联调线并行部署；
#       本脚本仅保证公网入口可访问 /health 并如实标注 db/redis 未连。
# 非密钥文件，可随证据留存；不含任何 AK/SK、API Key、密码。
# ============================================================================
set -e

mkdir -p /opt/ict-health

cat > /opt/ict-health/health.py <<'PYEOF'
import http.server, socketserver, json, threading

def make(port, svc):
    class Handler(http.server.BaseHTTPRequestHandler):
        def _send(self, code, obj):
            body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        def do_GET(self):
            if self.path in ("/", "/health"):
                self._send(200, {
                    "status": "ok",
                    "service": svc,
                    "region": "cn-north-4",
                    "db": "not-connected",
                    "redis": "not-connected",
                    "note": "ict-huawei minimal health endpoint; real app deployed by code line",
                })
            else:
                self._send(404, {"error": "not found"})
        def log_message(self, *args):
            pass
    return socketserver.TCPServer(("0.0.0.0", port), Handler)

api = make(8788, "api")
web = make(3000, "web")
threading.Thread(target=api.serve_forever, daemon=True).start()
threading.Thread(target=web.serve_forever, daemon=True).start()
threading.Event().wait()
PYEOF

cat > /etc/systemd/system/ict-health.service <<'UNITEOF'
[Unit]
Description=ict-huawei minimal health endpoints
After=network.target
[Service]
ExecStart=/usr/bin/python3 /opt/ict-health/health.py
Restart=always
User=root
[Install]
WantedBy=multi-user.target
UNITEOF

systemctl daemon-reload
systemctl enable ict-health.service
systemctl restart ict-health.service
