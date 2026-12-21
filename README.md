# Arena3D — Interactive 3D Sports Events Hub

A zero-dependency interactive 3D sports events platform where players can browse matches, post new events, RSVP in real time, and explore categories inside a rotating 3D stadium arena.

## Features

- **Interactive 3D Stadium Arena** (`public/arena3d.js`) — Drag to orbit 360°, scroll to zoom, hover/click floating 3D sport spheres to filter, and click orbiting event beacons to open match details.
- **3D Perspective Event Cards** — Mouse-tracking tilt and specular glow with a Grid / Schedule toggle, search, sorting, and open-spots filtering.
- **Shared Persistence & Live Sync** (`server.mjs`) — Built on Node.js native `node:sqlite` (`data/arena.db`) with Server-Sent Events (`/api/stream`) so newly posted events and RSVPs appear instantly across tabs and users.
- **Zero External Dependencies** — Runs offline with no npm install required.

## Requirements

- **Node.js 22.5+** (uses built-in `node:sqlite`).

## Quick Start

```bash
npm start
```

Then open [http://127.0.0.1:3456](http://127.0.0.1:3456) in your browser.

On first launch, the server automatically creates `data/arena.db` and seeds 8 sample community sports events.

## Project Structure

```
arena3d-sports-events/
├── package.json
├── server.mjs          # HTTP server, REST API, SSE stream & SQLite store
├── public/
│   ├── index.html      # App layout & modals
│   ├── styles.css      # Dark stadium theme & 3D card styling
│   ├── arena3d.js      # Custom interactive 3D canvas stadium engine
│   └── app.js          # Client state, live SSE sync & UI interactions
└── data/               # Local SQLite database (gitignored)
```

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/events` | List events with optional `sport`, `q`, `sort`, `onlyOpen` filters |
| `POST` | `/api/events` | Create a new sports event |
| `GET` | `/api/events/:id` | Get a single event's details |
| `POST` | `/api/events/:id/join` | RSVP to an event |
| `POST` | `/api/events/:id/leave` | Leave an event |
| `DELETE` | `/api/events/:id` | Delete an event (requires matching `X-Client-Token`) |
| `GET` | `/api/stats` | Live community totals |
| `GET` | `/api/stream` | Real-time Server-Sent Events stream |
