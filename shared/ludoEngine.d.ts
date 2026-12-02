export interface PlayerColor {
  id: string;
  name: string;
  hex: string;
  light: string;
  dark: string;
}

export declare const PLAYER_COLORS: PlayerColor[];

export interface Point2D {
  x: number;
  z: number;
}

export interface ArmConfig {
  startTile: number;
  homeColumn: Point2D[];
  homeGoal: Point2D;
  yardCenter: Point2D;
  yardSlots: Point2D[];
}

export interface BoardGeometry {
  armCount: number;
  trackLength: number;
  homeColumnLength: number;
  maxRelativeStep: number;
  enterHomeStep: number;
  safeTiles: number[];
  starTiles: number[];
  track: Point2D[];
  arms: ArmConfig[];
  boardRadius: number;
}

export interface PlayerInput {
  id: string;
  name: string;
  colorId: string;
  isAI?: boolean;
  aiDifficulty?: 'easy' | 'hard';
  teamId?: string | null;
}

export interface PlayerState {
  id: string;
  name: string;
  colorId: string;
  colorHex: string;
  isAI: boolean;
  aiDifficulty: 'easy' | 'hard';
  teamId?: string | null;
  armIndex: number;
  tokens: number[];
  finishedCount: number;
  rollsWithoutSix?: number;
  rank: number | null;
  cheers: number;
}

export interface GameState {
  armCount: number;
  players: PlayerState[];
  currentPlayerIndex: number;
  phase: 'ROLL' | 'MOVE' | 'GAME_OVER';
  diceValue: number | null;
  consecutiveSixes: number;
  validTokenIndices: number[];
  winnerIds: string[];
  turnCount: number;
  lastEvent: string;
}

export declare function getBoardGeometry(armCount: number): BoardGeometry;
export declare function getArmIndicesForPlayerCount(playerCount: number): number[];
export declare function createInitialGameState(playersInput: PlayerInput[]): GameState;
export declare function getAbsoluteTrackTile(player: PlayerState, relativeStep: number, geometry: BoardGeometry): number | null;
export declare function getValidTokenIndices(state: GameState, playerIndex: number, diceValue: number): number[];
export declare function applyRollDice(state: GameState, forcedValue?: number | null): { state: GameState; rolled: number | null; autoPass: boolean };
export declare function applyMoveToken(state: GameState, tokenIndex: number): {
  state: GameState;
  captured: Array<{ playerId: string; playerName: string; tokenIndex: number }>;
  reachedHome: boolean;
  bonusTurn: boolean;
};
export declare function chooseAIToken(state: GameState): number | null;
