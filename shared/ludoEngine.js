export const PLAYER_COLORS = [
  { id: 'red', name: 'Crimson Red', hex: '#b91c1c', light: '#ef4444', dark: '#7f1d1d' },
  { id: 'blue', name: 'Royal Indigo', hex: '#131696', light: '#4f46e5', dark: '#0a0c54' },
  { id: 'green', name: 'Forest Lime', hex: '#4d7c0f', light: '#84cc16', dark: '#365314' },
  { id: 'gold', name: 'Burnished Gold', hex: '#ca8a04', light: '#eab308', dark: '#713f12' },
  { id: 'purple', name: 'Deep Orchid', hex: '#86198f', light: '#c026d3', dark: '#4a044e' },
  { id: 'orange', name: 'Burnt Orange', hex: '#c2410c', light: '#f97316', dark: '#7c2d12' },
  { id: 'cyan', name: 'Ocean Teal', hex: '#0e7490', light: '#06b6d4', dark: '#164e63' },
  { id: 'pink', name: 'Berry Rose', hex: '#be185d', light: '#ec4899', dark: '#831843' },
];

// Classic 15x15 4-arm Ludo track coordinates (x, z) in grid units (-7..+7)
// Clockwise order starting from Red's arm (left-top inward -> going right)
const CLASSIC_TRACK_COORDS = [
  // Arm 0 (Red - Top-Left, moving right along z=-1 from x=-6 to x=-1, then up)
  [-6, -1], [-5, -1], [-4, -1], [-3, -1], [-2, -1],
  [-1, -2], [-1, -3], [-1, -4], [-1, -5], [-1, -6], [-1, -7],
  [0, -7],
  // Arm 1 (Blue - Top-Right, moving down along x=1)
  [1, -7], [1, -6], [1, -5], [1, -4], [1, -3], [1, -2],
  [2, -1], [3, -1], [4, -1], [5, -1], [6, -1], [7, -1],
  [7, 0],
  // Arm 2 (Yellow/Gold - Bottom-Right, moving left along z=1)
  [7, 1], [6, 1], [5, 1], [4, 1], [3, 1], [2, 1],
  [1, 2], [1, 3], [1, 4], [1, 5], [1, 6], [1, 7],
  [0, 7],
  // Arm 3 (Green - Bottom-Left, moving up along x=-1)
  [-1, 7], [-1, 6], [-1, 5], [-1, 4], [-1, 3], [-1, 2],
  [-2, 1], [-3, 1], [-4, 1], [-5, 1], [-6, 1], [-7, 1],
  [-7, 0],
  [-7, -1],
];

// Wait: let's verify CLASSIC_TRACK_COORDS length = 52 and start indices!
// Index 0: [-6, -1] (Red start! Red yard is Top-Left: x in [-7..-2], z in [-7..-2])
// Red's home entrance is [-7, 0] (index 50)!
// Let's check: from index 0 ([-6,-1]), +50 steps = index 50 ([-7, 0])!
// Wait: [-7, 0] is index 50, then index 51 is [-7, -1], then index 0 is [-6, -1].
// Yes! 0..50 = 51 tiles (relativeStep 0..50), then relativeStep 51..55 = [-6,0]..[-2,0], relativeStep 56 = [-1,0] (Home)!
// Let's check Arm 1 (Blue, Top-Right yard x in [2..7], z in [-7..-2]):
// Index 13: [1, -6] (Blue start!), +50 steps = index 11 ([0, -7])! Then home column [0,-6]..[0,-2], home [0,-1].
// Let's check Arm 2 (Gold, Bottom-Right yard x in [2..7], z in [2..7]):
// Index 26: [6, 1] (Gold start!), +50 steps = index 24 ([7, 0])! Then home column [6,0]..[2,0], home [1,0].
// Let's check Arm 3 (Green, Bottom-Left yard x in [-7..-2], z in [2..7]):
// Index 39: [-1, 6] (Green start!), +50 steps = index 37 ([0, 7])! Then home column [0,6]..[0,2], home [0,1].
// Safe tiles on 4-arm classic: 0, 8, 13, 21, 26, 34, 39, 47.

export function getBoardGeometry(armCount) {
  if (armCount <= 4) {
    const scale = 1.0;
    const track = CLASSIC_TRACK_COORDS.map(([x, z]) => ({ x: x * scale, z: z * scale }));
    const armConfigs = [
      {
        startTile: 0,
        homeColumn: [[-6, 0], [-5, 0], [-4, 0], [-3, 0], [-2, 0]].map(([x, z]) => ({ x, z })),
        homeGoal: { x: -1.1, z: 0 },
        yardCenter: { x: -4.5, z: -4.5 },
        yardSlots: [[-5.4, -5.4], [-3.6, -5.4], [-5.4, -3.6], [-3.6, -3.6]].map(([x, z]) => ({ x, z })),
      },
      {
        startTile: 13,
        homeColumn: [[0, -6], [0, -5], [0, -4], [0, -3], [0, -2]].map(([x, z]) => ({ x, z })),
        homeGoal: { x: 0, z: -1.1 },
        yardCenter: { x: 4.5, z: -4.5 },
        yardSlots: [[3.6, -5.4], [5.4, -5.4], [3.6, -3.6], [5.4, -3.6]].map(([x, z]) => ({ x, z })),
      },
      {
        startTile: 26,
        homeColumn: [[6, 0], [5, 0], [4, 0], [3, 0], [2, 0]].map(([x, z]) => ({ x, z })),
        homeGoal: { x: 1.1, z: 0 },
        yardCenter: { x: 4.5, z: 4.5 },
        yardSlots: [[3.6, 3.6], [5.4, 3.6], [3.6, 5.4], [5.4, 5.4]].map(([x, z]) => ({ x, z })),
      },
      {
        startTile: 39,
        homeColumn: [[0, 6], [0, 5], [0, 4], [0, 3], [0, 2]].map(([x, z]) => ({ x, z })),
        homeGoal: { x: 0, z: 1.1 },
        yardCenter: { x: -4.5, z: 4.5 },
        yardSlots: [[-5.4, 3.6], [-3.6, 3.6], [-5.4, 5.4], [-3.6, 5.4]].map(([x, z]) => ({ x, z })),
      },
    ];

    return {
      armCount: 4,
      trackLength: 52,
      homeColumnLength: 5,
      maxRelativeStep: 56,
      enterHomeStep: 51,
      safeTiles: [0, 8, 13, 21, 26, 34, 39, 47],
      starTiles: [8, 21, 34, 47],
      track,
      arms: armConfigs,
      boardRadius: 7.8,
    };
  }

  // N-arm Polygon Star Board (5=Pentagon, 6=Hexagon, 7=Heptagon, 8=Octagon)
  // Always 13 track tiles per arm and 5 home-column tiles per arm
  const N = Math.max(5, Math.min(8, armCount));
  const angleStep = (2 * Math.PI) / N;
  const innerRingR = 3.8 + (N - 5) * 0.46;
  const radialSteps = [0, 0.75, 1.5, 2.25, 3.0].map((d) => innerRingR + d);
  const laneOffset = 0.72;

  const track = [];
  const arms = [];
  const safeTiles = [];
  const starTiles = [];

  for (let k = 0; k < N; k++) {
    const theta = k * angleStep - Math.PI / 2;
    const ux = Math.cos(theta);
    const uz = Math.sin(theta);
    const px = -Math.sin(theta);
    const pz = Math.cos(theta);

    // 5 outward tiles (-laneOffset)
    for (let i = 0; i < 5; i++) {
      track.push({
        x: ux * radialSteps[i] - px * laneOffset,
        z: uz * radialSteps[i] - pz * laneOffset,
      });
    }
    // 1 tip tile (0 offset)
    track.push({
      x: ux * radialSteps[4],
      z: uz * radialSteps[4],
    });
    // 5 inward tiles (+laneOffset)
    for (let i = 4; i >= 0; i--) {
      track.push({
        x: ux * radialSteps[i] + px * laneOffset,
        z: uz * radialSteps[i] + pz * laneOffset,
      });
    }
    // 2 evenly-spaced polygon ring tiles connecting arm k to arm k+1
    const ring1Theta = theta + angleStep * 0.4;
    const ring2Theta = theta + angleStep * 0.6;
    track.push({
      x: Math.cos(ring1Theta) * innerRingR,
      z: Math.sin(ring1Theta) * innerRingR,
    });
    track.push({
      x: Math.cos(ring2Theta) * innerRingR,
      z: Math.sin(ring2Theta) * innerRingR,
    });

    const startTile = k * 13 + 7;
    const starTile = k * 13 + 2;
    safeTiles.push(startTile, starTile);
    starTiles.push(starTile);

    const homeColumn = [
      radialSteps[3],
      radialSteps[2],
      radialSteps[1],
      radialSteps[0],
      innerRingR - 0.75,
    ].map((r) => ({
      x: ux * r,
      z: uz * r,
    }));

    const goalR = 1.75 + (N - 5) * 0.16;
    const homeGoal = {
      x: ux * goalR,
      z: uz * goalR,
    };

    const yardTheta = theta + angleStep / 2;
    const yardR = radialSteps[4] + 0.25;
    const yardCenter = {
      x: Math.cos(yardTheta) * yardR,
      z: Math.sin(yardTheta) * yardR,
    };
    const yux = Math.cos(yardTheta);
    const yuz = Math.sin(yardTheta);
    const ypx = -Math.sin(yardTheta);
    const ypz = Math.cos(yardTheta);
    const d = 0.5;
    const yardSlots = [
      { x: yardCenter.x - yux * d - ypx * d, z: yardCenter.z - yuz * d - ypz * d },
      { x: yardCenter.x - yux * d + ypx * d, z: yardCenter.z - yuz * d + ypz * d },
      { x: yardCenter.x + yux * d - ypx * d, z: yardCenter.z + yuz * d - ypz * d },
      { x: yardCenter.x + yux * d + ypx * d, z: yardCenter.z + yuz * d + ypz * d },
    ];

    arms.push({
      startTile,
      homeColumn,
      homeGoal,
      yardCenter,
      yardSlots,
    });
  }

  return {
    armCount: N,
    trackLength: N * 13,
    homeColumnLength: 5,
    maxRelativeStep: N * 13 + 4,
    enterHomeStep: N * 13 - 1,
    safeTiles,
    starTiles,
    track,
    arms,
    boardRadius: radialSteps[4] + 2.8,
  };
}

/**
 * Assigns arm indices around the board for N players (2..8).
 * For 5..8 players, armCount === playerCount (5-arm, 6-arm, 7-arm, 8-arm).
 */
export function getArmIndicesForPlayerCount(playerCount) {
  if (playerCount === 2) return [0, 2]; // Opposite corners on 4-arm board
  if (playerCount === 3) return [0, 1, 2];
  if (playerCount === 4) return [0, 1, 2, 3];
  return Array.from({ length: Math.min(8, playerCount) }, (_, i) => i);
}

export function createInitialGameState(playersInput) {
  const armIndices = getArmIndicesForPlayerCount(playersInput.length);
  const geometry = getBoardGeometry(playersInput.length);
  const N = playersInput.length;

  // Assign arms so teamed players strictly sit opposite (cross-adjacent: arm s & arm s + N/2)
  const assignedArms = new Array(N).fill(null);
  if (N > 2 && N % 2 === 0 && playersInput.some((p) => p.teamId)) {
    const half = N / 2;
    const usedPairIndices = new Set();
    const teamGroups = new Map();

    playersInput.forEach((p, idx) => {
      if (p.teamId) {
        if (!teamGroups.has(p.teamId)) teamGroups.set(p.teamId, []);
        teamGroups.get(p.teamId).push(idx);
      }
    });

    // Place each 2-player team at opposite arms (s and s + N/2)
    for (const memberIndices of teamGroups.values()) {
      if (memberIndices.length === 2) {
        for (let s = 0; s < half; s++) {
          if (!usedPairIndices.has(s)) {
            usedPairIndices.add(s);
            assignedArms[memberIndices[0]] = armIndices[s];
            assignedArms[memberIndices[1]] = armIndices[s + half];
            break;
          }
        }
      }
    }

    // Fill remaining solo / unpaired players into leftover arms
    const takenArms = new Set(assignedArms.filter((a) => a !== null));
    const freeArms = armIndices.filter((a) => !takenArms.has(a));
    let freePtr = 0;
    for (let i = 0; i < N; i++) {
      if (assignedArms[i] === null) {
        assignedArms[i] = freeArms[freePtr++];
      }
    }
  } else {
    for (let i = 0; i < N; i++) {
      assignedArms[i] = armIndices[i];
    }
  }

  const players = playersInput
    .map((p, idx) => {
      const colorObj = PLAYER_COLORS.find((c) => c.id === p.colorId) || PLAYER_COLORS[idx % PLAYER_COLORS.length];
      return {
        id: p.id,
        name: p.name,
        colorId: colorObj.id,
        colorHex: colorObj.hex,
        isAI: Boolean(p.isAI),
        aiDifficulty: p.aiDifficulty || 'easy',
        teamId: p.teamId || null,
        armIndex: assignedArms[idx],
        tokens: [-1, -1, -1, -1], // -1 = yard, 0..enterHomeStep-1 = main track, enterHomeStep..max-1 = home col, max = finished
        finishedCount: 0,
        rollsWithoutSix: 0,
        rank: null,
        cheers: 0,
      };
    })
    .sort((a, b) => a.armIndex - b.armIndex);

  return {
    armCount: geometry.armCount,
    players,
    currentPlayerIndex: 0,
    phase: 'ROLL', // 'ROLL' | 'MOVE' | 'GAME_OVER'
    diceValue: null,
    consecutiveSixes: 0,
    validTokenIndices: [],
    winnerIds: [],
    turnCount: 1,
    lastEvent: 'Game started! Roll the dice.',
  };
}

export function getAbsoluteTrackTile(player, relativeStep, geometry) {
  if (relativeStep < 0 || relativeStep >= geometry.enterHomeStep) return null;
  const start = geometry.arms[player.armIndex].startTile;
  return (start + relativeStep) % geometry.trackLength;
}

export function getValidTokenIndices(state, playerIndex, diceValue) {
  const geometry = getBoardGeometry(state.players.length);
  const player = state.players[playerIndex];
  if (!player) return [];
  const valid = [];

  for (let i = 0; i < 4; i++) {
    const step = player.tokens[i];
    if (step === geometry.maxRelativeStep) continue; // Already home
    if (step === -1) {
      if (diceValue === 6) valid.push(i);
    } else if (step + diceValue <= geometry.maxRelativeStep) {
      valid.push(i);
    }
  }
  return valid;
}

export function applyRollDice(state, forcedValue = null) {
  if (state.phase !== 'ROLL') return { state, rolled: null, autoPass: false };

  const players = state.players.map((p) => ({ ...p, tokens: [...p.tokens] }));
  const currentPlayer = players[state.currentPlayerIndex];
  const allInYard = currentPlayer.tokens.every((t) => t === -1);

  let diceValue = forcedValue;
  if (diceValue === null || diceValue === undefined) {
    if (allInYard && (currentPlayer.rollsWithoutSix || 0) >= 6) {
      // Fair-dice guarantee so no player stays stuck in the yard for minutes
      diceValue = 6;
    } else if (allInYard && (currentPlayer.rollsWithoutSix || 0) >= 4 && Math.random() < 0.45) {
      diceValue = 6;
    } else {
      diceValue = Math.floor(Math.random() * 6) + 1;
    }
  }

  if (diceValue === 6 || !allInYard) {
    currentPlayer.rollsWithoutSix = 0;
  } else {
    currentPlayer.rollsWithoutSix = (currentPlayer.rollsWithoutSix || 0) + 1;
  }

  // Three consecutive 6s forfeits turn
  if (diceValue === 6 && state.consecutiveSixes >= 2) {
    const nextIdx = findNextActivePlayerIndex({ ...state, players }, state.currentPlayerIndex);
    const nextState = {
      ...state,
      players,
      diceValue,
      consecutiveSixes: 0,
      validTokenIndices: [],
      currentPlayerIndex: nextIdx,
      phase: 'ROLL',
      turnCount: state.turnCount + 1,
      lastEvent: `${currentPlayer.name} rolled three 6s! Turn forfeited.`,
    };
    return { state: nextState, rolled: diceValue, autoPass: true };
  }

  const validTokenIndices = getValidTokenIndices({ ...state, players }, state.currentPlayerIndex, diceValue);
  if (validTokenIndices.length === 0) {
    const nextIdx = findNextActivePlayerIndex({ ...state, players }, state.currentPlayerIndex);
    const nextState = {
      ...state,
      players,
      diceValue,
      consecutiveSixes: 0,
      validTokenIndices: [],
      currentPlayerIndex: nextIdx,
      phase: 'ROLL',
      turnCount: state.turnCount + 1,
      lastEvent: `${currentPlayer.name} rolled ${diceValue} - no valid moves.`,
    };
    return { state: nextState, rolled: diceValue, autoPass: true };
  }

  const nextState = {
    ...state,
    players,
    diceValue,
    validTokenIndices,
    phase: 'MOVE',
    lastEvent: `${currentPlayer.name} rolled ${diceValue}! Choose a token.`,
  };
  return { state: nextState, rolled: diceValue, autoPass: false };
}

export function applyMoveToken(state, tokenIndex) {
  if (state.phase !== 'MOVE') return { state, captured: [], reachedHome: false, bonusTurn: false };
  if (!state.validTokenIndices.includes(tokenIndex)) {
    return { state, captured: [], reachedHome: false, bonusTurn: false };
  }

  const geometry = getBoardGeometry(state.players.length);
  const players = state.players.map((p) => ({ ...p, tokens: [...p.tokens] }));
  const player = players[state.currentPlayerIndex];
  const oldStep = player.tokens[tokenIndex];
  const newStep = oldStep === -1 ? 0 : oldStep + state.diceValue;
  player.tokens[tokenIndex] = newStep;

  let reachedHome = false;
  if (newStep === geometry.maxRelativeStep) {
    reachedHome = true;
    player.finishedCount += 1;
  }

  // Check captures on main track
  const captured = [];
  const absTile = getAbsoluteTrackTile(player, newStep, geometry);
  if (absTile !== null && !geometry.safeTiles.includes(absTile)) {
    for (let pIdx = 0; pIdx < players.length; pIdx++) {
      if (pIdx === state.currentPlayerIndex) continue;
      const opponent = players[pIdx];
      // Universal Ludo team rule: teammates cannot capture each other
      if (player.teamId && opponent.teamId && player.teamId === opponent.teamId) continue;
      for (let tIdx = 0; tIdx < 4; tIdx++) {
        const oppStep = opponent.tokens[tIdx];
        const oppAbs = getAbsoluteTrackTile(opponent, oppStep, geometry);
        if (oppAbs === absTile) {
          opponent.tokens[tIdx] = -1;
          captured.push({ playerId: opponent.id, playerName: opponent.name, tokenIndex: tIdx });
        }
      }
    }
  }

  const winnerIds = [...state.winnerIds];
  if (player.finishedCount === 4 && !winnerIds.includes(player.id)) {
    winnerIds.push(player.id);
    player.rank = winnerIds.length;
  }

  // Check if game is over (all but 1 finished, or in Team-Up mode all remaining players belong to 1 losing team)
  const activeRemaining = players.filter((p) => p.finishedCount < 4);
  const allRemainingSameTeam =
    activeRemaining.length > 1 &&
    activeRemaining.every((p) => p.teamId && p.teamId === activeRemaining[0].teamId);

  if (activeRemaining.length <= 1 || allRemainingSameTeam) {
    activeRemaining.forEach((rem) => {
      if (!winnerIds.includes(rem.id)) {
        winnerIds.push(rem.id);
        rem.rank = winnerIds.length;
      }
    });
    return {
      state: {
        ...state,
        players,
        winnerIds,
        validTokenIndices: [],
        phase: 'GAME_OVER',
        lastEvent: `${player.name} finished! Match complete.`,
      },
      captured,
      reachedHome,
      bonusTurn: false,
    };
  }

  const rolledSix = state.diceValue === 6;
  const bonusTurn = (rolledSix || captured.length > 0 || reachedHome) && player.finishedCount < 4;
  const nextPlayerIndex = bonusTurn
    ? state.currentPlayerIndex
    : findNextActivePlayerIndex({ ...state, players }, state.currentPlayerIndex);

  let eventMsg = `${player.name} moved token.`;
  if (oldStep === -1) eventMsg = `${player.name} deployed a token!`;
  if (captured.length > 0) eventMsg = `${player.name} captured ${captured.map((c) => c.playerName).join(', ')}!`;
  else if (reachedHome) eventMsg = `${player.name} brought a token Home!`;
  else if (rolledSix) eventMsg = `${player.name} rolled 6 - bonus roll!`;

  return {
    state: {
      ...state,
      players,
      winnerIds,
      currentPlayerIndex: nextPlayerIndex,
      phase: 'ROLL',
      diceValue: null,
      consecutiveSixes: rolledSix && bonusTurn ? state.consecutiveSixes + 1 : 0,
      validTokenIndices: [],
      turnCount: bonusTurn ? state.turnCount : state.turnCount + 1,
      lastEvent: eventMsg,
    },
    captured,
    reachedHome,
    bonusTurn,
  };
}

function findNextActivePlayerIndex(state, fromIndex) {
  const count = state.players.length;
  for (let offset = 1; offset <= count; offset++) {
    const idx = (fromIndex + offset) % count;
    if (state.players[idx].finishedCount < 4) return idx;
  }
  return fromIndex;
}

/**
 * AI Decision Maker (2 difficulty levels: 'easy' | 'hard')
 */
export function chooseAIToken(state) {
  const valid = state.validTokenIndices;
  if (!valid || valid.length === 0) return null;
  if (valid.length === 1) return valid[0];

  const player = state.players[state.currentPlayerIndex];
  const difficulty = player.aiDifficulty || 'easy';
  const geometry = getBoardGeometry(state.players.length);

  if (difficulty === 'easy') {
    // Easy: slight preference to deploy from yard, otherwise random
    const deploy = valid.find((t) => player.tokens[t] === -1);
    if (deploy !== undefined && Math.random() < 0.7) return deploy;
    return valid[Math.floor(Math.random() * valid.length)];
  }

  // Hard: Tactical heuristic scoring
  let bestToken = valid[0];
  let bestScore = -Infinity;

  for (const tIdx of valid) {
    let score = 0;
    const oldStep = player.tokens[tIdx];
    const newStep = oldStep === -1 ? 0 : oldStep + state.diceValue;

    // 1. Reaching Home is highest priority
    if (newStep === geometry.maxRelativeStep) score += 120;

    // 2. Entering safe Home Column
    if (oldStep < geometry.enterHomeStep && newStep >= geometry.enterHomeStep) score += 75;

    // 3. Deploying from yard
    if (oldStep === -1) score += 65;

    // 4. Capturing an opponent token
    const newAbs = getAbsoluteTrackTile(player, newStep, geometry);
    if (newAbs !== null && !geometry.safeTiles.includes(newAbs)) {
      for (let pIdx = 0; pIdx < state.players.length; pIdx++) {
        if (pIdx === state.currentPlayerIndex) continue;
        const opp = state.players[pIdx];
        if (player.teamId && opp.teamId && player.teamId === opp.teamId) continue;
        for (let ot = 0; ot < 4; ot++) {
          if (getAbsoluteTrackTile(opp, opp.tokens[ot], geometry) === newAbs) {
            score += 105;
          }
        }
      }
    }

    // 5. Landing on a safe tile
    if (newAbs !== null && geometry.safeTiles.includes(newAbs)) score += 35;

    // 6. Leaving a safe tile when an opponent is behind within 6 steps
    const oldAbs = getAbsoluteTrackTile(player, oldStep, geometry);
    const wasSafe = oldAbs !== null && geometry.safeTiles.includes(oldAbs);
    const isSafe = newAbs !== null && geometry.safeTiles.includes(newAbs);
    if (wasSafe && !isSafe) score -= 18;

    // 7. Escaping danger (if opponent is 1..6 tiles behind oldAbs)
    if (oldAbs !== null && !wasSafe) {
      for (let pIdx = 0; pIdx < state.players.length; pIdx++) {
        if (pIdx === state.currentPlayerIndex) continue;
        const opp = state.players[pIdx];
        for (let ot = 0; ot < 4; ot++) {
          const oppAbs = getAbsoluteTrackTile(opp, opp.tokens[ot], geometry);
          if (oppAbs !== null) {
            const dist = (oldAbs - oppAbs + geometry.trackLength) % geometry.trackLength;
            if (dist >= 1 && dist <= 6) score += 32;
          }
        }
      }
    }

    // 8. Prefer advancing further tokens slightly
    score += newStep * 0.25;

    if (score > bestScore) {
      bestScore = score;
      bestToken = tIdx;
    }
  }

  return bestToken;
}
