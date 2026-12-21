export const SPORT_META = {
  Football: { color: '#22f58a', accent: '#16a34a', short: 'FTB' },
  Cricket: { color: '#f59e0b', accent: '#d97706', short: 'CRK' },
  Basketball: { color: '#f97316', accent: '#ea580c', short: 'BSK' },
  Tennis: { color: '#d9f99d', accent: '#84cc16', short: 'TNS' },
  Badminton: { color: '#38bdf8', accent: '#0284c7', short: 'BDM' },
  Volleyball: { color: '#fb7185', accent: '#e11d48', short: 'VLB' },
  Running: { color: '#a78bfa', accent: '#7c3aed', short: 'RUN' },
  Esports: { color: '#22d3ee', accent: '#0891b2', short: 'ESP' },
  Other: { color: '#cbd5e1', accent: '#64748b', short: 'MIX' },
};

const SPORT_LIST = Object.keys(SPORT_META);

export class Arena3D {
  constructor(canvas, tooltipEl, callbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.tooltipEl = tooltipEl;
    this.onSelectSport = callbacks.onSelectSport || (() => {});
    this.onSelectEvent = callbacks.onSelectEvent || (() => {});

    this.width = 1;
    this.height = 1;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    // Camera spherical orbit state
    this.yaw = -0.45;
    this.pitch = 0.42;
    this.distance = 620;
    this.targetYaw = null;
    this.targetPitch = null;
    this.targetDistance = 620;
    this.velYaw = 0;
    this.velPitch = 0;
    this.autoOrbit = true;
    this.isDragging = false;
    this.dragMoved = false;
    this.lastPointerX = 0;
    this.lastPointerY = 0;
    this.pointerX = -9999;
    this.pointerY = -9999;

    // Scene state
    this.events = [];
    this.selectedSport = 'All';
    this.sportCounts = {};
    this.hitTargets = [];
    this.hoveredTarget = null;
    this.time = 0;
    this.lastFrame = performance.now();
    this.shockwaves = [];
    this.bursts = [];

    // Offset hero center slightly right on wide screens so left copy stays clear
    this.centerOffsetX = 0;

    // Ambient stadium dust particles
    this.particles = Array.from({ length: 120 }, (_, i) => {
      const a = (i * 2.39996) % (Math.PI * 2);
      const r = 130 + ((i * 37) % 340);
      return {
        angle: a,
        radius: r,
        y: -150 + ((i * 53) % 280),
        speed: 0.08 + ((i * 19) % 10) * 0.015,
        size: 1 + (i % 3) * 0.55,
        hue: i % 3 === 0 ? '#22f58a' : i % 3 === 1 ? '#38bdf8' : '#a78bfa',
        alpha: 0.25 + (i % 5) * 0.12,
      };
    });

    this.orbAngles = SPORT_LIST.map((_, i) => (i / SPORT_LIST.length) * Math.PI * 2);

    this.handleResize = this.handleResize.bind(this);
    this.loop = this.loop.bind(this);
    this.bindEvents();
    this.handleResize();
    this.rafId = requestAnimationFrame(this.loop);
  }

  bindEvents() {
    window.addEventListener('resize', this.handleResize);

    this.canvas.addEventListener('pointerdown', (e) => {
      this.isDragging = true;
      this.dragMoved = false;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.targetYaw = null;
      this.targetPitch = null;
      this.canvas.classList.add('dragging');
      this.canvas.setPointerCapture?.(e.pointerId);
    });

    window.addEventListener('pointermove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      this.pointerX = e.clientX - rect.left;
      this.pointerY = e.clientY - rect.top;

      if (!this.isDragging) return;
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      if (Math.hypot(dx, dy) > 3) this.dragMoved = true;

      this.velYaw = -dx * 0.0055;
      this.velPitch = dy * 0.0045;
      this.yaw += this.velYaw;
      this.pitch = Math.max(0.14, Math.min(1.18, this.pitch + this.velPitch));
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    });

    const endDrag = (e) => {
      if (!this.isDragging) return;
      this.isDragging = false;
      this.canvas.classList.remove('dragging');
      if (!this.dragMoved && e && e.type === 'pointerup') {
        this.handleClick();
      }
    };

    window.addEventListener('pointerup', endDrag);
    this.canvas.addEventListener('pointerleave', () => {
      this.pointerX = -9999;
      this.pointerY = -9999;
      this.hoveredTarget = null;
      this.hideTooltip();
    });

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        if (Math.abs(e.deltaY) < 1) return;
        e.preventDefault();
        this.targetDistance = Math.max(360, Math.min(920, this.targetDistance + e.deltaY * 0.45));
      },
      { passive: false },
    );
  }

  handleResize() {
    const rect = this.canvas.getBoundingClientRect();
    this.width = Math.max(1, rect.width);
    this.height = Math.max(1, rect.height);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.centerOffsetX = this.width >= 960 ? this.width * 0.14 : 0;
  }

  setData(events, stats = {}) {
    this.events = Array.isArray(events) ? events : [];
    this.sportCounts = stats.bySport || {};
  }

  setSelectedSport(sport) {
    this.selectedSport = sport || 'All';
    if (sport && sport !== 'All') {
      const idx = SPORT_LIST.indexOf(sport);
      if (idx >= 0) {
        this.focusSportIndex(idx);
      }
    }
  }

  focusSportIndex(idx) {
    const angle = this.orbAngles[idx];
    this.targetYaw = Math.PI * 0.5 - angle;
    this.targetPitch = 0.44;
    this.targetDistance = Math.min(this.targetDistance, 560);
    const meta = SPORT_META[SPORT_LIST[idx]] || SPORT_META.Other;
    this.shockwaves.push({ r: 24, maxR: 260, alpha: 0.9, color: meta.color });
  }

  celebrateEvent(sport) {
    const meta = SPORT_META[sport] || SPORT_META.Other;
    this.shockwaves.push({ r: 12, maxR: 340, alpha: 1, color: meta.color });
    this.shockwaves.push({ r: 2, maxR: 240, alpha: 0.85, color: '#22f58a' });
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const spd = 70 + Math.random() * 140;
      this.bursts.push({
        x: Math.cos(a) * 18,
        y: 12,
        z: Math.sin(a) * 18,
        vx: Math.cos(a) * spd,
        vy: 80 + Math.random() * 120,
        vz: Math.sin(a) * spd,
        life: 1,
        color: i % 2 === 0 ? meta.color : '#22f58a',
      });
    }
    this.setSelectedSport(sport);
  }

  toggleAutoOrbit() {
    this.autoOrbit = !this.autoOrbit;
    return this.autoOrbit;
  }

  zoomBy(delta) {
    this.targetDistance = Math.max(360, Math.min(920, this.targetDistance + delta));
  }

  resetCamera() {
    this.targetYaw = -0.45;
    this.targetPitch = 0.42;
    this.targetDistance = 620;
    this.velYaw = 0;
    this.velPitch = 0;
  }

  handleClick() {
    if (!this.hoveredTarget) return;
    if (this.hoveredTarget.kind === 'sport') {
      const next = this.selectedSport === this.hoveredTarget.sport ? 'All' : this.hoveredTarget.sport;
      this.onSelectSport(next);
    } else if (this.hoveredTarget.kind === 'event') {
      this.onSelectEvent(this.hoveredTarget.event);
    }
  }

  project(x, y, z) {
    const cy = Math.cos(this.yaw);
    const sy = Math.sin(this.yaw);
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);

    // Rotate around Y (yaw)
    const rx = x * cy - z * sy;
    const rz1 = x * sy + z * cy;
    // Rotate around X (pitch)
    const ry = y * cp - rz1 * sp;
    const rz = y * sp + rz1 * cp;

    const camZ = this.distance - rz;
    if (camZ < 40) return null;

    const fov = Math.min(this.width, this.height) * 0.92;
    const scale = fov / camZ;

    return {
      x: this.width * 0.5 + this.centerOffsetX + rx * scale,
      y: this.height * 0.52 - ry * scale,
      z: rz,
      scale,
      depth: camZ,
    };
  }

  drawPolygon3D(points, stroke, fill, lineWidth = 1) {
    const projected = points.map((p) => this.project(p[0], p[1], p[2]));
    if (projected.some((p) => !p)) return;
    const ctx = this.ctx;
    ctx.beginPath();
    projected.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
  }

  drawRing3D(radiusX, radiusZ, y, segments, stroke, lineWidth = 1, dash = []) {
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    let started = false;
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const p = this.project(Math.cos(a) * radiusX, y, Math.sin(a) * radiusZ);
      if (!p) continue;
      if (!started) {
        ctx.moveTo(p.x, p.y);
        started = true;
      } else {
        ctx.lineTo(p.x, p.y);
      }
    }
    if (dash.length) ctx.setLineDash(dash);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
    ctx.restore();
  }

  drawPitchAndStadium() {
    const ctx = this.ctx;

    // Outer orbital ring & geodesic stadium tiers
    this.drawRing3D(300, 300, -48, 72, 'rgba(56, 189, 248, 0.14)', 1, [6, 8]);
    this.drawRing3D(248, 248, -32, 72, 'rgba(34, 245, 138, 0.22)', 1.4);
    this.drawRing3D(214, 178, -20, 64, 'rgba(148, 163, 184, 0.18)', 1);
    this.drawRing3D(192, 152, 8, 64, 'rgba(56, 189, 248, 0.25)', 1.2);
    this.drawRing3D(206, 164, 34, 64, 'rgba(148, 163, 184, 0.16)', 1);

    // Stadium structural ribs connecting lower and upper tiers
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const p1 = this.project(Math.cos(a) * 196, -24, Math.sin(a) * 160);
      const p2 = this.project(Math.cos(a) * 208, 34, Math.sin(a) * 166);
      if (p1 && p2) {
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // Glowing stadium turf pitch
    const pw = 132;
    const pd = 88;
    const py = -16;
    this.drawPolygon3D(
      [
        [-pw, py, -pd],
        [pw, py, -pd],
        [pw, py, pd],
        [-pw, py, pd],
      ],
      'rgba(34, 245, 138, 0.72)',
      'rgba(10, 62, 46, 0.72)',
      1.6,
    );

    // Subtle pitch turf stripes
    for (let i = -3; i < 4; i += 2) {
      const x1 = (i / 4) * pw;
      const x2 = ((i + 1) / 4) * pw;
      this.drawPolygon3D(
        [
          [x1, py + 0.5, -pd],
          [x2, py + 0.5, -pd],
          [x2, py + 0.5, pd],
          [x1, py + 0.5, pd],
        ],
        null,
        'rgba(34, 245, 138, 0.08)',
      );
    }

    // Halfway line
    const mid1 = this.project(0, py + 1, -pd);
    const mid2 = this.project(0, py + 1, pd);
    if (mid1 && mid2) {
      ctx.beginPath();
      ctx.moveTo(mid1.x, mid1.y);
      ctx.lineTo(mid2.x, mid2.y);
      ctx.strokeStyle = 'rgba(226, 255, 240, 0.65)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Center circle & pulse
    this.drawRing3D(24, 24, py + 1, 36, 'rgba(226, 255, 240, 0.7)', 1.3);
    const pulseR = 24 + ((this.time * 28) % 85);
    const pulseA = Math.max(0, 0.5 * (1 - pulseR / 109));
    this.drawRing3D(pulseR, pulseR * 0.78, py + 2, 40, `rgba(34, 245, 138, ${pulseA.toFixed(3)})`, 1.4);

    // Penalty boxes
    const boxW = 30;
    const boxD = 36;
    this.drawPolygon3D(
      [
        [-pw, py + 1, -boxD],
        [-pw + boxW, py + 1, -boxD],
        [-pw + boxW, py + 1, boxD],
        [-pw, py + 1, boxD],
      ],
      'rgba(226, 255, 240, 0.55)',
      null,
      1.1,
    );
    this.drawPolygon3D(
      [
        [pw, py + 1, -boxD],
        [pw - boxW, py + 1, -boxD],
        [pw - boxW, py + 1, boxD],
        [pw, py + 1, boxD],
      ],
      'rgba(226, 255, 240, 0.55)',
      null,
      1.1,
    );

    // 4 Corner Floodlight Towers with light beams
    const towers = [
      [-168, -118],
      [168, -118],
      [168, 118],
      [-168, 118],
    ];
    for (const [tx, tz] of towers) {
      const base = this.project(tx, -24, tz);
      const top = this.project(tx * 1.03, 98, tz * 1.03);
      const aim = this.project(tx * 0.28, -14, tz * 0.28);
      if (base && top) {
        ctx.beginPath();
        ctx.moveTo(base.x, base.y);
        ctx.lineTo(top.x, top.y);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
        ctx.lineWidth = Math.max(1.5, 2.2 * top.scale);
        ctx.stroke();

        // Light cone
        if (aim) {
          const grad = ctx.createLinearGradient(top.x, top.y, aim.x, aim.y);
          grad.addColorStop(0, 'rgba(186, 230, 253, 0.22)');
          grad.addColorStop(1, 'rgba(34, 245, 138, 0.0)');
          ctx.beginPath();
          ctx.moveTo(top.x, top.y);
          ctx.lineTo(aim.x - 24 * aim.scale, aim.y);
          ctx.lineTo(aim.x + 24 * aim.scale, aim.y);
          ctx.closePath();
          ctx.fillStyle = grad;
          ctx.fill();
        }

        // Floodlight bulb glow
        const g = ctx.createRadialGradient(top.x, top.y, 1, top.x, top.y, Math.max(10, 18 * top.scale));
        g.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
        g.addColorStop(0.35, 'rgba(56, 189, 248, 0.55)');
        g.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(top.x, top.y, Math.max(10, 18 * top.scale), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Shockwave rings
    for (const sw of this.shockwaves) {
      this.drawRing3D(sw.r, sw.r * 0.85, 0, 56, this.hexWithAlpha(sw.color, sw.alpha), 2.4);
    }
  }

  drawSportOrb(item) {
    const { p, sport, meta, count, isSelected, isHovered } = item;
    const ctx = this.ctx;
    const baseR = (isSelected ? 28 : isHovered ? 26 : 21) * Math.max(0.68, p.scale * 1.15);

    // Subtle energy tether back to stadium center
    const core = this.project(0, -10, 0);
    if (core && (isSelected || isHovered)) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(core.x, core.y);
      ctx.lineTo(p.x, p.y);
      ctx.strokeStyle = this.hexWithAlpha(meta.color, isSelected ? 0.55 : 0.35);
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    }

    // Outer glow halo
    const halo = ctx.createRadialGradient(p.x, p.y, baseR * 0.3, p.x, p.y, baseR * 2.2);
    halo.addColorStop(0, this.hexWithAlpha(meta.color, isSelected || isHovered ? 0.55 : 0.25));
    halo.addColorStop(1, this.hexWithAlpha(meta.color, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(p.x, p.y, baseR * 2.2, 0, Math.PI * 2);
    ctx.fill();

    // 3D Lit Sphere body
    const sphereGrad = ctx.createRadialGradient(
      p.x - baseR * 0.34,
      p.y - baseR * 0.36,
      baseR * 0.12,
      p.x,
      p.y,
      baseR,
    );
    sphereGrad.addColorStop(0, '#ffffff');
    sphereGrad.addColorStop(0.28, meta.color);
    sphereGrad.addColorStop(0.76, meta.accent);
    sphereGrad.addColorStop(1, '#090e1a');

    ctx.beginPath();
    ctx.arc(p.x, p.y, baseR, 0, Math.PI * 2);
    ctx.fillStyle = sphereGrad;
    ctx.fill();

    // Sport seam latitude ring for 3D spherical feel
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, baseR * 0.92, baseR * 0.34, -0.35 + Math.sin(this.time + item.idx) * 0.12, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.restore();

    // Selected ring
    if (isSelected || isHovered) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, baseR + 5, 0, Math.PI * 2);
      ctx.strokeStyle = meta.color;
      ctx.lineWidth = isSelected ? 2.4 : 1.6;
      ctx.stroke();
    }

    // Crisp sport code inside sphere
    ctx.fillStyle = '#041016';
    ctx.font = `700 ${Math.max(8.5, Math.round(baseR * 0.44))}px 'Space Grotesk', system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(meta.short, p.x, p.y + 0.5);

    // Event count mini badge
    if (count > 0) {
      const bx = p.x + baseR * 0.72;
      const by = p.y - baseR * 0.72;
      const br = Math.max(8, baseR * 0.38);
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fillStyle = '#070b14';
      ctx.fill();
      ctx.strokeStyle = meta.color;
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.font = `700 ${Math.max(8, Math.round(br * 1.15))}px system-ui, sans-serif`;
      ctx.fillText(String(count), bx, by + 0.5);
    }

    // Floating label below orb
    if (p.scale > 0.65 || isHovered || isSelected) {
      ctx.fillStyle = isSelected || isHovered ? '#ffffff' : 'rgba(226, 232, 240, 0.85)';
      ctx.font = `600 ${Math.max(10, Math.round(11.5 * Math.min(1.15, p.scale)))}px 'Inter', system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(sport, p.x, p.y + baseR + 7);
    }

    return { kind: 'sport', sport, x: p.x, y: p.y, r: baseR + 8, count };
  }

  drawEventBeacon(item) {
    const { p, event, meta, isHovered } = item;
    const ctx = this.ctx;
    const s = Math.max(5, (isHovered ? 10.5 : 7) * p.scale);

    // Vertical tether pin down toward ring
    const base = this.project(item.worldX, -18, item.worldZ);
    if (base) {
      ctx.beginPath();
      ctx.moveTo(base.x, base.y);
      ctx.lineTo(p.x, p.y);
      ctx.strokeStyle = this.hexWithAlpha(meta.color, isHovered ? 0.8 : 0.28);
      ctx.lineWidth = isHovered ? 1.6 : 1;
      ctx.stroke();
    }

    // Glowing diamond beacon
    const glow = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, s * 2.5);
    glow.addColorStop(0, this.hexWithAlpha(meta.color, isHovered ? 0.9 : 0.55));
    glow.addColorStop(1, this.hexWithAlpha(meta.color, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(p.x, p.y, s * 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(p.x, p.y - s);
    ctx.lineTo(p.x + s * 0.78, p.y);
    ctx.lineTo(p.x, p.y + s);
    ctx.lineTo(p.x - s * 0.78, p.y);
    ctx.closePath();
    ctx.fillStyle = isHovered ? '#ffffff' : meta.color;
    ctx.fill();
    ctx.strokeStyle = '#060912';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    return { kind: 'event', event, x: p.x, y: p.y, r: Math.max(12, s + 6) };
  }

  hexWithAlpha(hex, alpha) {
    const clean = hex.replace('#', '');
    const r = parseInt(clean.substring(0, 2), 16);
    const g = parseInt(clean.substring(2, 4), 16);
    const b = parseInt(clean.substring(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
  }

  updateTooltip() {
    if (!this.hoveredTarget) {
      this.hideTooltip();
      return;
    }

    const t = this.hoveredTarget;
    this.tooltipEl.style.left = `${t.x}px`;
    this.tooltipEl.style.top = `${t.y}px`;
    this.tooltipEl.hidden = false;

    if (t.kind === 'sport') {
      const label = t.count === 1 ? '1 active event' : `${t.count} active events`;
      this.tooltipEl.innerHTML = `
        <strong>${escapeHtml(t.sport)}</strong>
        <span class="tt-sub">${label} in the arena</span>
        <span class="tt-cta">${this.selectedSport === t.sport ? 'Click to show all' : 'Click to filter'}</span>
      `;
    } else {
      const ev = t.event;
      const open = Math.max(0, ev.maxPlayers - ev.joinedCount);
      this.tooltipEl.innerHTML = `
        <strong>${escapeHtml(ev.title)}</strong>
        <span class="tt-sub">${escapeHtml(ev.sport)} &bull; ${escapeHtml(ev.city)} &bull; ${open} spot${open === 1 ? '' : 's'} left</span>
        <span class="tt-cta">Click for match details</span>
      `;
    }
  }

  hideTooltip() {
    if (this.tooltipEl) this.tooltipEl.hidden = true;
  }

  loop(now) {
    const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    this.time += dt;

    // Smooth camera dynamics
    if (this.targetYaw !== null) {
      let diff = this.targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, dt * 6);
      if (Math.abs(diff) < 0.005) this.targetYaw = null;
    } else if (!this.isDragging) {
      if (Math.abs(this.velYaw) > 0.0001 || Math.abs(this.velPitch) > 0.0001) {
        this.yaw += this.velYaw;
        this.pitch = Math.max(0.14, Math.min(1.18, this.pitch + this.velPitch));
        this.velYaw *= 0.92;
        this.velPitch *= 0.92;
      } else if (this.autoOrbit && !this.hoveredTarget) {
        this.yaw += dt * 0.14;
      }
    }

    if (this.targetPitch !== null) {
      this.pitch += (this.targetPitch - this.pitch) * Math.min(1, dt * 6);
      if (Math.abs(this.targetPitch - this.pitch) < 0.005) this.targetPitch = null;
    }
    this.distance += (this.targetDistance - this.distance) * Math.min(1, dt * 7);

    // Update shockwaves & burst particles
    this.shockwaves = this.shockwaves.filter((sw) => {
      sw.r += dt * 260;
      sw.alpha = Math.max(0, 1 - sw.r / sw.maxR);
      return sw.r < sw.maxR;
    });

    this.bursts = this.bursts.filter((b) => {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      b.vy -= 180 * dt;
      b.life -= dt * 0.9;
      return b.life > 0;
    });

    // Clear canvas
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // Background radial glow around center
    const coreP = this.project(0, -10, 0);
    if (coreP) {
      const bg = ctx.createRadialGradient(coreP.x, coreP.y, 12, coreP.x, coreP.y, 340 * Math.max(0.7, coreP.scale));
      bg.addColorStop(0, 'rgba(34, 245, 138, 0.16)');
      bg.addColorStop(0.45, 'rgba(56, 189, 248, 0.08)');
      bg.addColorStop(1, 'rgba(6, 9, 18, 0)');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    // Draw ambient rising particles
    for (const pt of this.particles) {
      const ang = pt.angle + this.time * pt.speed;
      const py = ((pt.y + this.time * 12 + 160) % 320) - 160;
      const p = this.project(Math.cos(ang) * pt.radius, py, Math.sin(ang) * pt.radius);
      if (!p) continue;
      ctx.fillStyle = this.hexWithAlpha(pt.hue, pt.alpha);
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(0.8, pt.size * p.scale), 0, Math.PI * 2);
      ctx.fill();
    }

    // Centerpiece 3D Stadium & Turf Pitch
    this.drawPitchAndStadium();

    // Collect depth-sorted drawables (Sport Orbs + Live Event Beacons + Celebration Bursts)
    const drawables = [];

    SPORT_LIST.forEach((sport, idx) => {
      const baseAngle = this.orbAngles[idx] + this.time * 0.08;
      const radius = 264;
      const bobY = 38 + Math.sin(this.time * 1.4 + idx * 0.9) * 16;
      const wx = Math.cos(baseAngle) * radius;
      const wz = Math.sin(baseAngle) * radius;
      const p = this.project(wx, bobY, wz);
      if (!p) return;

      drawables.push({
        kind: 'sport',
        idx,
        sport,
        meta: SPORT_META[sport],
        count: this.sportCounts[sport] || 0,
        p,
        isSelected: this.selectedSport === sport,
        isHovered: this.hoveredTarget?.kind === 'sport' && this.hoveredTarget.sport === sport,
      });
    });

    // Plot each real database event as an orbiting diamond beacon
    this.events.forEach((event, idx) => {
      const sportIdx = Math.max(0, SPORT_LIST.indexOf(event.sport));
      const baseAngle = this.orbAngles[sportIdx] + this.time * 0.08;
      const spread = ((idx % 5) - 2) * 0.17;
      const r = 192 + (idx % 3) * 18;
      const wx = Math.cos(baseAngle + spread) * r;
      const wz = Math.sin(baseAngle + spread) * r;
      const wy = 4 + ((idx * 13) % 24) + Math.sin(this.time * 2.2 + idx) * 5;
      const p = this.project(wx, wy, wz);
      if (!p) return;

      if (this.selectedSport !== 'All' && event.sport !== this.selectedSport) return;

      drawables.push({
        kind: 'event',
        event,
        meta: SPORT_META[event.sport] || SPORT_META.Other,
        worldX: wx,
        worldZ: wz,
        p,
        isHovered: this.hoveredTarget?.kind === 'event' && this.hoveredTarget.event.id === event.id,
      });
    });

    // Sort back-to-front by camera depth
    drawables.sort((a, b) => b.p.depth - a.p.depth);

    // Draw & record hit targets
    const nextTargets = [];
    for (const item of drawables) {
      if (item.kind === 'sport') {
        nextTargets.push(this.drawSportOrb(item));
      } else {
        nextTargets.push(this.drawEventBeacon(item));
      }
    }

    // Draw celebration burst particles on top
    for (const b of this.bursts) {
      const p = this.project(b.x, b.y, b.z);
      if (!p) continue;
      ctx.fillStyle = this.hexWithAlpha(b.color, b.life);
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1.5, 4 * b.life * p.scale), 0, Math.PI * 2);
      ctx.fill();
    }

    // Hit test front-to-back
    let found = null;
    if (!this.isDragging) {
      for (let i = nextTargets.length - 1; i >= 0; i--) {
        const t = nextTargets[i];
        const dist = Math.hypot(this.pointerX - t.x, this.pointerY - t.y);
        if (dist <= t.r) {
          found = t;
          break;
        }
      }
    }
    this.hoveredTarget = found;
    this.canvas.classList.toggle('hovering', Boolean(found));
    this.updateTooltip();

    this.rafId = requestAnimationFrame(this.loop);
  }

  destroy() {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
  }
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
