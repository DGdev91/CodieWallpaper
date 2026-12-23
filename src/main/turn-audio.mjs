// Réception de la voix d'un tour de conversation sur le PC
// (protocole chat-turn-audio-v1, WebSocket /v1/ws/chat/turns/{turn_id}/audio).
//
// Le serveur envoie : ready, puis pour chaque segment (≈ une phrase)
// audio.start {segment, sequence, audio:{format, container, sample_rate, channels}},
// des trames binaires (uint32 big-endian = numéro de séquence, puis l'audio),
// audio.segment.end, et à la fin audio.end {sequence} puis turn.end.
// Le client doit acquitter la dernière séquence (audio.ack) pour que le tour
// se termine. Il faut se connecter dans les 15 s qui suivent la création du tour.
import WebSocket from 'ws';

// input : le tour reçoit aussi le micro du PC (PCM 16 bits, 16 kHz, mono) :
// push(pcm) envoie des trames numérotées à partir de 1 (3200 octets au plus),
// complete() signale la fin de l'entrée. Avant « ready », l'audio est gardé.
export function openTurnAudio(device, turnId, { onSegment, onEnd, onError, onReady, input = false, log = () => {} }) {
  const path = `/v1/ws/chat/turns/${encodeURIComponent(turnId)}/audio`;
  const url = `ws://${device.host}:${device.port}${path}?${device.signedWsQuery(path)}`;
  const ws = new WebSocket(url, { handshakeTimeout: 10000 });
  let current = null;      // { segment, audio, chunks: [] }
  let lastSeq = 0;
  let closed = false;
  let ready = false, inSeq = 0, completed = false;
  const pending = [];
  const sendFrames = pcm => {
    for (let o = 0; o < pcm.length; o += 3200) {
      const part = pcm.subarray(o, Math.min(pcm.length, o + 3200));
      if (part.length < 2) continue;
      const frame = Buffer.alloc(4 + part.length);
      frame.writeUInt32BE(++inSeq, 0);
      part.copy(frame, 4);
      ws.send(frame);
    }
  };

  const ack = sequence => {
    if (process.env.CODIE_WP_DEBUG_AUDIO) log(`ws → audio.ack ${sequence}`);
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'audio.ack', sequence }));
  };
  const flush = () => {
    if (!current) return;
    const buf = Buffer.concat(current.chunks);
    if (buf.length) onSegment({ segment: current.segment, audio: current.audio, data: buf });
    current = null;
  };

  ws.on('message', (data, isBinary) => {
    if (isBinary) {
      const b = Buffer.isBuffer(data) ? data : Buffer.from(data);
      if (b.length < 4) return;
      lastSeq = b.readUInt32BE(0);
      current?.chunks.push(b.subarray(4));
      return;
    }
    let m;
    try { m = JSON.parse(data.toString()); } catch { return; }
    if (process.env.CODIE_WP_DEBUG_AUDIO) log(`ws ← ${data.toString().slice(0, 300)}`);
    switch (m.type) {
      case 'ready':
        log(`audio prêt (${turnId})`);
        ready = true;
        for (const p of pending.splice(0)) sendFrames(p);
        if (completed) ws.send(JSON.stringify({ type: 'input.complete' }));
        onReady?.();
        break;
      case 'audio.start':
        flush();
        current = { segment: m.segment, audio: m.audio, chunks: [] };
        break;
      case 'audio.segment.end':
        // Pas d'acquittement ici : le Pod n'accepte que celui qui suit audio.end.
        flush();
        break;
      case 'audio.end':
        flush();
        ack(m.sequence ?? lastSeq);
        break;
      case 'turn.end':
        closed = true;
        onEnd?.(m.turn);
        ws.close();
        break;
      default: break;
    }
  });
  ws.on('error', e => { if (!closed) onError?.(e); });
  ws.on('close', (code, reason) => {
    if (process.env.CODIE_WP_DEBUG_AUDIO) log(`ws fermé ${code} ${reason}`); flush(); if (!closed) { closed = true; onEnd?.(null); } });

  return {
    push(pcm) {
      if (!input || completed || closed) return;
      const b = Buffer.isBuffer(pcm) ? pcm : Buffer.from(pcm);
      if (ready && ws.readyState === WebSocket.OPEN) sendFrames(b); else pending.push(b);
    },
    complete() {
      if (!input || completed) return;
      completed = true;
      if (ready && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'input.complete' }));
    },
    cancel() { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'turn.cancel' })); },
    close() { closed = true; try { ws.close(); } catch { /* déjà fermé */ } },
  };
}
