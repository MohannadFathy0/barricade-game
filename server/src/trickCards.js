import crypto from 'crypto';

/**
 * Balanced single-use trick cards for King of the Hill (KOTH) mode.
 * Each card is designed to give roughly ~1-1.5 tempo swing without
 * allowing cheap instant-win snipes on the Center Point (6, 6).
 */
export const TRICK_CARD_DEFS = [
  {
    id: 'double_step',
    name: 'Double Step',
    shortDesc: 'Move twice this turn (2nd step cannot enter Center).',
    needsTarget: null,
  },
  {
    id: 'phase_walk',
    name: 'Phase Walk',
    shortDesc: 'Pass through 1 barricade on this move (cannot enter Center).',
    needsTarget: null,
  },
  {
    id: 'freeze',
    name: 'Freeze',
    shortDesc: 'Pick an opponent to skip their next turn (free action).',
    needsTarget: 'opponent',
  },
  {
    id: 'wall_breaker',
    name: 'Wall Breaker',
    shortDesc: 'Destroy 1 placed barricade (cannot enter Center this turn).',
    needsTarget: 'wall',
  },
  {
    id: 'fortify',
    name: 'Fortify',
    shortDesc: 'Gain +2 barricades immediately (free action).',
    needsTarget: null,
  },
  {
    id: 'diagonal_dash',
    name: 'Diagonal Dash',
    shortDesc: 'Step 1 tile diagonally on this move (cannot enter Center).',
    needsTarget: null,
  },
  {
    id: 'knockback',
    name: 'Knockback',
    shortDesc: 'Push an opponent 1 tile away from the Center (free action).',
    needsTarget: 'opponent',
  },
  {
    id: 'wall_snatch',
    name: 'Wall Snatch',
    shortDesc: 'Steal 1 barricade from an opponent (free action).',
    needsTarget: 'opponent',
  },
  {
    id: 'shield',
    name: 'Aegis Shield',
    shortDesc: 'Gain +1 barricade & block opponent tricks until your next turn.',
    needsTarget: null,
  },
];

export const TRICK_CARD_MAP = Object.fromEntries(
  TRICK_CARD_DEFS.map((card) => [card.id, card])
);

/**
 * Cryptographically shuffled copy of the trick card deck (Fisher-Yates).
 */
export function shuffleDeck() {
  const deck = TRICK_CARD_DEFS.map((card) => ({ ...card }));
  for (let i = deck.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }
  return deck;
}

/**
 * Deals 1 random trick card to each player without duplicates (up to 5 players).
 */
export function dealTrickCards(players) {
  const deck = shuffleDeck();
  return players.map((player, idx) => {
    const card = deck[idx % deck.length];
    return {
      ...player,
      trickCard: {
        id: card.id,
        name: card.name,
        shortDesc: card.shortDesc,
        needsTarget: card.needsTarget,
        used: false,
      },
      skipNextTurn: false,
      shielded: false,
    };
  });
}
