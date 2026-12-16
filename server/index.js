import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, '..', 'dist');

// Load local .env if present (never committed to Git)
const ENV_PATH = path.resolve(__dirname, '..', '.env');
if (fs.existsSync(ENV_PATH)) {
  const lines = fs.readFileSync(ENV_PATH, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) {
      const k = trimmed.slice(0, eq).trim();
      const v = trimmed.slice(eq + 1).trim();
      if (!process.env[k]) process.env[k] = v;
    }
  }
}

const PORT = Number(process.env.PORT || 8080);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

const server = http.createServer(async (req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  // CORS preflight for local dev (Vite 5173 -> server 8080)
  if (req.url === '/api/sketch/guess' && req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end();
    return;
  }

  if (req.url === '/api/sketch/guess' && req.method === 'POST') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.writeHead(500);
      res.end(JSON.stringify({ error: '서버에 GEMINI_API_KEY 환경변수가 설정되지 않았습니다.' }));
      return;
    }

    try {
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 2_000_000) break;
      }
      const { imageBase64, candidates = [], targetWord = '' } = JSON.parse(body || '{}');
      if (!imageBase64 || !Array.isArray(candidates) || candidates.length === 0) {
        res.writeHead(400);
        res.end(JSON.stringify({ error: '이미지 또는 후보 단어가 누락되었습니다.' }));
        return;
      }

      const cleanBase64 = String(imageBase64).replace(/^data:image\/\w+;base64,/, '');
      const prompt = `당신은 '스피드 스케치' 그림 맞히기 AI입니다. 사용자가 방금 그린 스케치 이미지를 보고, 아래 후보 단어 목록 중 가장 일치하는 단어 최대 3개를 확률(0~1)과 함께 JSON으로만 답하세요.
중요: 캔버스가 거의 비어 있거나 점·짧은 선 몇 개뿐이라 형태를 알아볼 수 없다면 절대 억지로 추측하지 말고 {"guesses":[]}를 반환하세요.
후보 목록: ${candidates.join(', ')}
반드시 다음 JSON 형식으로만 응답하세요:
{"guesses":[{"word":"후보단어1","confidence":0.85},{"word":"후보단어2","confidence":0.1},{"word":"후보단어3","confidence":0.05}]}`;

      const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
      const upstream = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inlineData: { mimeType: 'image/png', data: cleanBase64 } },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
          },
        }),
      });

      if (!upstream.ok) {
        const errText = await upstream.text();
        res.writeHead(upstream.status);
        res.end(JSON.stringify({ error: `Gemini API 오류 (${upstream.status})`, detail: errText.slice(0, 200) }));
        return;
      }

      const data = await upstream.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
      let parsed = { guesses: [] };
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = { guesses: [] };
      }

      const guesses = Array.isArray(parsed.guesses)
        ? parsed.guesses
            .filter((g) => g && typeof g.word === 'string')
            .slice(0, 3)
            .map((g) => ({
              word: g.word.trim(),
              confidence: Math.max(0, Math.min(1, Number(g.confidence) || 0)),
            }))
        : [];

      const normalizeWord = (s) =>
        String(s || '')
          .split('(')[0]
          .trim()
          .toLowerCase();

      const top = guesses[0];
      const normTarget = normalizeWord(targetWord);
      const normTop = normalizeWord(top?.word);
      const matched = Boolean(
        normTarget &&
          top &&
          (top.word === targetWord || normTop === normTarget) &&
          top.confidence >= 0.45
      );

      res.writeHead(200);
      res.end(JSON.stringify({ guesses, matched }));
    } catch (err) {
      res.writeHead(500);
      res.end(JSON.stringify({ error: '추론 처리 중 오류가 발생했습니다.' }));
    }
    return;
  }

  const reqPath = (req.url || '/').split('?')[0];
  let filePath = path.join(DIST_DIR, reqPath === '/' ? 'index.html' : reqPath);

  if (!filePath.startsWith(DIST_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }

  if (!fs.existsSync(filePath)) {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('7 Wonders Duel WebSocket Server is running. Run `npm run build` to serve the web app.');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

const wss = new WebSocketServer({ server });

/**
 * rooms: Map<roomCode, { players: (WebSocket | null)[], maxPlayers: number, state: any }>
 * partyRooms: Map<roomCode, {
 *   members: { id: string, name: string, ws: WebSocket | null, isHost: boolean }[],
 *   activeGame: 'hub' | 'seven' | 'wallgo' | 'hitstay',
 *   participants: string[],
 *   gameState: any,
 *   cleanupTimer: any
 * }>
 */
const rooms = new Map();
const partyRooms = new Map();

function makeRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) || partyRooms.has(code) ? makeRoomCode() : code;
}

function broadcastParty(room, code) {
  const payload = {
    type: 'party_update',
    code,
    activeGame: room.activeGame,
    participants: room.participants,
    gameState: room.gameState,
    members: room.members.map((m) => ({
      id: m.id,
      name: m.name,
      isHost: m.isHost,
      online: Boolean(m.ws && m.ws.readyState === WebSocket.OPEN),
    })),
  };
  for (const m of room.members) {
    send(m.ws, payload);
  }
}

function send(ws, msg) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

wss.on('connection', (ws) => {
  let currentRoom = null;
  let playerIndex = -1;
  let currentPartyCode = null;
  let partyMemberId = null;

  ws.on('message', (raw) => {
    let data;
    try {
      data = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (data.type === 'create_room') {
      const code = makeRoomCode();
      const rawMax = Number(data.maxPlayers) || 2;
      const maxPlayers = Math.min(4, Math.max(2, rawMax));
      const players = Array(maxPlayers).fill(null);
      const playerNames = Array(maxPlayers).fill(null);
      players[0] = ws;
      playerNames[0] = data.state?.players?.[0]?.name || '호스트';
      rooms.set(code, {
        players,
        playerNames,
        maxPlayers,
        state: data.state ?? null,
        cleanupTimer: null,
      });
      currentRoom = code;
      playerIndex = 0;
      send(ws, { type: 'room_created', code, playerIndex: 0, maxPlayers });
    } else if (data.type === 'join_room') {
      const code = String(data.code || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        send(ws, { type: 'error', message: '방을 찾을 수 없습니다.' });
        return;
      }
      if (room.cleanupTimer) {
        clearTimeout(room.cleanupTimer);
        room.cleanupTimer = null;
      }

      const incomingName = (data.playerName || '').trim();
      // Prefer reconnecting into the exact seat matching playerName if disconnected
      let targetIdx = room.players.findIndex(
        (p, idx) => p === null && incomingName && room.playerNames[idx] === incomingName
      );
      if (targetIdx === -1) {
        targetIdx = room.players.findIndex((p) => p === null);
      }
      if (targetIdx === -1) {
        send(ws, { type: 'error', message: '방이 이미 가득 찼습니다.' });
        return;
      }

      room.players[targetIdx] = ws;
      if (incomingName) {
        room.playerNames[targetIdx] = incomingName;
      }
      currentRoom = code;
      playerIndex = targetIdx;
      const joinedCount = room.players.filter(Boolean).length;
      send(ws, {
        type: 'room_joined',
        code,
        playerIndex: targetIdx,
        maxPlayers: room.maxPlayers,
        joinedCount,
        state: room.state,
      });
      room.players.forEach((p, idx) => {
        if (p && idx !== targetIdx) {
          send(p, {
            type: 'opponent_joined',
            playerIndex: targetIdx,
            playerName: room.playerNames[targetIdx] || `플레이어 ${targetIdx + 1}`,
            joinedCount,
            maxPlayers: room.maxPlayers,
          });
        }
      });
    } else if (data.type === 'sync_state') {
      const room = currentRoom ? rooms.get(currentRoom) : null;
      if (!room) return;
      room.state = data.state;
      room.players.forEach((p, idx) => {
        if (p && idx !== playerIndex) {
          send(p, { type: 'state_update', state: data.state });
        }
      });
    } else if (data.type === 'party_create') {
      const code = makeRoomCode();
      const mid = `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const room = {
        members: [{ id: mid, name: (data.playerName || '방장').trim(), ws, isHost: true }],
        activeGame: 'hub',
        participants: [],
        gameState: null,
        cleanupTimer: null,
      };
      partyRooms.set(code, room);
      currentPartyCode = code;
      partyMemberId = mid;
      send(ws, { type: 'party_joined', code, memberId: mid });
      broadcastParty(room, code);
    } else if (data.type === 'party_join') {
      const code = String(data.code || '').trim().toUpperCase();
      const room = partyRooms.get(code);
      if (!room) {
        send(ws, { type: 'error', message: '파티 방을 찾을 수 없습니다.' });
        return;
      }
      if (room.cleanupTimer) {
        clearTimeout(room.cleanupTimer);
        room.cleanupTimer = null;
      }
      const incomingName = (data.playerName || '게스트').trim();
      // Reconnect if disconnected member with same name exists
      let member = room.members.find((m) => !m.ws && m.name === incomingName);
      if (member) {
        member.ws = ws;
      } else {
        if (room.members.length >= 6) {
          send(ws, { type: 'error', message: '파티 인원이 가득 찼습니다 (최대 6명).' });
          return;
        }
        member = {
          id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: incomingName,
          ws,
          isHost: false,
        };
        room.members.push(member);
      }
      currentPartyCode = code;
      partyMemberId = member.id;
      send(ws, { type: 'party_joined', code, memberId: member.id });
      broadcastParty(room, code);
    } else if (data.type === 'party_start_game') {
      const room = currentPartyCode ? partyRooms.get(currentPartyCode) : null;
      if (!room) return;
      room.activeGame = data.game;
      room.participants = data.participants || [];
      room.gameState = data.state;
      broadcastParty(room, currentPartyCode);
    } else if (data.type === 'party_sync_state') {
      const room = currentPartyCode ? partyRooms.get(currentPartyCode) : null;
      if (!room) return;
      room.gameState = data.state;
      for (const m of room.members) {
        if (m.ws && m.id !== partyMemberId) {
          send(m.ws, { type: 'party_state_update', state: data.state });
        }
      }
    } else if (data.type === 'party_return_hub') {
      const room = currentPartyCode ? partyRooms.get(currentPartyCode) : null;
      if (!room) return;
      room.activeGame = 'hub';
      room.gameState = null;
      broadcastParty(room, currentPartyCode);
    }
  });

  ws.on('close', () => {
    if (currentPartyCode) {
      const proom = partyRooms.get(currentPartyCode);
      if (proom) {
        const mem = proom.members.find((m) => m.id === partyMemberId);
        if (mem && mem.ws === ws) mem.ws = null;
        broadcastParty(proom, currentPartyCode);
        if (proom.members.every((m) => !m.ws)) {
          const delCode = currentPartyCode;
          proom.cleanupTimer = setTimeout(() => {
            const latest = partyRooms.get(delCode);
            if (latest && latest.members.every((m) => !m.ws)) {
              partyRooms.delete(delCode);
            }
          }, 5 * 60 * 1000);
        }
      }
    }
    if (!currentRoom) return;
    const room = rooms.get(currentRoom);
    if (!room) return;
    if (playerIndex >= 0 && room.players[playerIndex] === ws) {
      room.players[playerIndex] = null;
    }
    room.players.forEach((p, idx) => {
      if (p && idx !== playerIndex) {
        send(p, { type: 'opponent_left', playerIndex });
      }
    });
    // Keep room alive for 5 minutes if everyone disconnects so players can rejoin with the same code
    if (room.players.every((p) => p === null)) {
      const codeToDelete = currentRoom;
      room.cleanupTimer = setTimeout(() => {
        const latest = rooms.get(codeToDelete);
        if (latest && latest.players.every((p) => p === null)) {
          rooms.delete(codeToDelete);
        }
      }, 5 * 60 * 1000);
    }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`7 Wonders Duel server listening on http://0.0.0.0:${PORT}`);
});
