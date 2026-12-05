import { PALETTE, LEVELS, parseGrid, isExposed, buildBoxLanes } from './levels.js';
import { sfx } from './audio.js';

const MAX_SLOTS = 5;
const STORAGE_KEY = 'antpixel_cleared_v1';

class AntGame {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.ctx = this.canvas.getContext('2d');

    this.elTitle = document.getElementById('level-title');
    this.elProgressFill = document.getElementById('progress-fill');
    this.elProgressText = document.getElementById('progress-text');
    this.elSlots = document.getElementById('active-slots');
    this.elSlotsCount = document.getElementById('slots-count');
    this.elStream = document.getElementById('box-stream');
    this.elHint = document.getElementById('hint-banner');

    this.elLevelModal = document.getElementById('level-modal');
    this.elLevelGrid = document.getElementById('level-grid');
    this.elEndModal = document.getElementById('end-modal');
    this.elEndEmoji = document.getElementById('end-emoji');
    this.elEndTitle = document.getElementById('end-title');
    this.elEndSubtitle = document.getElementById('end-subtitle');
    this.btnEndNext = document.getElementById('btn-end-next');

    this.speedMultiplier = 1;
    this.clearedLevels = this._loadCleared();
    this.currentLevelIdx = 0;

    this.grid = [];
    this.claimed = [];
    this.totalPixels = 0;
    this.clearedPixels = 0;
    this.lanes = [[], [], [], []];
    this.slots = new Array(MAX_SLOTS).fill(null);

    this.ants = [];
    this.particles = [];
    this.deployTimer = 0;
    this.gameState = 'playing'; // 'playing' | 'won' | 'stuck'
    this.lastTime = performance.now();

    this._bindEvents();
    this._resizeCanvas();
    this.loadLevel(0);
    requestAnimationFrame((t) => this._loop(t));
  }

  _loadCleared() {
    try {
      return new Set(JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'));
    } catch {
      return new Set();
    }
  }

  _saveCleared(levelId) {
    this.clearedLevels.add(levelId);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...this.clearedLevels]));
    } catch {
      // ignore storage errors
    }
  }

  _bindEvents() {
    window.addEventListener('resize', () => this._resizeCanvas());

    document.getElementById('btn-speed').addEventListener('click', (e) => {
      this.speedMultiplier = this.speedMultiplier === 1 ? 2 : 1;
      e.currentTarget.textContent = `${this.speedMultiplier}x`;
    });

    document.getElementById('btn-sound').addEventListener('click', (e) => {
      sfx.enabled = !sfx.enabled;
      e.currentTarget.textContent = sfx.enabled ? '🔊' : '🔇';
    });

    document.getElementById('btn-restart').addEventListener('click', () => {
      this.loadLevel(this.currentLevelIdx);
    });

    document.getElementById('btn-levels').addEventListener('click', () => {
      this._renderLevelModal();
      this.elLevelModal.classList.remove('hidden');
    });

    document.getElementById('btn-close-levels').addEventListener('click', () => {
      this.elLevelModal.classList.add('hidden');
    });

    document.getElementById('btn-end-retry').addEventListener('click', () => {
      this.elEndModal.classList.add('hidden');
      this.loadLevel(this.currentLevelIdx);
    });

    this.btnEndNext.addEventListener('click', () => {
      this.elEndModal.classList.add('hidden');
      const nextIdx = (this.currentLevelIdx + 1) % LEVELS.length;
      this.loadLevel(nextIdx);
    });
  }

  _resizeCanvas() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    this.canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.viewW = rect.width;
    this.viewH = rect.height;
  }

  loadLevel(idx) {
    this.currentLevelIdx = idx;
    const level = LEVELS[idx];
    this.grid = parseGrid(level.art);
    this.claimed = this.grid.map((row) => row.map(() => false));

    this.totalPixels = 0;
    for (const row of this.grid) {
      for (const cell of row) {
        if (cell) this.totalPixels++;
      }
    }
    this.clearedPixels = 0;

    this.lanes = buildBoxLanes(level);
    this.slots = new Array(MAX_SLOTS).fill(null);
    this.ants = [];
    this.particles = [];
    this.deployTimer = 0;
    this.gameState = 'playing';

    this.elTitle.textContent = `Level ${level.id}: ${level.name}`;
    this.elEndModal.classList.add('hidden');
    this._showHint('Tap a front box below to send ants!');
    this._updateProgress();
    this._renderTray();
  }

  _showHint(text) {
    this.elHint.textContent = text;
    this.elHint.classList.remove('hidden');
    clearTimeout(this._hintTimer);
    this._hintTimer = setTimeout(() => {
      this.elHint.classList.add('hidden');
    }, 2800);
  }

  _updateProgress() {
    const pct = this.totalPixels > 0 ? (this.clearedPixels / this.totalPixels) * 100 : 0;
    this.elProgressFill.style.width = `${pct.toFixed(1)}%`;
    this.elProgressText.textContent = `${this.clearedPixels} / ${this.totalPixels}`;
  }

  _getExposedColors() {
    const set = new Set();
    for (let r = 0; r < this.grid.length; r++) {
      for (let c = 0; c < this.grid[r].length; c++) {
        if (this.grid[r][c] && !this.claimed[r][c] && isExposed(this.grid, r, c)) {
          set.add(this.grid[r][c]);
        }
      }
    }
    return set;
  }

  _findNearestExposedPixel(color, originX, originY) {
    const layout = this._getBoardLayout();
    let best = null;
    let bestDist = Infinity;

    for (let r = 0; r < this.grid.length; r++) {
      for (let c = 0; c < this.grid[r].length; c++) {
        if (this.grid[r][c] === color && !this.claimed[r][c] && isExposed(this.grid, r, c)) {
          const px = layout.x + c * layout.cell + layout.cell / 2;
          const py = layout.y + r * layout.cell + layout.cell / 2;
          const d = Math.hypot(px - originX, py - originY);
          if (d < bestDist) {
            bestDist = d;
            best = { r, c, x: px, y: py };
          }
        }
      }
    }
    return best;
  }

  _selectLaneBox(laneIdx) {
    if (this.gameState !== 'playing') return;
    const lane = this.lanes[laneIdx];
    if (!lane || lane.length === 0) return;

    const emptySlotIdx = this.slots.findIndex((s) => s === null);
    if (emptySlotIdx === -1) {
      this._showHint('Active slots full! Wait for ants to finish.');
      return;
    }

    const box = lane.shift();
    box.slotIdx = emptySlotIdx;
    box.laneIdx = laneIdx;
    box.deploying = false;
    this.slots[emptySlotIdx] = box;

    sfx.playSelect();
    this._renderTray();
  }

  _returnSlotBox(slotIdx) {
    if (this.gameState !== 'playing') return;
    const box = this.slots[slotIdx];
    if (!box || box.deploying) return;

    this.slots[slotIdx] = null;
    const targetLane = this.lanes[box.laneIdx ?? 0] || this.lanes[0];
    targetLane.push(box);
    sfx.playSelect();
    this._renderTray();
  }

  _renderTray() {
    const exposedColors = this._getExposedColors();
    const usedSlots = this.slots.filter(Boolean).length;
    this.elSlotsCount.textContent = `(${usedSlots}/${MAX_SLOTS})`;

    // Render active slots
    this.elSlots.innerHTML = '';
    for (let i = 0; i < MAX_SLOTS; i++) {
      const cell = document.createElement('div');
      cell.className = 'slot-cell';
      const box = this.slots[i];
      if (box) {
        const el = this._createBoxElement(box, exposedColors.has(box.color), false);
        if (box.deploying) {
          el.classList.add('active-deploying');
        } else {
          el.classList.add('waiting', 'selectable');
          el.title = 'Click to return box to stream';
          el.addEventListener('click', () => this._returnSlotBox(i));
        }
        cell.appendChild(el);
      }
      this.elSlots.appendChild(cell);
    }

    // Render 4 stream lanes (show up to 2 visible boxes per lane + remaining count)
    this.elStream.innerHTML = '';
    this.lanes.forEach((lane, laneIdx) => {
      const laneEl = document.createElement('div');
      laneEl.className = 'stream-lane';

      if (lane.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'lane-empty';
        empty.textContent = 'Empty';
        laneEl.appendChild(empty);
      } else {
        const visible = lane.slice(0, 2);
        visible.forEach((box, posIdx) => {
          const isFront = posIdx === 0;
          const el = this._createBoxElement(box, exposedColors.has(box.color), isFront);
          if (isFront) {
            el.classList.add('selectable');
            el.addEventListener('click', () => this._selectLaneBox(laneIdx));
          } else {
            el.classList.add('locked');
          }
          laneEl.appendChild(el);
        });

        const countEl = document.createElement('div');
        countEl.className = 'lane-count';
        countEl.textContent = `${lane.length} left`;
        laneEl.appendChild(countEl);
      }

      this.elStream.appendChild(laneEl);
    });
  }

  _createBoxElement(box, hasMatch, showMatchDot) {
    const el = document.createElement('div');
    el.className = 'ant-box';
    el.style.background = PALETTE[box.color].hex;

    const count = document.createElement('div');
    count.className = 'box-count';
    count.textContent = `${box.remaining}`;

    const sub = document.createElement('div');
    sub.className = 'box-sub';
    sub.textContent = box.remaining === 1 ? 'ant' : 'ants';

    el.appendChild(count);
    el.appendChild(sub);

    if (showMatchDot && hasMatch) {
      const dot = document.createElement('span');
      dot.className = 'box-match-dot';
      dot.title = 'Matches exposed pixel!';
      el.appendChild(dot);
    }

    return el;
  }

  _getBoardLayout() {
    const rows = this.grid.length;
    const cols = this.grid[0].length;
    const padX = 28;
    const padY = 24;
    const availW = Math.max(80, (this.viewW || 360) - padX * 2);
    const availH = Math.max(80, (this.viewH || 360) - padY * 2);
    const cell = Math.floor(Math.min(availW / cols, availH / rows));
    const boardW = cell * cols;
    const boardH = cell * rows;
    const x = Math.floor(((this.viewW || 360) - boardW) / 2);
    const y = Math.floor(((this.viewH || 360) - boardH) / 2);
    return { x, y, cell, boardW, boardH, rows, cols };
  }

  _spawnAnt(box, target) {
    const slotFrac = (box.slotIdx + 0.5) / MAX_SLOTS;
    const startX = (this.viewW || 360) * slotFrac;
    const startY = (this.viewH || 360) + 12;

    this.ants.push({
      x: startX,
      y: startY,
      startX,
      startY,
      targetR: target.r,
      targetC: target.c,
      targetX: target.x,
      targetY: target.y,
      color: box.color,
      state: 'to_pixel', // 'to_pixel' | 'returning'
      speed: 250 + Math.random() * 45,
      wiggle: Math.random() * Math.PI * 2,
      angle: -Math.PI / 2,
    });
  }

  _spawnParticles(x, y, hex) {
    for (let i = 0; i < 6; i++) {
      const ang = (Math.PI * 2 * i) / 6 + Math.random() * 0.4;
      const spd = 40 + Math.random() * 70;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.35,
        maxLife: 0.35,
        size: 3 + Math.random() * 3,
        hex,
      });
    }
  }

  _update(dt) {
    if (this.gameState !== 'playing') return;
    const simDt = dt * this.speedMultiplier;

    // 1. Deploy ants from active slots
    this.deployTimer -= simDt;
    if (this.deployTimer <= 0) {
      this.deployTimer = 0.14;
      let trayChanged = false;

      for (let i = 0; i < MAX_SLOTS; i++) {
        const box = this.slots[i];
        if (!box) continue;

        if (box.remaining <= 0) {
          this.slots[i] = null;
          sfx.playBoxDone();
          trayChanged = true;
          continue;
        }

        const slotFrac = (i + 0.5) / MAX_SLOTS;
        const originX = (this.viewW || 360) * slotFrac;
        const originY = this.viewH || 360;
        const target = this._findNearestExposedPixel(box.color, originX, originY);

        if (target) {
          this.claimed[target.r][target.c] = true;
          box.remaining--;
          box.deploying = true;
          this._spawnAnt(box, target);
          trayChanged = true;

          if (box.remaining <= 0) {
            this.slots[i] = null;
            sfx.playBoxDone();
          }
        } else {
          box.deploying = false;
        }
      }

      if (trayChanged) {
        this._renderTray();
      }
    }

    // 2. Move ants
    let pixelClearedThisFrame = false;
    for (let i = this.ants.length - 1; i >= 0; i--) {
      const ant = this.ants[i];
      ant.wiggle += simDt * 24;

      const destX = ant.state === 'to_pixel' ? ant.targetX : ant.startX;
      const destY = ant.state === 'to_pixel' ? ant.targetY : ant.startY + 20;
      const dx = destX - ant.x;
      const dy = destY - ant.y;
      const dist = Math.hypot(dx, dy);

      if (dist > 1) {
        ant.angle = Math.atan2(dy, dx);
      }

      const step = ant.speed * simDt;
      if (dist <= step) {
        ant.x = destX;
        ant.y = destY;
        if (ant.state === 'to_pixel') {
          // Pick up pixel!
          if (this.grid[ant.targetR] && this.grid[ant.targetR][ant.targetC]) {
            this.grid[ant.targetR][ant.targetC] = null;
            this.claimed[ant.targetR][ant.targetC] = false;
            this.clearedPixels++;
            pixelClearedThisFrame = true;
            this._spawnParticles(ant.x, ant.y, PALETTE[ant.color].hex);
            sfx.playPickup();
          }
          ant.state = 'returning';
        } else {
          this.ants.splice(i, 1);
        }
      } else {
        ant.x += (dx / dist) * step;
        ant.y += (dy / dist) * step;
      }
    }

    if (pixelClearedThisFrame) {
      this._updateProgress();
      this._renderTray();
    }

    // 3. Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= simDt;
      p.x += p.vx * simDt;
      p.y += p.vy * simDt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    // 4. Check win / stuck
    if (this.clearedPixels >= this.totalPixels && this.ants.length === 0) {
      this.gameState = 'won';
      const level = LEVELS[this.currentLevelIdx];
      this._saveCleared(level.id);
      sfx.playWin();
      this._showEndModal(
        '🎉',
        'Image Cleared!',
        `Your ants cleared ${level.name}!`,
        true
      );
      return;
    }

    const allSlotsFull = this.slots.every((s) => s !== null);
    if (allSlotsFull && this.ants.length === 0) {
      const exposedColors = this._getExposedColors();
      const anyMatch = this.slots.some((b) => b && exposedColors.has(b.color));
      if (!anyMatch) {
        this.gameState = 'stuck';
        this._showEndModal(
          '🐜',
          'Out of Slots!',
          'No active box matches the exposed pixels. Try again!',
          false
        );
      }
    }
  }

  _showEndModal(emoji, title, subtitle, showNext) {
    this.elEndEmoji.textContent = emoji;
    this.elEndTitle.textContent = title;
    this.elEndSubtitle.textContent = subtitle;
    this.btnEndNext.classList.toggle('hidden', !showNext);
    this.elEndModal.classList.remove('hidden');
  }

  _renderLevelModal() {
    this.elLevelGrid.innerHTML = '';
    LEVELS.forEach((lvl, idx) => {
      const btn = document.createElement('button');
      btn.className = 'level-card';
      if (this.clearedLevels.has(lvl.id)) btn.classList.add('cleared');

      const emoji = document.createElement('span');
      emoji.className = 'level-emoji';
      emoji.textContent = lvl.emoji;

      const meta = document.createElement('div');
      meta.className = 'level-meta';

      const name = document.createElement('span');
      name.className = 'level-name';
      name.textContent = `${lvl.id}. ${lvl.name}`;

      const info = document.createElement('span');
      info.className = 'level-info';
      info.textContent = this.clearedLevels.has(lvl.id) ? 'Cleared ✓' : 'Play';

      meta.appendChild(name);
      meta.appendChild(info);
      btn.appendChild(emoji);
      btn.appendChild(meta);

      btn.addEventListener('click', () => {
        this.elLevelModal.classList.add('hidden');
        this.loadLevel(idx);
      });

      this.elLevelGrid.appendChild(btn);
    });
  }

  _draw() {
    const ctx = this.ctx;
    const w = this.viewW || 360;
    const h = this.viewH || 360;
    ctx.clearRect(0, 0, w, h);

    // Subtle background grid
    const layout = this._getBoardLayout();
    ctx.fillStyle = '#f8f6f1';
    ctx.beginPath();
    ctx.roundRect(layout.x - 10, layout.y - 10, layout.boardW + 20, layout.boardH + 20, 14);
    ctx.fill();

    // Draw pixels
    for (let r = 0; r < layout.rows; r++) {
      for (let c = 0; c < layout.cols; c++) {
        const colorKey = this.grid[r][c];
        if (!colorKey) continue;

        const px = layout.x + c * layout.cell;
        const py = layout.y + r * layout.cell;
        const size = layout.cell - 2;
        const hex = PALETTE[colorKey].hex;
        const exposed = isExposed(this.grid, r, c);

        // Pixel shadow/bevel
        ctx.fillStyle = 'rgba(0,0,0,0.14)';
        ctx.beginPath();
        ctx.roundRect(px + 1, py + 3, size, size, 4);
        ctx.fill();

        // Pixel body
        ctx.fillStyle = hex;
        ctx.beginPath();
        ctx.roundRect(px + 1, py + 1, size, size, 4);
        ctx.fill();

        // Top highlight
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.fillRect(px + 3, py + 2, size - 4, 3);

        // Subtle outer ring for exposed pixels
        if (exposed) {
          ctx.strokeStyle = 'rgba(255,255,255,0.65)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(px + 2, py + 2, size - 2, size - 2, 3);
          ctx.stroke();
        }
      }
    }

    // Draw particles
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.hex;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Draw ants
    for (const ant of this.ants) {
      this._drawAnt(ctx, ant, layout.cell);
    }
  }

  _drawAnt(ctx, ant, cellSize) {
    ctx.save();
    ctx.translate(ant.x, ant.y);
    ctx.rotate(ant.angle);

    // Legs (6 animated legs)
    ctx.strokeStyle = '#231f20';
    ctx.lineWidth = 1.5;
    for (let i = -1; i <= 1; i++) {
      const swing = Math.sin(ant.wiggle + i * 1.4) * 2.4;
      const lx = i * 3.5;
      ctx.beginPath();
      ctx.moveTo(lx, 0);
      ctx.lineTo(lx + swing, -7);
      ctx.moveTo(lx, 0);
      ctx.lineTo(lx - swing, 7);
      ctx.stroke();
    }

    // Abdomen, thorax, head
    ctx.fillStyle = '#231f20';
    ctx.beginPath();
    ctx.ellipse(-5.5, 0, 4.2, 3.2, 0, 0, Math.PI * 2);
    ctx.ellipse(0, 0, 2.8, 2.3, 0, 0, Math.PI * 2);
    ctx.ellipse(4.8, 0, 2.6, 2.4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Antennae
    ctx.beginPath();
    ctx.moveTo(6.5, -1);
    ctx.lineTo(10, -3.5);
    ctx.moveTo(6.5, 1);
    ctx.lineTo(10, 3.5);
    ctx.stroke();

    // Carried pixel cube when returning!
    if (ant.state === 'returning') {
      const cubeSize = Math.max(8, Math.min(14, cellSize * 0.45));
      ctx.fillStyle = PALETTE[ant.color].hex;
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(-cubeSize / 2 - 2, -cubeSize / 2, cubeSize, cubeSize, 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  _loop(now) {
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this._update(dt);
    this._draw();
    requestAnimationFrame((t) => this._loop(t));
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new AntGame();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
});
