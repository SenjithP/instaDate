import { randomInt } from 'node:crypto';

export const DRAW_PROMPT_POOL: readonly string[] = [
  'coffee',
  'sunset',
  'guitar',
  'bicycle',
  'pizza',
  'umbrella',
  'lighthouse',
  'cactus',
  'butterfly',
  'rocket',
  'airplane',
  'rainbow',
  'headphones',
  'candle',
  'balloon',
  'mountain',
  'compass',
  'camera',
  'sailboat',
  'crown',
  'icecream',
  'moon',
  'pineapple',
  'starfish',
  'sunglasses',
  'teapot',
  'volcano',
  'windmill',
  'lantern',
  'guitarist',
  'snowflake',
  'cupcake',
  'telescope',
  'anchor',
  'feather',
  'key',
];

export function selectRandomDrawPrompt(usedPrompts: string[] = []): string {
  const usedSet = new Set(usedPrompts.map((p) => p.trim().toLowerCase()));
  const candidates = DRAW_PROMPT_POOL.filter(
    (w) => !usedSet.has(w.toLowerCase())
  );
  const source = candidates.length > 0 ? candidates : DRAW_PROMPT_POOL;
  return source[randomInt(0, source.length)]!;
}
