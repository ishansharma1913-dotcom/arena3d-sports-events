import { Arena3D, SPORT_META } from './arena3d.js';

const SPORTS = ['All', ...Object.keys(SPORT_META)];

// Persistent anonymous client token so the user keeps ownership & RSVP state across refreshes
function getOrCreateClientToken() {
  try {
    let token = localStorage.getItem('arena3d_client_token');
    if (!token) {
      token = 'usr_' + (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
      localStorage.setItem('arena3d_client_token', token);
    }
    return token;
  } catch {
    return 'usr_session_' + Math.random().toString(36).slice(2);
  }
}

function getSavedName() {
  try {
    return localStorage.getItem('arena3d_display_name') || '';
  } catch {
    return '';
  }
}

function saveName(name) {
  try {
    localStorage.setItem('arena3d_display_name', name);
  } catch {
    // ignore storage errors
  }
}

const state = {
  clientToken: getOrCreateClientToken(),
  allEvents: [],
  filteredEvents: [],
  stats: { totalEvents: 0, totalParticipants: 0, totalOpenSpots: 0, activeSports: 0, bySport: {} },
  selectedSport: 'All',
  search: '',
  sort: 'soonest',
  onlyOpen: false,
  viewMode: 'grid',
  activeDetailId: null,
  pendingJoinEventId: null,
  sse: null,
};

// DOM References
const els = {
  canvas: document.getElementById('arenaCanvas'),
  tooltip: document.getElementById('arenaTooltip'),
  liveStatus: document.getElementById('liveStatus'),
  liveStatusText: document.getElementById('liveStatusText'),
  statEvents: document.getElementById('statEvents'),
  statParticipants: document.getElementById('statParticipants'),
  statOpenSpots: document.getElementById('statOpenSpots'),
  statSports: document.getElementById('statSports'),
  sportChips: document.getElementById('sportChips'),
  searchInput: document.getElementById('searchInput'),
  onlyOpenToggle: document.getElementById('onlyOpenToggle'),
  sortSelect: document.getElementById('sortSelect'),
  resultsMeta: document.getElementById('resultsMeta'),
  eventsContainer: document.getElementById('eventsContainer'),
  emptyState: document.getElementById('emptyState'),
  eventsSection: document.getElementById('eventsSection'),
  viewGridBtn: document.getElementById('viewGridBtn'),
  viewListBtn: document.getElementById('viewListBtn'),
  toggleOrbitBtn: document.getElementById('toggleOrbitBtn'),
  orbitIcon: document.getElementById('orbitIcon'),
  orbitLabel: document.getElementById('orbitLabel'),
  zoomInBtn: document.getElementById('zoomInBtn'),
  zoomOutBtn: document.getElementById('zoomOutBtn'),
  resetCamBtn: document.getElementById('resetCamBtn'),
  // Create modal
  createModal: document.getElementById('createModal'),
  createForm: document.getElementById('createEventForm'),
  createFormError: document.getElementById('createFormError'),
  evDate: document.getElementById('evDate'),
  evOrganizer: document.getElementById('evOrganizer'),
  evSport: document.getElementById('evSport'),
  submitCreateBtn: document.getElementById('submitCreateBtn'),
  // Detail modal
  detailModal: document.getElementById('detailModal'),
  detailSportBadge: document.getElementById('detailSportBadge'),
  detailTitle: document.getElementById('detailTitle'),
  detailBody: document.getElementById('detailBody'),
  // Join modal
  joinModal: document.getElementById('joinModal'),
  joinForm: document.getElementById('joinForm'),
  joinNameInput: document.getElementById('joinNameInput'),
  joinEventSummary: document.getElementById('joinEventSummary'),
  joinFormError: document.getElementById('joinFormError'),
  confirmJoinBtn: document.getElementById('confirmJoinBtn'),
  toastContainer: document.getElementById('toastContainer'),
};

// Initialize 3D Interactive Arena
const arena = new Arena3D(els.canvas, els.tooltip, {
  onSelectSport(sport) {
    setSportFilter(sport, true);
  },
  onSelectEvent(event) {
    openDetailModal(event.id);
  },
});

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(message, isError = false) {
  const el = document.createElement('div');
  el.className = isError ? 'toast error' : 'toast';
  el.textContent = message;
  els.toastContainer.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(8px)';
    el.style.transition = 'opacity 0.25s ease, transform 0.25s ease';
    setTimeout(() => el.remove(), 260);
  }, 3200);
}

function defaultTomorrowISO() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatDateNice(dateStr, timeStr) {
  try {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1);
    const dayText = dt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    if (!timeStr) return dayText;
    const [hh, mm] = timeStr.split(':').map(Number);
    const t = new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0);
    const timeText = t.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    return `${dayText} • ${timeText}`;
  } catch {
    return `${dateStr} ${timeStr || ''}`.trim();
  }
}

async function apiFetch(path, options = {}) {
  const headers = {
    'X-Client-Token': state.clientToken,
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers || {}),
  };
  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

async function loadAllEvents() {
  try {
    const data = await apiFetch('/api/events?sort=' + encodeURIComponent(state.sort));
    state.allEvents = data.events || [];
    state.stats = data.stats || state.stats;
    arena.setData(state.allEvents, state.stats);
    renderStats();
    renderSportChips();
    applyFiltersAndRender();

    // Check URL hash/query for deep-linked event
    const linkedId = new URLSearchParams(window.location.search).get('event');
    if (linkedId && state.allEvents.some((e) => e.id === linkedId) && !state.activeDetailId) {
      openDetailModal(linkedId);
      const url = new URL(window.location.href);
      url.searchParams.delete('event');
      window.history.replaceState({}, '', url.toString());
    }
  } catch (err) {
    els.resultsMeta.textContent = 'Unable to load events right now.';
    showToast(err.message || 'Could not reach server', true);
  }
}

function connectSSE() {
  if (state.sse) {
    try { state.sse.close(); } catch { /* ignore */ }
  }
  const source = new EventSource('/api/stream');
  state.sse = source;

  source.addEventListener('connected', () => {
    els.liveStatus.classList.remove('offline');
    els.liveStatusText.textContent = 'Live Sync';
  });

  source.addEventListener('event:created', async (e) => {
    try {
      const payload = JSON.parse(e.data);
      const fresh = await apiFetch('/api/events/' + encodeURIComponent(payload.event.id));
      const exists = state.allEvents.some((ev) => ev.id === fresh.event.id);
      if (!exists) {
        state.allEvents.push(fresh.event);
        arena.celebrateEvent(fresh.event.sport);
        showToast(`New ${fresh.event.sport} event: ${fresh.event.title}`);
      }
      state.stats = payload.stats || state.stats;
      arena.setData(state.allEvents, state.stats);
      renderStats();
      renderSportChips();
      applyFiltersAndRender();
    } catch { /* fallback handled on next load */ }
  });

  source.addEventListener('event:updated', async (e) => {
    try {
      const payload = JSON.parse(e.data);
      const fresh = await apiFetch('/api/events/' + encodeURIComponent(payload.event.id));
      const idx = state.allEvents.findIndex((ev) => ev.id === fresh.event.id);
      if (idx >= 0) state.allEvents[idx] = fresh.event;
      else state.allEvents.push(fresh.event);
      state.stats = payload.stats || state.stats;
      arena.setData(state.allEvents, state.stats);
      renderStats();
      renderSportChips();
      applyFiltersAndRender();
      if (state.activeDetailId === fresh.event.id) {
        renderDetailContent(fresh.event);
      }
    } catch { /* ignore */ }
  });

  source.addEventListener('event:deleted', (e) => {
    try {
      const payload = JSON.parse(e.data);
      state.allEvents = state.allEvents.filter((ev) => ev.id !== payload.id);
      state.stats = payload.stats || state.stats;
      arena.setData(state.allEvents, state.stats);
      renderStats();
      renderSportChips();
      applyFiltersAndRender();
      if (state.activeDetailId === payload.id) {
        closeModal(els.detailModal);
        state.activeDetailId = null;
      }
    } catch { /* ignore */ }
  });

  source.onerror = () => {
    els.liveStatus.classList.add('offline');
    els.liveStatusText.textContent = 'Reconnecting…';
  };
}

function renderStats() {
  els.statEvents.textContent = String(state.stats.totalEvents ?? state.allEvents.length);
  els.statParticipants.textContent = String(state.stats.totalParticipants ?? 0);
  els.statOpenSpots.textContent = String(state.stats.totalOpenSpots ?? 0);
  els.statSports.textContent = String(state.stats.activeSports ?? 0);
}

function renderSportChips() {
  els.sportChips.innerHTML = SPORTS.map((sport) => {
    const color = sport === 'All' ? '#22f58a' : (SPORT_META[sport]?.color || '#38bdf8');
    const count = sport === 'All' ? state.allEvents.length : (state.stats.bySport?.[sport] || 0);
    const active = state.selectedSport === sport;
    return `
      <button
        type="button"
        role="tab"
        aria-selected="${active}"
        class="sport-chip ${active ? 'active' : ''}"
        style="--chip-color:${color}"
        data-sport="${escapeHtml(sport)}"
      >
        <span class="chip-dot"></span>
        <span>${escapeHtml(sport)}</span>
        <span class="chip-count">${count}</span>
      </button>
    `;
  }).join('');

  els.sportChips.querySelectorAll('.sport-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      setSportFilter(btn.dataset.sport, false);
    });
  });
}

function setSportFilter(sport, shouldScroll) {
  state.selectedSport = sport || 'All';
  arena.setSelectedSport(state.selectedSport);
  renderSportChips();
  applyFiltersAndRender();
  if (shouldScroll) {
    els.eventsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function applyFiltersAndRender() {
  const q = state.search.trim().toLowerCase();
  let list = state.allEvents.filter((ev) => {
    if (state.selectedSport !== 'All' && ev.sport !== state.selectedSport) return false;
    if (state.onlyOpen && ev.joinedCount >= ev.maxPlayers) return false;
    if (q) {
      const hay = `${ev.title} ${ev.sport} ${ev.venue} ${ev.city} ${ev.organizer} ${ev.description} ${ev.skillLevel}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (state.sort === 'popular') {
    list.sort((a, b) => b.joinedCount - a.joinedCount || a.date.localeCompare(b.date));
  } else if (state.sort === 'newest') {
    list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } else {
    list.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  }

  state.filteredEvents = list;
  renderEvents(list);
}

function renderEvents(events) {
  els.eventsContainer.classList.toggle('list-view', state.viewMode === 'list');
  const total = state.allEvents.length;
  const scope = state.selectedSport === 'All' ? 'all sports' : state.selectedSport;
  els.resultsMeta.textContent = `Showing ${events.length} of ${total} shared event${total === 1 ? '' : 's'} in ${scope}.`;

  if (events.length === 0) {
    els.eventsContainer.innerHTML = '';
    els.emptyState.hidden = false;
    return;
  }

  els.emptyState.hidden = true;
  els.eventsContainer.innerHTML = events.map((ev) => {
    const meta = SPORT_META[ev.sport] || SPORT_META.Other;
    const pct = Math.min(100, Math.round((ev.joinedCount / Math.max(1, ev.maxPlayers)) * 100));
    const open = Math.max(0, ev.maxPlayers - ev.joinedCount);
    const isFree = /^free$/i.test(ev.entryFee || 'Free');
    const isFull = open === 0;

    return `
      <article class="event-card" style="--sport-color:${meta.color}" data-id="${escapeHtml(ev.id)}" tabindex="0" role="button" aria-label="View details for ${escapeHtml(ev.title)}">
        <div>
          <div class="card-top">
            <span class="sport-badge" style="--sport-color:${meta.color}">${escapeHtml(ev.sport)}</span>
            <span class="fee-pill ${isFree ? 'free' : ''}">${escapeHtml(ev.entryFee || 'Free')}</span>
          </div>
          <h3 class="card-title">${escapeHtml(ev.title)}</h3>
        </div>

        <div>
          <div class="card-meta">
            <div class="card-meta-row">
              <span class="meta-ico" aria-hidden="true">&#128197;</span>
              <span>${escapeHtml(formatDateNice(ev.date, ev.time))}</span>
            </div>
            <div class="card-meta-row">
              <span class="meta-ico" aria-hidden="true">&#128205;</span>
              <span>${escapeHtml(ev.venue)}, ${escapeHtml(ev.city)}</span>
            </div>
            <div class="card-meta-row">
              <span class="meta-ico" aria-hidden="true">&#9889;</span>
              <span>${escapeHtml(ev.skillLevel)}</span>
            </div>
          </div>

          <p class="card-desc">${escapeHtml(ev.description || 'Community match open for registrations. Tap to view full details and RSVP.')}</p>
        </div>

        <div>
          <div class="capacity-wrap">
            <div class="capacity-label">
              <span><strong>${ev.joinedCount}</strong> / ${ev.maxPlayers} joined</span>
              <span>${isFull ? 'Full' : `${open} left`}</span>
            </div>
            <div class="capacity-bar" role="progressbar" aria-valuenow="${ev.joinedCount}" aria-valuemin="0" aria-valuemax="${ev.maxPlayers}">
              <div class="capacity-fill" style="width:${pct}%"></div>
            </div>
          </div>

          <div class="card-footer">
            <span class="organizer-chip">By <strong>${escapeHtml(ev.organizer)}</strong></span>
            ${
              ev.isJoined
                ? `<button type="button" class="btn btn-secondary btn-sm js-leave-btn" data-id="${escapeHtml(ev.id)}">Joined &#10003;</button>`
                : `<button type="button" class="btn btn-primary btn-sm js-join-btn" data-id="${escapeHtml(ev.id)}" ${isFull ? 'disabled' : ''}>${isFull ? 'Full' : 'Join Match'}</button>`
            }
          </div>
        </div>
      </article>
    `;
  }).join('');

  attachCardInteractions();
}

function attachCardInteractions() {
  const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  els.eventsContainer.querySelectorAll('.event-card').forEach((card) => {
    const id = card.dataset.id;

    // 3D perspective tilt tracking mouse cursor
    if (!prefersReduced && state.viewMode === 'grid') {
      card.addEventListener('pointermove', (e) => {
        const rect = card.getBoundingClientRect();
        const px = (e.clientX - rect.left) / rect.width;
        const py = (e.clientY - rect.top) / rect.height;
        const rx = (0.5 - py) * 10;
        const ry = (px - 0.5) * 11;
        card.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
        card.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
        card.style.setProperty('--gx', `${(px * 100).toFixed(1)}%`);
        card.style.setProperty('--gy', `${(py * 100).toFixed(1)}%`);
      });

      card.addEventListener('pointerleave', () => {
        card.style.setProperty('--rx', '0deg');
        card.style.setProperty('--ry', '0deg');
      });
    }

    card.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      openDetailModal(id);
    });

    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        if (e.target === card) {
          e.preventDefault();
          openDetailModal(id);
        }
      }
    });
  });

  els.eventsContainer.querySelectorAll('.js-join-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openJoinModal(btn.dataset.id);
    });
  });

  els.eventsContainer.querySelectorAll('.js-leave-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      handleLeaveEvent(btn.dataset.id);
    });
  });
}

function openModal(backdrop) {
  backdrop.hidden = false;
  backdrop.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
}

function closeModal(backdrop) {
  backdrop.hidden = true;
  backdrop.setAttribute('aria-hidden', 'true');
  if (els.createModal.hidden && els.detailModal.hidden && els.joinModal.hidden) {
    document.body.style.overflow = '';
  }
}

function openCreateModal() {
  els.createFormError.hidden = true;
  if (!els.evDate.value) els.evDate.value = defaultTomorrowISO();
  const saved = getSavedName();
  if (saved && !els.evOrganizer.value) els.evOrganizer.value = saved;
  if (state.selectedSport !== 'All') els.evSport.value = state.selectedSport;
  openModal(els.createModal);
  document.getElementById('evTitle').focus();
}

function openDetailModal(eventId) {
  const ev = state.allEvents.find((item) => item.id === eventId);
  if (!ev) return;
  state.activeDetailId = ev.id;
  renderDetailContent(ev);
  openModal(els.detailModal);
}

function renderDetailContent(ev) {
  const meta = SPORT_META[ev.sport] || SPORT_META.Other;
  const open = Math.max(0, ev.maxPlayers - ev.joinedCount);
  const isFull = open === 0;

  els.detailSportBadge.textContent = ev.sport;
  els.detailSportBadge.style.setProperty('--sport-color', meta.color);
  els.detailTitle.textContent = ev.title;

  const attendeesHtml = ev.attendees.length
    ? ev.attendees.map((n) => `<span class="attendee-pill">${escapeHtml(n)}</span>`).join('')
    : '<span style="color:var(--text-dim);font-size:0.86rem;">No players yet — be the first to claim a spot!</span>';

  els.detailBody.innerHTML = `
    <div class="detail-grid">
      <div class="detail-stat">
        <small>When</small>
        <strong>${escapeHtml(formatDateNice(ev.date, ev.time))}</strong>
      </div>
      <div class="detail-stat">
        <small>Where</small>
        <strong>${escapeHtml(ev.venue)}, ${escapeHtml(ev.city)}</strong>
      </div>
      <div class="detail-stat">
        <small>Organizer &amp; Skill</small>
        <strong>${escapeHtml(ev.organizer)} &bull; ${escapeHtml(ev.skillLevel)}</strong>
      </div>
      <div class="detail-stat">
        <small>Spots &amp; Entry</small>
        <strong>${ev.joinedCount} / ${ev.maxPlayers} joined (${isFull ? 'Full' : `${open} left`}) &bull; ${escapeHtml(ev.entryFee || 'Free')}</strong>
      </div>
    </div>

    <p class="detail-description">${escapeHtml(ev.description || 'No extra match notes provided.')}</p>

    <div class="attendees-box">
      <h3>Players Roster (${ev.joinedCount})</h3>
      <div class="attendee-pills">${attendeesHtml}</div>
    </div>

    <div class="detail-actions">
      <div>
        ${ev.isOwner ? `<button type="button" class="btn btn-danger btn-sm" id="detailDeleteBtn">Delete Event</button>` : ''}
      </div>
      <div class="detail-actions-right">
        <button type="button" class="btn btn-secondary btn-sm" id="detailShareBtn">Copy Link</button>
        ${
          ev.isJoined
            ? `<button type="button" class="btn btn-secondary btn-sm" id="detailLeaveBtn">Leave Match</button>`
            : `<button type="button" class="btn btn-primary btn-sm" id="detailJoinBtn" ${isFull ? 'disabled' : ''}>${isFull ? 'Event Full' : 'Join Match'}</button>`
        }
      </div>
    </div>
  `;

  document.getElementById('detailShareBtn')?.addEventListener('click', () => {
    const shareUrl = `${window.location.origin}/?event=${encodeURIComponent(ev.id)}`;
    navigator.clipboard?.writeText(shareUrl).then(
      () => showToast('Event link copied to clipboard!'),
      () => showToast('Copy this link: ' + shareUrl),
    );
  });

  document.getElementById('detailJoinBtn')?.addEventListener('click', () => {
    openJoinModal(ev.id);
  });

  document.getElementById('detailLeaveBtn')?.addEventListener('click', () => {
    handleLeaveEvent(ev.id);
  });

  document.getElementById('detailDeleteBtn')?.addEventListener('click', () => {
    handleDeleteEvent(ev.id);
  });
}

function openJoinModal(eventId) {
  const ev = state.allEvents.find((item) => item.id === eventId);
  if (!ev) return;
  state.pendingJoinEventId = eventId;
  els.joinEventSummary.textContent = `${ev.title} • ${formatDateNice(ev.date, ev.time)} • ${ev.city}`;
  els.joinNameInput.value = getSavedName();
  els.joinFormError.hidden = true;
  openModal(els.joinModal);
  els.joinNameInput.focus();
}

async function handleCreateSubmit(e) {
  e.preventDefault();
  els.createFormError.hidden = true;

  const formData = new FormData(els.createForm);
  const payload = {
    title: String(formData.get('title') || '').trim(),
    sport: String(formData.get('sport') || 'Football'),
    organizer: String(formData.get('organizer') || '').trim(),
    date: String(formData.get('date') || ''),
    time: String(formData.get('time') || ''),
    venue: String(formData.get('venue') || '').trim(),
    city: String(formData.get('city') || '').trim(),
    maxPlayers: Number(formData.get('maxPlayers') || 16),
    entryFee: String(formData.get('entryFee') || 'Free').trim() || 'Free',
    skillLevel: String(formData.get('skillLevel') || 'All Levels'),
    description: String(formData.get('description') || '').trim(),
    clientToken: state.clientToken,
  };

  if (payload.title.length < 3 || payload.organizer.length < 2 || !payload.venue || !payload.city) {
    els.createFormError.textContent = 'Please fill in the event title, your name, venue, and city.';
    els.createFormError.hidden = false;
    return;
  }

  els.submitCreateBtn.disabled = true;
  els.submitCreateBtn.textContent = 'Launching…';

  try {
    const res = await apiFetch('/api/events', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    saveName(payload.organizer);
    if (!state.allEvents.some((ev) => ev.id === res.event.id)) {
      state.allEvents.unshift(res.event);
    }
    state.stats = res.stats || state.stats;
    arena.setData(state.allEvents, state.stats);
    arena.celebrateEvent(res.event.sport);
    state.selectedSport = res.event.sport;
    renderStats();
    renderSportChips();
    applyFiltersAndRender();
    els.createForm.reset();
    els.evDate.value = defaultTomorrowISO();
    closeModal(els.createModal);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    showToast(`Launched "${res.event.title}" into the 3D Arena!`);
  } catch (err) {
    els.createFormError.textContent = err.message || 'Could not post event.';
    els.createFormError.hidden = false;
  } finally {
    els.submitCreateBtn.disabled = false;
    els.submitCreateBtn.textContent = 'Launch Event into 3D Arena';
  }
}

async function handleJoinSubmit(e) {
  e.preventDefault();
  const eventId = state.pendingJoinEventId;
  const name = els.joinNameInput.value.trim();
  if (!eventId || name.length < 2) {
    els.joinFormError.textContent = 'Please enter at least 2 characters for your name.';
    els.joinFormError.hidden = false;
    return;
  }

  els.confirmJoinBtn.disabled = true;
  els.joinFormError.hidden = true;
  try {
    const res = await apiFetch(`/api/events/${encodeURIComponent(eventId)}/join`, {
      method: 'POST',
      body: JSON.stringify({ name, clientToken: state.clientToken }),
    });
    saveName(name);
    const idx = state.allEvents.findIndex((ev) => ev.id === res.event.id);
    if (idx >= 0) state.allEvents[idx] = res.event;
    state.stats = res.stats || state.stats;
    arena.setData(state.allEvents, state.stats);
    renderStats();
    renderSportChips();
    applyFiltersAndRender();
    if (state.activeDetailId === res.event.id) renderDetailContent(res.event);
    closeModal(els.joinModal);
    showToast(`You're in! Added to "${res.event.title}".`);
  } catch (err) {
    els.joinFormError.textContent = err.message || 'Could not join event.';
    els.joinFormError.hidden = false;
  } finally {
    els.confirmJoinBtn.disabled = false;
  }
}

async function handleLeaveEvent(eventId) {
  try {
    const res = await apiFetch(`/api/events/${encodeURIComponent(eventId)}/leave`, {
      method: 'POST',
      body: JSON.stringify({ clientToken: state.clientToken }),
    });
    const idx = state.allEvents.findIndex((ev) => ev.id === res.event.id);
    if (idx >= 0) state.allEvents[idx] = res.event;
    state.stats = res.stats || state.stats;
    arena.setData(state.allEvents, state.stats);
    renderStats();
    renderSportChips();
    applyFiltersAndRender();
    if (state.activeDetailId === res.event.id) renderDetailContent(res.event);
    showToast('Removed your RSVP from this event.');
  } catch (err) {
    showToast(err.message || 'Could not leave event', true);
  }
}

async function handleDeleteEvent(eventId) {
  if (!window.confirm('Delete this sports event for everyone?')) return;
  try {
    const res = await apiFetch(`/api/events/${encodeURIComponent(eventId)}`, {
      method: 'DELETE',
    });
    state.allEvents = state.allEvents.filter((ev) => ev.id !== eventId);
    state.stats = res.stats || state.stats;
    arena.setData(state.allEvents, state.stats);
    renderStats();
    renderSportChips();
    applyFiltersAndRender();
    closeModal(els.detailModal);
    state.activeDetailId = null;
    showToast('Event deleted from the shared arena.');
  } catch (err) {
    showToast(err.message || 'Could not delete event', true);
  }
}

// Event Listeners
['openCreateTopBtn', 'openCreateHeroBtn', 'openCreateBarBtn', 'openCreateEmptyBtn'].forEach((id) => {
  document.getElementById(id)?.addEventListener('click', openCreateModal);
});

['jumpEventsBtn', 'exploreFeedBtn'].forEach((id) => {
  document.getElementById(id)?.addEventListener('click', () => {
    els.eventsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
});

document.getElementById('closeCreateModal')?.addEventListener('click', () => closeModal(els.createModal));
document.getElementById('cancelCreateBtn')?.addEventListener('click', () => closeModal(els.createModal));
document.getElementById('closeDetailModal')?.addEventListener('click', () => {
  closeModal(els.detailModal);
  state.activeDetailId = null;
});
document.getElementById('closeJoinModal')?.addEventListener('click', () => closeModal(els.joinModal));
document.getElementById('cancelJoinBtn')?.addEventListener('click', () => closeModal(els.joinModal));

[els.createModal, els.detailModal, els.joinModal].forEach((backdrop) => {
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) {
      closeModal(backdrop);
      if (backdrop === els.detailModal) state.activeDetailId = null;
    }
  });
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!els.joinModal.hidden) closeModal(els.joinModal);
    else if (!els.detailModal.hidden) {
      closeModal(els.detailModal);
      state.activeDetailId = null;
    } else if (!els.createModal.hidden) closeModal(els.createModal);
  }
});

els.createForm.addEventListener('submit', handleCreateSubmit);
els.joinForm.addEventListener('submit', handleJoinSubmit);

els.searchInput.addEventListener('input', (e) => {
  state.search = e.target.value;
  applyFiltersAndRender();
});

els.onlyOpenToggle.addEventListener('change', (e) => {
  state.onlyOpen = e.target.checked;
  applyFiltersAndRender();
});

els.sortSelect.addEventListener('change', (e) => {
  state.sort = e.target.value;
  applyFiltersAndRender();
});

document.getElementById('clearFiltersBtn')?.addEventListener('click', () => {
  state.search = '';
  state.onlyOpen = false;
  els.searchInput.value = '';
  els.onlyOpenToggle.checked = false;
  setSportFilter('All', false);
});

els.viewGridBtn.addEventListener('click', () => {
  state.viewMode = 'grid';
  els.viewGridBtn.classList.add('active');
  els.viewGridBtn.setAttribute('aria-pressed', 'true');
  els.viewListBtn.classList.remove('active');
  els.viewListBtn.setAttribute('aria-pressed', 'false');
  applyFiltersAndRender();
});

els.viewListBtn.addEventListener('click', () => {
  state.viewMode = 'list';
  els.viewListBtn.classList.add('active');
  els.viewListBtn.setAttribute('aria-pressed', 'true');
  els.viewGridBtn.classList.remove('active');
  els.viewGridBtn.setAttribute('aria-pressed', 'false');
  applyFiltersAndRender();
});

els.toggleOrbitBtn.addEventListener('click', () => {
  const on = arena.toggleAutoOrbit();
  els.orbitIcon.innerHTML = on ? '&#10074;&#10074;' : '&#9654;';
  els.orbitLabel.textContent = on ? 'Auto-Orbit' : 'Paused';
});
els.zoomInBtn.addEventListener('click', () => arena.zoomBy(-90));
els.zoomOutBtn.addEventListener('click', () => arena.zoomBy(90));
els.resetCamBtn.addEventListener('click', () => arena.resetCamera());

// Boot
els.evDate.value = defaultTomorrowISO();
loadAllEvents();
connectSSE();
