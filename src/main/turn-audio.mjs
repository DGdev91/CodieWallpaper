// Receives the voice of a conversation turn on the PC (protocol
// chat-turn-audio-v1, WebSocket /v1/ws/chat/turns/{turn_id}/audio).
//
// The server sends: ready, then for each segment (≈ one sentence)
// audio.start {segment, sequence, audio:{format, container, sample_rate, channels}},
// binary frames (uint32 big-endian = sequence number, then the audio),
// audio.segment.end, and at the end audio.end {sequence} then turn.end.
// The client must acknowledge the last sequence (audio.ack) for the turn to finish.
// It must connect within 15 s of the turn creation.
import WebSocket from 'ws';

// input: the turn also receives the PC microphone (16-bit PCM, 16 kHz, mono):
// push(pcm) sends frames numbered from 1 (3200 bytes at most), complete() signals
// the end of the input. Before "ready", the audio is kept.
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
        // No acknowledgement here: the Pod only accepts the one following audio.end.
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
    close() { closed = true; try { ws.close(); } catch { /* already closed */ } },
  };
}
