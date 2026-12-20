/**
 * Shared growth color palette tokens.
 * Uses the CSS variables exposed from `tailwind.config.js` (`--color-up`, `--color-down`, etc.)
 * as the single source of truth across charts.
 */
export const SHARED_PALETTE = {
  up: 'var(--color-up, #059669)',
  upLight: 'var(--color-up-light, #34D399)',
  upVivid: 'var(--color-up-vivid, #10B981)',
  down: 'var(--color-down, #E11D48)',
  downLight: 'var(--color-down-light, #FB7185)',
  downVivid: 'var(--color-down-vivid, #F43F5E)',
  new: '#f59e0b',
  flat: '#64748b',
} as const;
