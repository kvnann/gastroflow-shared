import { tokens } from './tokens.js';

/** Nested token tree whose leaves are numbers (pixels) or strings. */
export interface TokenTree {
  readonly [key: string]: string | number | TokenTree;
}

function kebab(key: string): string {
  return key.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`);
}

function declarations(tree: TokenTree, path: readonly string[]): string[] {
  return Object.entries(tree).flatMap(([key, value]) => {
    const next = [...path, kebab(key)];
    if (typeof value === 'object') return declarations(value, next);
    const name = `--gf-${next.join('-')}`;
    // Font weights are unitless in CSS; every other number is a pixel length.
    const unitless = next[0] === 'font' && next[1] === 'weight';
    const rendered = typeof value === 'number' && !unitless ? `${String(value)}px` : String(value);
    return [`${name}:${rendered};`];
  });
}

/**
 * Renders tokens as a single `:root{...}` rule of `--gf-*` custom properties.
 *
 * @param t - Token tree to render, defaults to the shared tokens.
 */
export function toCssVariables(t: TokenTree = tokens): string {
  return `:root{${declarations(t, []).join('')}}`;
}
