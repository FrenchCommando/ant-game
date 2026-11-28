export const PALETTE = {
  R: { name: 'Red', hex: '#ef476f' },
  O: { name: 'Orange', hex: '#ff8c42' },
  Y: { name: 'Yellow', hex: '#ffd166' },
  G: { name: 'Green', hex: '#06d6a0' },
  B: { name: 'Blue', hex: '#118ab2' },
  P: { name: 'Purple', hex: '#8338ec' },
  W: { name: 'Cream', hex: '#e9d8a6' },
  K: { name: 'Charcoal', hex: '#3d3a4b' },
};

export const LEVELS = [
  {
    id: 1,
    name: 'Pixel Heart',
    emoji: '❤️',
    boxMax: 5,
    art: [
      '..RR...OO..',
      '.RRRR.OOOO.',
      'RRWWRROYYOO',
      'RRWRRROYYYO',
      'RRRRROOOOOO',
      '.RRRROOOOO.',
      '..RRROOYY..',
      '...RROYY...',
      '....ROY....',
      '.....R.....',
    ],
  },
  {
    id: 2,
    name: 'Rubber Duck',
    emoji: '🐥',
    boxMax: 8,
    art: [
      '....YYYY....',
      '...YYYYYY...',
      '..YYKYYYYO..',
      '..YYYYYYOOO.',
      '...YYYYYY...',
      '.YYYYYYYYY..',
      'YYYYWWYYYYY.',
      'YYYYWWWYYYY.',
      '.YYYYYYYYY..',
      '..BBBBBBB...',
      '.BBBBBBBBB..',
    ],
  },
  {
    id: 3,
    name: 'Magic Mushroom',
    emoji: '🍄',
    boxMax: 8,
    art: [
      '....RRRR....',
      '..RRWRRWRR..',
      '.RRWWRRWWRR.',
      'RRRRRRRRRRRR',
      'RRWRRRRRRWRR',
      'RRRRRRRRRRRR',
      '...WWWWWW...',
      '...WKKKKW...',
      '...WWWWWW...',
      '..GGWWWWGG..',
      '.GGGGGGGGGG.',
    ],
  },
  {
    id: 4,
    name: 'Space Invader',
    emoji: '👾',
    boxMax: 8,
    art: [
      '..P......P..',
      '...P....P...',
      '..PPPPPPPP..',
      '.PPGPPPPGPP.',
      'PPPPPPPPPPPP',
      'P.PPPPPPPP.P',
      'P.P......P.P',
      '...PP..PP...',
      '..BBBBBBBB..',
      '.BB..BB..BB.',
    ],
  },
  {
    id: 5,
    name: 'Retro Rocket',
    emoji: '🚀',
    boxMax: 10,
    art: [
      '.....RR.....',
      '....RRRR....',
      '....WWWW....',
      '...WWBBWW...',
      '...WWBBWW...',
      '...WWWWWW...',
      '..RWWWWWW R.'.replace(' ', ''),
      '.RRWWWWWWWR.',
      '.RR.WWWW.RR.',
      '....OOOO....',
      '...OOYYOO...',
      '....YYYY....',
    ],
  },
  {
    id: 6,
    name: 'Desert Cactus',
    emoji: '🌵',
    boxMax: 10,
    art: [
      '.....GG.....',
      '.GG..GG..GG.',
      '.GG..GG..GG.',
      '.GG.GGGG.GG.',
      '.GGGGGGGGGG.',
      '..GGGGGGGG..',
      '.....GG.....',
      '....GGGG....',
      '...OOOOOO...',
      '...OOOOOO...',
      '..KKKKKKKK..',
    ],
  },
];

/**
 * Parse a level's ASCII art into a 2D grid of color keys (or null).
 */
export function parseGrid(art) {
  return art.map((row) =>
    row.split('').map((ch) => (ch === '.' || !PALETTE[ch] ? null : ch))
  );
}

/**
 * Check if cell (r, c) is exposed (orthogonally adjacent to empty space or board edge).
 */
export function isExposed(grid, r, c) {
  if (!grid[r] || !grid[r][c]) return false;
  const rows = grid.length;
  const cols = grid[0].length;
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];
  for (const [dr, dc] of dirs) {
    const nr = r + dr;
    const nc = c + dc;
    if (nr < 0 || nr >= rows || nc < 0 || nc >= cols || grid[nr][nc] === null) {
      return true;
    }
  }
  return false;
}

/**
 * Generate 4 stream lanes of colored ant boxes whose counts sum to the exact
 * number of pixels per color, ordered in a solvable outside-in progression.
 */
export function buildBoxLanes(level) {
  const grid = parseGrid(level.art);
  const sim = grid.map((r) => [...r]);
  const peelColors = [];

  // Simulate peeling exposed pixels layer by layer to get a natural solve order
  let safety = 0;
  while (safety++ < 500) {
    const exposed = [];
    for (let r = 0; r < sim.length; r++) {
      for (let c = 0; c < sim[r].length; c++) {
        if (sim[r][c] && isExposed(sim, r, c)) {
          exposed.push({ r, c, color: sim[r][c] });
        }
      }
    }
    if (exposed.length === 0) break;
    for (const cell of exposed) {
      peelColors.push(cell.color);
      sim[cell.r][cell.c] = null;
    }
  }

  // Group peelColors into boxes of size up to level.boxMax, preserving rough order
  const boxes = [];
  const pendingByColor = {};

  const flushColor = (color, size) => {
    boxes.push({
      id: `box-${boxes.length}-${color}`,
      color,
      total: size,
      remaining: size,
    });
  };

  for (const color of peelColors) {
    pendingByColor[color] = (pendingByColor[color] || 0) + 1;
    if (pendingByColor[color] >= level.boxMax) {
      flushColor(color, pendingByColor[color]);
      pendingByColor[color] = 0;
    }
  }

  for (const [color, count] of Object.entries(pendingByColor)) {
    if (count > 0) {
      flushColor(color, count);
    }
  }

  // Lightly shuffle within small windows of 4 so lanes have variety without locking
  for (let i = 0; i < boxes.length; i += 4) {
    const end = Math.min(i + 4, boxes.length);
    for (let j = end - 1; j > i; j--) {
      const k = i + Math.floor(Math.random() * (j - i + 1));
      [boxes[j], boxes[k]] = [boxes[k], boxes[j]];
    }
  }

  // Distribute into 4 lanes (index 0 is front of lane)
  const lanes = [[], [], [], []];
  boxes.forEach((box, idx) => {
    lanes[idx % 4].push(box);
  });

  return lanes;
}
