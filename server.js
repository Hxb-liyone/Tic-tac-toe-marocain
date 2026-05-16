const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 3000;

const { WebSocketServer } = require('ws');

// HTTP server - serve static files
const server = http.createServer((req, res) => {
  let filePath = req.url === '/' ? '/index.html' : req.url;
  filePath = path.join(__dirname, filePath);

  const ext = path.extname(filePath);
  const mime = {
    '.html': 'text/html',
    '.js': 'application/javascript',
    '.css': 'text/css',
    '.mp3': 'audio/mpeg',
    '.mpeg': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.json': 'application/json',
  };

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found: ' + filePath);
      return;
    }
    res.writeHead(200, { 'Content-Type': mime[ext] || 'application/octet-stream' });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server });
wss.on('connection', handleConnection);

server.listen(PORT, () => {
  console.log(`QRINA server running at http://localhost:${PORT}`);
});

// WebSocket rooms
const rooms = {};

function handleConnection(ws) {
  ws.roomCode = null;
  ws.playerIndex = null;

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      switch (msg.type) {
        case 'create':
          let code;
          do {
            code = '';
            const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
            for (let i = 0; i < 6; i++) code += chars[Math.random() * chars.length | 0];
          } while (rooms[code]);

          rooms[code] = [ws];
          ws.roomCode = code;
          ws.playerIndex = 0;
          ws.send(JSON.stringify({ type: 'created', code }));
          break;

        case 'join':
          const joinCode = msg.code;
          if (rooms[joinCode] && rooms[joinCode].length === 1) {
            rooms[joinCode].push(ws);
            ws.roomCode = joinCode;
            ws.playerIndex = 1;
            ws.send(JSON.stringify({ type: 'joined', code: joinCode }));
            rooms[joinCode][0].send(JSON.stringify({ type: 'opponent_joined' }));
          } else {
            ws.send(JSON.stringify({ type: 'error', message: 'Code invalid or room full' }));
          }
          break;

        case 'move':
        case 'chat':
        case 'rematch':
          forwardToOpponent(ws, msg);
          break;

        case 'cancel':
          cleanupRoom(ws);
          break;

        default:
          break;
      }
    } catch (e) {
      // ignore malformed
    }
  });

  ws.on('close', () => {
    if (ws.roomCode && rooms[ws.roomCode]) {
      const opponents = rooms[ws.roomCode].filter(c => c !== ws);
      opponents.forEach(c => {
        try { c.send(JSON.stringify({ type: 'opponent_disconnected' })); } catch (e) {}
      });
      delete rooms[ws.roomCode];
    }
  });

  ws.on('error', () => {});
}

function forwardToOpponent(sender, msg) {
  if (!sender.roomCode || !rooms[sender.roomCode]) return;
  rooms[sender.roomCode].forEach(c => {
    if (c !== sender) {
      try { c.send(JSON.stringify(msg)); } catch (e) {}
    }
  });
}

function cleanupRoom(ws) {
  if (ws.roomCode && rooms[ws.roomCode]) {
    delete rooms[ws.roomCode];
  }
}
