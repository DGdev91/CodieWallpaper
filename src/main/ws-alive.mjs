// Surveille une liaison WebSocket : après une mise en veille du PC, Windows peut la
// croire ouverte alors que le Pod l'a oubliée. Sans réponse à nos pings, on la coupe,
// ce qui déclenche « close » et donc la reconnexion habituelle.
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
