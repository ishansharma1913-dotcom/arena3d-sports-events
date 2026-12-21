import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const DB_PATH = path.join(DATA_DIR, 'arena.db');
const PORT = Number(process.env.PORT || 3456);
const HOST = process.env.HOST || '127.0.0.1';

fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    sport TEXT NOT NULL,
    organizer TEXT NOT NULL,
    event_date TEXT NOT NULL,
    event_time TEXT NOT NULL,
    venue TEXT NOT NULL,
    city TEXT NOT NULL,
    max_players INTEGER NOT NULL DEFAULT 16,
    entry_fee TEXT NOT NULL DEFAULT 'Free',
    skill_level TEXT NOT NULL DEFAULT 'All Levels',
    description TEXT NOT NULL DEFAULT '',
    owner_token TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS rsvps (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id TEXT NOT NULL,
    participant_name TEXT NOT NULL,
    client_token TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(event_id, client_token),
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
  );
`);

const ALLOWED_SPORTS = new Set([
  'Football',
  'Cricket',
  'Basketball',
  'Tennis',
  'Badminton',
  'Volleyball',
  'Running',
  'Esports',
  'Other',
]);

const ALLOWED_LEVELS = new Set([
  'All Levels',
  'Beginner',
  'Intermediate',
  'Competitive',
]);

function addDaysISO(daysOffset) {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function seedIfEmpty() {
  const { count } = db.prepare('SELECT COUNT(*) AS count FROM events').get();
  if (count > 0) return;

  const insertEvent = db.prepare(`
    INSERT INTO events (
      id, title, sport, organizer, event_date, event_time, venue, city,
      max_players, entry_fee, skill_level, description, owner_token, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertRsvp = db.prepare(`
    INSERT INTO rsvps (event_id, participant_name, client_token, created_at)
    VALUES (?, ?, ?, ?)
  `);

  const now = new Date().toISOString();
  const seeds = [
    {
      id: 'evt_floodlight_5v5',
      title: 'Floodlight 5v5 Turf Showdown',
      sport: 'Football',
      organizer: 'Aarav Patel',
      event_date: addDaysISO(1),
      event_time: '19:30',
      venue: 'Metro Arena Turf Pitch 2',
      city: 'Mumbai',
      max_players: 14,
      entry_fee: 'Free',
      skill_level: 'Intermediate',
      description: 'Fast-paced evening 5-a-side football under the lights. Rotating teams, bibs and match ball provided. Arrive 15 minutes early for warm-up.',
      attendees: ['Aarav Patel', 'Rohan', 'Zaid', 'Kabir', 'Nikhil', 'Dev', 'Samir', 'Arjun'],
    },
    {
      id: 'evt_box_cricket_cup',
      title: 'Weekend Box Cricket Night Cup',
      sport: 'Cricket',
      organizer: 'Vikram Nair',
      event_date: addDaysISO(2),
      event_time: '18:00',
      venue: 'SkyDeck Sports Club',
      city: 'Bengaluru',
      max_players: 16,
      entry_fee: '₹200',
      skill_level: 'All Levels',
      description: 'Six-over knockout box cricket tournament with live scoring. Teams are balanced on site so solo players are completely welcome.',
      attendees: ['Vikram Nair', 'Karan', 'Meera', 'Siddharth', 'Ananya', 'Pranav', 'Rishi', 'Tanya', 'Harsh', 'Gaurav'],
    },
    {
      id: 'evt_halfcourt_3x3',
      title: 'Neon Court 3x3 Streetball Run',
      sport: 'Basketball',
      organizer: 'Maya Verma',
      event_date: addDaysISO(3),
      event_time: '17:45',
      venue: 'Central Park Outdoor Court',
      city: 'Delhi',
      max_players: 12,
      entry_fee: 'Free',
      skill_level: 'Competitive',
      description: 'High-energy 3x3 half-court pickup games. First to 15 wins, winners stay on. Bring light and dark tees if you can.',
      attendees: ['Maya Verma', 'Raghav', 'Ishita', 'Varun', 'Tanmay', 'Aditi', 'Kunal'],
    },
    {
      id: 'evt_sunrise_5k',
      title: 'Sunrise 5K Tempo & Coffee Run',
      sport: 'Running',
      organizer: 'Neha Kulkarni',
      event_date: addDaysISO(4),
      event_time: '06:15',
      venue: 'Lakeside Promenade Gate A',
      city: 'Pune',
      max_players: 30,
      entry_fee: 'Free',
      skill_level: 'All Levels',
      description: 'Scenic flat 5K loop around the lake with pacers at 5:00, 6:00, and 7:00 min/km. Cool-down stretch and coffee hang right after.',
      attendees: ['Neha Kulkarni', 'Aditya', 'Priya', 'Om', 'Sneha', 'Rohan K', 'Diya', 'Jay', 'Shruti', 'Manav', 'Pooja', 'Nitin'],
    },
    {
      id: 'evt_doubles_rally',
      title: 'Sunday Clay Court Doubles Social',
      sport: 'Tennis',
      organizer: 'Riya Mehta',
      event_date: addDaysISO(5),
      event_time: '07:30',
      venue: 'Greenfield Tennis Academy',
      city: 'Hyderabad',
      max_players: 8,
      entry_fee: '₹350',
      skill_level: 'Intermediate',
      description: 'Friendly timed doubles rotations across two clay courts. Fresh cans of balls included; spare racquets available on request.',
      attendees: ['Riya Mehta', 'Arnav', 'Sanya', 'Dhruv', 'Kavya'],
    },
    {
      id: 'evt_smash_arena',
      title: 'Midweek Feather Shuttle Smash',
      sport: 'Badminton',
      organizer: 'Keshav Rao',
      event_date: addDaysISO(2),
      event_time: '20:00',
      venue: 'Apex Indoor Courts (3 & 4)',
      city: 'Chennai',
      max_players: 12,
      entry_fee: '₹150',
      skill_level: 'Beginner',
      description: 'Two-hour indoor doubles session for newer and casual players. Non-marking shoes required; feather shuttles split evenly.',
      attendees: ['Keshav Rao', 'Shreya', 'Mohit', 'Nandini', 'Suresh', 'Lakshmi', 'Vivek', 'Asha', 'Tarun'],
    },
    {
      id: 'evt_beach_volley',
      title: 'Sunset 4v4 Sand Volleyball Jam',
      sport: 'Volleyball',
      organizer: 'Elena D’Souza',
      event_date: addDaysISO(6),
      event_time: '17:00',
      venue: 'Harbor Bay Sand Courts',
      city: 'Goa',
      max_players: 16,
      entry_fee: 'Free',
      skill_level: 'All Levels',
      description: 'Golden-hour sand volleyball with music and casual rotating squads. Hydration station provided beside court 1.',
      attendees: ['Elena D’Souza', 'Leo', 'Simran', 'Rhea', 'Arif', 'Sagar'],
    },
    {
      id: 'evt_valorant_lan',
      title: 'Community Esports LAN Scrimmage',
      sport: 'Esports',
      organizer: 'Devansh Joshi',
      event_date: addDaysISO(7),
      event_time: '16:00',
      venue: 'Respawn Cyber Arena',
      city: 'Bengaluru',
      max_players: 20,
      entry_fee: '₹250',
      skill_level: 'Competitive',
      description: 'Drafted 5v5 custom lobby bracket with shoutcasting on the main screen. Peripherals welcome; 240Hz rigs provided.',
      attendees: ['Devansh Joshi', 'Arya', 'Tejas', 'Krish', 'Zoya', 'Ved', 'Vihan', 'Rhea S', 'Omkar', 'Parth', 'Neev'],
    },
  ];

  for (const s of seeds) {
    insertEvent.run(
      s.id,
      s.title,
      s.sport,
      s.organizer,
      s.event_date,
      s.event_time,
      s.venue,
      s.city,
      s.max_players,
      s.entry_fee,
      s.skill_level,
      s.description,
      'seed_owner_' + s.id,
      now,
    );
    s.attendees.forEach((name, idx) => {
      insertRsvp.run(s.id, name, `seed_${s.id}_${idx}`, now);
    });
  }
}

seedIfEmpty();

// SSE client registry for real-time updates across tabs and users
const sseClients = new Set();

function broadcast(type, payload) {
  const frame = `event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(frame);
    } catch {
      sseClients.delete(res);
    }
  }
}

function hydrateEvent(row, clientToken = '') {
  const rsvps = db
    .prepare('SELECT participant_name, client_token, created_at FROM rsvps WHERE event_id = ? ORDER BY id ASC')
    .all(row.id);

  return {
    id: row.id,
    title: row.title,
    sport: row.sport,
    organizer: row.organizer,
    date: row.event_date,
    time: row.event_time,
    venue: row.venue,
    city: row.city,
    maxPlayers: row.max_players,
    entryFee: row.entry_fee,
    skillLevel: row.skill_level,
    description: row.description,
    createdAt: row.created_at,
    joinedCount: rsvps.length,
    attendees: rsvps.map((r) => r.participant_name),
    isJoined: Boolean(clientToken && rsvps.some((r) => r.client_token === clientToken)),
    isOwner: Boolean(clientToken && row.owner_token === clientToken),
  };
}

function listAllEvents(clientToken = '', filters = {}) {
  const clauses = [];
  const params = [];

  if (filters.sport && filters.sport !== 'All') {
    clauses.push('sport = ?');
    params.push(filters.sport);
  }
  if (filters.q) {
    const like = `%${filters.q.trim()}%`;
    clauses.push('(title LIKE ? OR venue LIKE ? OR city LIKE ? OR organizer LIKE ? OR sport LIKE ? OR description LIKE ?)');
    params.push(like, like, like, like, like, like);
  }

  const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db.prepare(`SELECT * FROM events ${whereSql}`).all(...params);
  let events = rows.map((row) => hydrateEvent(row, clientToken));

  if (filters.onlyOpen) {
    events = events.filter((e) => e.joinedCount < e.maxPlayers);
  }

  switch (filters.sort) {
    case 'popular':
      events.sort((a, b) => b.joinedCount - a.joinedCount || a.date.localeCompare(b.date));
      break;
    case 'newest':
      events.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      break;
    default:
      events.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
      break;
  }

  return events;
}

function computeStats() {
  const rows = db.prepare('SELECT id, sport, max_players FROM events').all();
  const rsvpCounts = db
    .prepare('SELECT event_id, COUNT(*) AS cnt FROM rsvps GROUP BY event_id')
    .all();
  const countMap = new Map(rsvpCounts.map((r) => [r.event_id, r.cnt]));

  const bySport = {};
  let totalParticipants = 0;
  let totalOpenSpots = 0;

  for (const row of rows) {
    const joined = countMap.get(row.id) || 0;
    bySport[row.sport] = (bySport[row.sport] || 0) + 1;
    totalParticipants += joined;
    totalOpenSpots += Math.max(0, row.max_players - joined);
  }

  return {
    totalEvents: rows.length,
    totalParticipants,
    totalOpenSpots,
    activeSports: Object.keys(bySport).length,
    bySport,
  };
}

function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 256 * 1024) {
        reject(new Error('Request body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function sanitizeText(value, maxLen) {
  return String(value ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen);
}

function sanitizeMultiline(value, maxLen) {
  return String(value ?? '').trim().slice(0, maxLen);
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function serveStatic(res, reqPath) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(reqPath);
  } catch {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }

  const relative = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
  const fullPath = path.resolve(PUBLIC_DIR, relative);

  if (!fullPath.startsWith(PUBLIC_DIR + path.sep) && fullPath !== PUBLIC_DIR) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
    const ext = path.extname(fullPath).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': mime,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=60',
    });
    fs.createReadStream(fullPath).pipe(res);
    return;
  }

  const fallback = path.join(PUBLIC_DIR, 'index.html');
  if (fs.existsSync(fallback)) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    fs.createReadStream(fallback).pipe(res);
    return;
  }

  res.writeHead(404);
  res.end('Not Found');
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;
  const method = req.method || 'GET';
  const clientToken = String(req.headers['x-client-token'] || url.searchParams.get('clientToken') || '').slice(0, 128);

  try {
    // Live SSE stream for real-time updates
    if (method === 'GET' && pathname === '/api/stream') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      res.write('event: connected\ndata: {"ok":true}\n\n');
      sseClients.add(res);
      const keepAlive = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch {
          clearInterval(keepAlive);
          sseClients.delete(res);
        }
      }, 20000);
      req.on('close', () => {
        clearInterval(keepAlive);
        sseClients.delete(res);
      });
      return;
    }

    // List events & stats
    if (method === 'GET' && pathname === '/api/events') {
      const sport = url.searchParams.get('sport') || 'All';
      const q = url.searchParams.get('q') || '';
      const sort = url.searchParams.get('sort') || 'soonest';
      const onlyOpen = url.searchParams.get('onlyOpen') === 'true';
      const events = listAllEvents(clientToken, { sport, q, sort, onlyOpen });
      const stats = computeStats();
      return sendJson(res, 200, { events, stats });
    }

    // Stats only
    if (method === 'GET' && pathname === '/api/stats') {
      return sendJson(res, 200, computeStats());
    }

    // Create event
    if (method === 'POST' && pathname === '/api/events') {
      const body = await readJsonBody(req);
      const title = sanitizeText(body.title, 90);
      const sport = sanitizeText(body.sport, 32);
      const organizer = sanitizeText(body.organizer, 50);
      const date = sanitizeText(body.date, 20);
      const time = sanitizeText(body.time, 10);
      const venue = sanitizeText(body.venue, 90);
      const city = sanitizeText(body.city, 50);
      const maxPlayers = Math.min(200, Math.max(2, Number.parseInt(body.maxPlayers, 10) || 16));
      const entryFee = sanitizeText(body.entryFee || 'Free', 24) || 'Free';
      const skillLevel = ALLOWED_LEVELS.has(body.skillLevel) ? body.skillLevel : 'All Levels';
      const description = sanitizeMultiline(body.description, 800);
      const ownerToken = sanitizeText(body.clientToken || clientToken, 128) || crypto.randomUUID();

      if (!title || title.length < 3) {
        return sendJson(res, 400, { error: 'Please enter an event title (at least 3 characters).' });
      }
      if (!ALLOWED_SPORTS.has(sport)) {
        return sendJson(res, 400, { error: 'Please choose a valid sport category.' });
      }
      if (!organizer || organizer.length < 2) {
        return sendJson(res, 400, { error: 'Please enter your name as the organizer.' });
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return sendJson(res, 400, { error: 'Please choose a valid event date.' });
      }
      if (!/^\d{2}:\d{2}$/.test(time)) {
        return sendJson(res, 400, { error: 'Please choose a valid start time.' });
      }
      if (!venue || !city) {
        return sendJson(res, 400, { error: 'Please provide both a venue and a city.' });
      }

      const id = 'evt_' + crypto.randomBytes(6).toString('hex');
      const now = new Date().toISOString();

      db.prepare(`
        INSERT INTO events (
          id, title, sport, organizer, event_date, event_time, venue, city,
          max_players, entry_fee, skill_level, description, owner_token, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, title, sport, organizer, date, time, venue, city, maxPlayers, entryFee, skillLevel, description, ownerToken, now);

      // Organizer automatically joins their own event
      if (body.autoJoin !== false) {
        db.prepare(`
          INSERT OR IGNORE INTO rsvps (event_id, participant_name, client_token, created_at)
          VALUES (?, ?, ?, ?)
        `).run(id, organizer, ownerToken, now);
      }

      const row = db.prepare('SELECT * FROM events WHERE id = ?').get(id);
      const created = hydrateEvent(row, ownerToken);
      const publicEvent = hydrateEvent(row, '');
      const stats = computeStats();

      broadcast('event:created', { event: publicEvent, stats });
      return sendJson(res, 201, { event: created, stats });
    }

    // Event detail / delete / join
    const eventMatch = pathname.match(/^\/api\/events\/([A-Za-z0-9_-]+)(?:\/(join|leave))?$/);
    if (eventMatch) {
      const eventId = eventMatch[1];
      const action = eventMatch[2];
      const row = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId);
      if (!row) {
        return sendJson(res, 404, { error: 'Event not found.' });
      }

      if (method === 'GET' && !action) {
        return sendJson(res, 200, { event: hydrateEvent(row, clientToken) });
      }

      if (method === 'POST' && action === 'join') {
        const body = await readJsonBody(req);
        const token = sanitizeText(body.clientToken || clientToken, 128);
        const name = sanitizeText(body.name, 50);
        if (!token) {
          return sendJson(res, 400, { error: 'Missing client identifier.' });
        }
        if (!name || name.length < 2) {
          return sendJson(res, 400, { error: 'Please enter your name to join this event.' });
        }

        const existing = db
          .prepare('SELECT id FROM rsvps WHERE event_id = ? AND client_token = ?')
          .get(eventId, token);

        if (!existing) {
          const { cnt } = db
            .prepare('SELECT COUNT(*) AS cnt FROM rsvps WHERE event_id = ?')
            .get(eventId);
          if (cnt >= row.max_players) {
            return sendJson(res, 409, { error: 'This event is already at full capacity.' });
          }
          db.prepare(`
            INSERT INTO rsvps (event_id, participant_name, client_token, created_at)
            VALUES (?, ?, ?, ?)
          `).run(eventId, name, token, new Date().toISOString());
        } else {
          db.prepare('UPDATE rsvps SET participant_name = ? WHERE id = ?').run(name, existing.id);
        }

        const updated = hydrateEvent(row, token);
        const stats = computeStats();
        broadcast('event:updated', { event: hydrateEvent(row, ''), stats });
        return sendJson(res, 200, { event: updated, stats });
      }

      if (method === 'POST' && action === 'leave') {
        const body = await readJsonBody(req);
        const token = sanitizeText(body.clientToken || clientToken, 128);
        if (!token) {
          return sendJson(res, 400, { error: 'Missing client identifier.' });
        }
        db.prepare('DELETE FROM rsvps WHERE event_id = ? AND client_token = ?').run(eventId, token);
        const updated = hydrateEvent(row, token);
        const stats = computeStats();
        broadcast('event:updated', { event: hydrateEvent(row, ''), stats });
        return sendJson(res, 200, { event: updated, stats });
      }

      if (method === 'DELETE' && !action) {
        if (!clientToken || row.owner_token !== clientToken) {
          return sendJson(res, 403, { error: 'Only the event organizer can delete this event.' });
        }
        db.prepare('DELETE FROM events WHERE id = ?').run(eventId);
        const stats = computeStats();
        broadcast('event:deleted', { id: eventId, stats });
        return sendJson(res, 200, { deleted: true, id: eventId, stats });
      }
    }

    if (pathname.startsWith('/api/')) {
      return sendJson(res, 404, { error: 'API endpoint not found.' });
    }

    serveStatic(res, pathname);
  } catch (err) {
    console.error('[server error]', err);
    sendJson(res, 500, { error: err?.message || 'Internal server error' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Arena3D server running at http://${HOST}:${PORT}`);
});
