/**
 * Standalone local server & mobile Crossfader remote controller.
 * Run with: node crossfader.js
 *
 * - Laptop DJ interface : http://localhost:8000/display.html
 * - Phone Crossfader UI : http://<YOUR-LAPTOP-IP>:8000/crossfader
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = Number(process.env.PORT) || 8000;
const ROOT = __dirname;

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.json': 'application/json; charset=utf-8'
};

let xfaderValue = 0.5;
const clients = new Set();

function broadcast(value, senderId = '') {
    const payload = `data: ${JSON.stringify({ value, clientId: senderId })}\n\n`;
    for (const res of clients) {
        try {
            res.write(payload);
        } catch {
            clients.delete(res);
        }
    }
}

function getLanIPs() {
    const ips = [];
    const nets = os.networkInterfaces();
    for (const list of Object.values(nets)) {
        for (const info of list || []) {
            if (info.family === 'IPv4' && !info.internal) ips.push(info.address);
        }
    }
    const rank = ip => ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : 2;
    return ips.sort((a, b) => rank(a) - rank(b));
}

const MOBILE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<title>DJ Crossfader Remote</title>
<style>
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body {
    margin: 0; height: 100%; background: #0d0f14; color: #e8eaf0;
    font-family: system-ui, sans-serif; overscroll-behavior: none; user-select: none;
  }
  .wrap {
    min-height: 100%; max-width: 560px; margin: auto; padding: 18px 16px;
    display: flex; flex-direction: column; justify-content: space-between; gap: 16px;
  }
  .top { text-align: center; }
  h1 { margin: 0; font-size: 18px; letter-spacing: 5px; }
  .status { margin-top: 6px; font-size: 12px; color: #9aa1b2; }
  .status.ok { color: #4ade80; }
  .status.err { color: #f87171; }
  .panel {
    background: #171a22; border: 1px solid #272c38; border-radius: 16px;
    padding: 20px 16px; display: flex; flex-direction: column; gap: 18px;
  }
  .meters { display: flex; justify-content: space-between; align-items: baseline; font-family: monospace; }
  .deckA { color: #e04f4f; font-weight: 700; font-size: 16px; }
  .deckB { color: #9a5cff; font-weight: 700; font-size: 16px; }
  .val { color: #fbbf24; font-size: 13px; }
  .track {
    position: relative; height: 92px; background: #0a0c10; border: 2px solid #2c3342;
    border-radius: 14px; touch-action: none; cursor: pointer; overflow: hidden;
  }
  .track::before {
    content: ""; position: absolute; left: 50%; top: 10px; bottom: 10px;
    width: 2px; background: #353c4d; transform: translateX(-50%);
  }
  .fillA {
    position: absolute; left: 0; top: 0; bottom: 0; background: rgba(148, 0, 0, 0.28); pointer-events: none;
  }
  .fillB {
    position: absolute; right: 0; top: 0; bottom: 0; background: rgba(102, 0, 255, 0.28); pointer-events: none;
  }
  .thumb {
    position: absolute; top: 8px; bottom: 8px; width: 46px; border-radius: 10px;
    background: linear-gradient(180deg, #e8eaf0, #9aa1b2); border: 2px solid #fff;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.6); transform: translateX(-50%); pointer-events: none;
  }
  .thumb::after {
    content: ""; position: absolute; left: 50%; top: 14px; bottom: 14px;
    width: 3px; background: #0d0f14; border-radius: 2px; transform: translateX(-50%);
  }
  .presets { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
  button {
    background: #222733; color: #fff; border: 1px solid #353c4d; border-radius: 10px;
    padding: 16px 10px; font: 700 14px system-ui; cursor: pointer; touch-action: manipulation;
  }
  button:active { transform: scale(0.97); }
  button.a { border-color: #940000; }
  button.b { border-color: #6600ff; }
  .hint { text-align: center; font-size: 12px; color: #9aa1b2; line-height: 1.5; }
</style>
</head>
<body>
  <div class="wrap">
    <div class="top">
      <h1>CROSSFADER</h1>
      <div class="status" id="status">Connecting...</div>
    </div>

    <div class="panel">
      <div class="meters">
        <span class="deckA" id="pctA">A 71%</span>
        <span class="val" id="rawVal">0.50</span>
        <span class="deckB" id="pctB">B 71%</span>
      </div>

      <div class="track" id="track" role="slider" aria-label="Crossfader" aria-valuemin="0" aria-valuemax="1" aria-valuenow="0.5">
        <div class="fillA" id="fillA"></div>
        <div class="fillB" id="fillB"></div>
        <div class="thumb" id="thumb"></div>
      </div>

      <div class="presets">
        <button class="a" type="button" data-v="0">DECK A</button>
        <button type="button" data-v="0.5">CENTER</button>
        <button class="b" type="button" data-v="1">DECK B</button>
      </div>
    </div>

    <div class="hint">Drag the slider left or right to mix between Deck A and Deck B on your laptop.</div>
  </div>

<script>
  const clientId = Math.random().toString(36).slice(2);
  const track = document.getElementById('track');
  const thumb = document.getElementById('thumb');
  const fillA = document.getElementById('fillA');
  const fillB = document.getElementById('fillB');
  const pctA = document.getElementById('pctA');
  const pctB = document.getElementById('pctB');
  const rawVal = document.getElementById('rawVal');
  const statusEl = document.getElementById('status');

  let value = 0.5;
  let dragging = false;
  let lastSent = 0;
  let pendingTimer = null;

  function render(v) {
    value = Math.max(0, Math.min(1, Number(v) || 0));
    const pad = 23;
    const w = track.clientWidth;
    const usable = Math.max(1, w - pad * 2);
    thumb.style.left = (pad + value * usable) + 'px';
    fillA.style.width = ((1 - value) * 50) + '%';
    fillB.style.width = (value * 50) + '%';
    const a = Math.round(Math.cos(value * Math.PI / 2) * 100);
    const b = Math.round(Math.sin(value * Math.PI / 2) * 100);
    pctA.textContent = 'A ' + a + '%';
    pctB.textContent = 'B ' + b + '%';
    rawVal.textContent = value.toFixed(2);
    track.setAttribute('aria-valuenow', value.toFixed(2));
  }

  function postValue(v) {
    fetch('/xfader', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: v, clientId })
    }).catch(() => {});
  }

  function send(v, force = false) {
    render(v);
    const now = performance.now();
    if (force || now - lastSent >= 25) {
      lastSent = now;
      clearTimeout(pendingTimer);
      pendingTimer = null;
      postValue(value);
    } else if (!pendingTimer) {
      pendingTimer = setTimeout(() => {
        lastSent = performance.now();
        pendingTimer = null;
        postValue(value);
      }, 25);
    }
  }

  function valueFromEvent(e) {
    const r = track.getBoundingClientRect();
    const pad = 23;
    const usable = Math.max(1, r.width - pad * 2);
    return Math.max(0, Math.min(1, (e.clientX - r.left - pad) / usable));
  }

  track.onpointerdown = e => {
    dragging = true;
    track.setPointerCapture(e.pointerId);
    send(valueFromEvent(e), true);
  };
  track.onpointermove = e => {
    if (!dragging) return;
    send(valueFromEvent(e), false);
  };
  track.onpointerup = track.onpointercancel = () => {
    if (!dragging) return;
    dragging = false;
    send(value, true);
  };

  document.querySelectorAll('[data-v]').forEach(btn => {
    btn.onclick = () => send(+btn.dataset.v, true);
  });

  addEventListener('resize', () => render(value));
  render(value);

  const es = new EventSource('/xfader/events');
  es.onopen = () => {
    statusEl.textContent = 'Connected to laptop';
    statusEl.className = 'status ok';
  };
  es.onmessage = e => {
    try {
      const msg = JSON.parse(e.data);
      if (msg.clientId === clientId || dragging) return;
      render(msg.value);
    } catch {}
  };
  es.onerror = () => {
    statusEl.textContent = 'Reconnecting...';
    statusEl.className = 'status err';
  };
</script>
</body>
</html>`;

function createServer(getActivePort) {
    return http.createServer((req, res) => {
        const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);

        if (req.method === 'GET' && (urlPath === '/crossfader' || urlPath === '/crossfader.html')) {
            res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store' });
            res.end(MOBILE_HTML);
            return;
        }

        if (req.method === 'GET' && urlPath === '/xfader/events') {
            const p = getActivePort();
            const urls = getLanIPs().map(ip => `http://${ip}:${p}/crossfader`);
            res.writeHead(200, {
                'Content-Type': 'text/event-stream',
                'Cache-Control': 'no-cache, no-transform',
                'Connection': 'keep-alive'
            });
            res.write(`data: ${JSON.stringify({ value: xfaderValue, clientId: '', urls })}\n\n`);
            clients.add(res);
            req.on('close', () => clients.delete(res));
            return;
        }

        if (req.method === 'GET' && urlPath === '/xfader') {
            const p = getActivePort();
            const urls = getLanIPs().map(ip => `http://${ip}:${p}/crossfader`);
            res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
            res.end(JSON.stringify({ value: xfaderValue, urls }));
            return;
        }

        if (req.method === 'POST' && urlPath === '/xfader') {
            let body = '';
            req.on('data', chunk => {
                body += chunk;
                if (body.length > 4096) req.destroy();
            });
            req.on('end', () => {
                try {
                    const data = JSON.parse(body || '{}');
                    const v = Number(data.value);
                    if (!Number.isFinite(v)) {
                        res.writeHead(400, { 'Content-Type': MIME['.json'] });
                        res.end(JSON.stringify({ error: 'Invalid value' }));
                        return;
                    }
                    xfaderValue = Math.max(0, Math.min(1, v));
                    broadcast(xfaderValue, String(data.clientId || ''));
                    res.writeHead(200, { 'Content-Type': MIME['.json'] });
                    res.end(JSON.stringify({ value: xfaderValue }));
                } catch {
                    res.writeHead(400, { 'Content-Type': MIME['.json'] });
                    res.end(JSON.stringify({ error: 'Invalid JSON' }));
                }
            });
            return;
        }

        if (req.method === 'GET') {
            const rel = urlPath === '/' ? 'display.html' : urlPath.replace(/^\/+/, '');
            const target = path.resolve(ROOT, rel);
            if (!target.startsWith(ROOT + path.sep) && target !== ROOT) {
                res.writeHead(403);
                res.end('Forbidden');
                return;
            }
            fs.readFile(target, (err, content) => {
                if (err) {
                    res.writeHead(404);
                    res.end('Not Found');
                    return;
                }
                const ext = path.extname(target).toLowerCase();
                res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
                res.end(content);
            });
            return;
        }

        res.writeHead(405);
        res.end('Method Not Allowed');
    });
}

function startServer(preferredPort = PORT) {
    return new Promise((resolve, reject) => {
        let activePort = preferredPort;
        const server = createServer(() => activePort);
        const pingTimer = setInterval(() => {
            for (const res of clients) {
                try {
                    res.write(': ping\n\n');
                } catch {
                    clients.delete(res);
                }
            }
        }, 15000);
        if (pingTimer.unref) pingTimer.unref();

        const listenOn = port => {
            server.once('error', err => {
                if (err.code === 'EADDRINUSE' && port !== 0) {
                    listenOn(0);
                    return;
                }
                clearInterval(pingTimer);
                reject(err);
            });
            server.listen(port, '0.0.0.0', () => {
                activePort = server.address().port;
                const localUrl = `http://localhost:${activePort}/display.html`;
                const lanUrls = getLanIPs().map(ip => `http://${ip}:${activePort}/crossfader`);
                resolve({
                    server,
                    port: activePort,
                    localUrl,
                    lanUrls,
                    close: () => {
                        clearInterval(pingTimer);
                        for (const res of clients) {
                            try { res.end(); } catch {}
                        }
                        clients.clear();
                        return new Promise(r => server.close(() => r()));
                    }
                });
            });
        };

        listenOn(preferredPort);
    });
}

if (require.main === module) {
    startServer(PORT).then(({ port, localUrl, lanUrls }) => {
        console.log('DJ Set & Remote Crossfader Server running:');
        console.log(`  Laptop DJ Set       : ${localUrl}`);
        if (lanUrls.length) {
            lanUrls.forEach(u => console.log(`  Phone Crossfader    : ${u}`));
        } else {
            console.log(`  Phone Crossfader    : http://<YOUR-LAPTOP-IP>:${port}/crossfader`);
        }
    }).catch(err => {
        console.error('Failed to start server:', err);
        process.exit(1);
    });
}

module.exports = { startServer, getLanIPs };
