// Watches a WebSocket connection: after the PC has slept, Windows may believe it is
// open although the Pod has forgotten it. Without an answer to our pings, it is cut,
// which triggers "close" and therefore the usual reconnection.
export function keepAlive(ws, { every = 20000 } = {}) {
  let heard = true;
  const alive = () => { heard = true; };
  for (const ev of ['message', 'ping', 'pong', 'open']) ws.on(ev, alive);
  const timer = setInterval(() => {
    if (!heard) { ws.terminate(); return; }
    heard = false;
    if (ws.readyState === ws.OPEN) ws.ping();
  }, every);
  timer.unref?.();
  ws.on('close', () => clearInterval(timer));
}
