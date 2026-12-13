import type { ERROR_CODES, TIER_CODES } from './constants.js';

export type TierCode = (typeof TIER_CODES)[number];

export type ErrorCode = (typeof ERROR_CODES)[number];
