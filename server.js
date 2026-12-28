const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

/* Settings (environment variables)
   PORT             port to listen on (default 3000)
   ALLOWED_ORIGINS  websites allowed to connect, comma-separated, e.g. https://chat.example.com
                    Without it every website can connect, so set it on the live server. */
const PORT = Number(process.env.PORT) || 3000;
const origins = (process.env.ALLOWED_ORIGINS || '').split(',').map((o) => o.trim()).filter(Boolean);
if (!origins.length) console.warn('ALLOWED_ORIGINS is not set: any website can use this server.');

const MAX_MESSAGE_BYTES = 100 * 1024; // call setup messages are a few KB
const MAX_SIGNALS = 200; // per connection…
const WINDOW_MS = 10 * 1000; // …in this time

const app = express();
app.disable('x-powered-by');
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: origins.length ? origins : '*' },
  maxHttpBufferSize: MAX_MESSAGE_BYTES,
  // CORS does not cover WebSocket connections, so the origin is checked here as well.
  allowRequest: (req, done) => done(null, !origins.length || origins.includes(req.headers.origin)),
});

let waiting = null;

io.on('connection', (socket) => {
  if (waiting && waiting.connected) {
    socket.partner = waiting;
    waiting.partner = socket;
    waiting = null;
    socket.emit('joined');
    socket.partner.emit('joined');
  } else {
    waiting = socket;
  }

  let windowStart = Date.now();
  let signals = 0;
  socket.on('signal', (data) => {
    if (Date.now() - windowStart > WINDOW_MS) {
      windowStart = Date.now();
      signals = 0;
    }
    if (++signals > MAX_SIGNALS) return socket.disconnect(true);
    if (socket.partner) socket.partner.emit('signal', data);
  });

  socket.on('disconnect', () => {
    if (socket.partner) {
      socket.partner.emit('leave');
      socket.partner.partner = null;
    }
    if (waiting === socket) waiting = null;
  });
});

server.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
