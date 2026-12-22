import { WebSocketServer } from 'ws';
import { pool } from '../db/index.js';

// Map<matchId, Set<ClientState>>
// ClientState: { ws, ready: boolean, buffer: Array<object>, lastSentSeq: number }
const rooms = new Map();

function getRoom(matchId) {
  if (!rooms.has(matchId)) rooms.set(matchId, new Set());
  return rooms.get(matchId);
}

function safeSend(ws, payload) {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function attachWebSocketServer(httpServer) {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', async (ws, req) => {
    const url = new URL(req.url || '/ws', `http://${req.headers.host || 'localhost'}`);
    const matchId = url.searchParams.get('matchId') || 'demo';
    const sinceParam = url.searchParams.get('since');
    const since = sinceParam !== null ? Number.parseInt(sinceParam, 10) || 0 : 0;

    const client = { ws, ready: false, buffer: [], lastSentSeq: since };
    const room = getRoom(matchId);
    room.add(client);

    ws.on('close', () => {
      room.delete(client);
      if (room.size === 0) rooms.delete(matchId);
    });

    ws.on('error', () => {
      room.delete(client);
    });

    try {
      // 1. Replay missed balls from PostgreSQL in ascending seq order
      const { rows } = await pool.query(
        `SELECT seq, match_id, innings, over_num, ball_in_over, is_legal,
                runs_bat, extras_type, extras_runs, is_wicket, wicket_kind,
                batter, bowler, commentary, created_at
         FROM balls
         WHERE match_id = $1 AND seq > $2
         ORDER BY seq ASC`,
        [matchId, since]
      );

      for (const row of rows) {
        safeSend(ws, { type: 'ball', ...row, replayed: true });
        if (row.seq > client.lastSentSeq) client.lastSentSeq = row.seq;
      }

      // 2. Flush any live balls buffered while DB replay was running (deduplicated)
      for (const msg of client.buffer) {
        if (msg.type === 'ball') {
          if (msg.seq > client.lastSentSeq) {
            safeSend(ws, msg);
            client.lastSentSeq = msg.seq;
          }
        } else {
          safeSend(ws, msg);
        }
      }
      client.buffer = [];
      client.ready = true;
    } catch (err) {
      safeSend(ws, { type: 'error', message: 'Failed to replay missed balls' });
      client.ready = true;
    }
  });

  return wss;
}

export function broadcastToMatch(matchId, message) {
  const room = rooms.get(matchId);
  if (!room) return;

  for (const client of room) {
    if (!client.ready) {
      client.buffer.push(message);
    } else if (message.type === 'ball') {
      if (message.seq > client.lastSentSeq) {
        safeSend(client.ws, message);
        client.lastSentSeq = message.seq;
      }
    } else {
      safeSend(client.ws, message);
    }
  }
}
