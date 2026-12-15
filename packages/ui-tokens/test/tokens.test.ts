import { describe, expect, test } from 'vitest';
import { contrastRatio, toCssVariables, tokens, type ColorToken } from '../src/index.js';

describe('color contrast', () => {
  test.each<[ColorToken, ColorToken]>([
    ['text', 'bg'],
    ['textMuted', 'bg'],
    ['text', 'surface'],
    ['primaryText', 'primary'],
    ['danger', 'bg'],
    ['warning', 'bg'],
    ['success', 'bg'],
    ['text', 'openShift'],
    ['textMuted', 'surface'],
    ['ownShiftText', 'ownShift'],
  ])('%s on %s meets WCAG AA', (fg, bg) => {
    expect(contrastRatio(tokens.color[fg], tokens.color[bg])).toBeGreaterThanOrEqual(4.5);
  });
});

describe('page background contrast', () => {
  test.each([
    ['header text on the glow', tokens.page.onGlow, tokens.page.glow],
    ['header text on the gradient top', tokens.page.onGlow, tokens.page.gradientTop],
    ['muted text on the base', tokens.color.textMuted, tokens.page.base],
    ['muted text on the soft gradient', tokens.color.textMuted, tokens.page.soft],
  ])('%s meets WCAG AA', (_, fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('non-text contrast', () => {
  test.each<[ColorToken, ColorToken]>([
    ['borderStrong', 'bg'],
    ['borderStrong', 'surface'],
  ])('%s on %s meets WCAG 1.4.11 (3:1)', (fg, bg) => {
    expect(contrastRatio(tokens.color[fg], tokens.color[bg])).toBeGreaterThanOrEqual(3);
  });
});

describe('contrastRatio', () => {
  test('black on white is 21', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
  });

  test('identical colors give 1', () => {
    expect(contrastRatio('#FFF', '#ffffff')).toBeCloseTo(1, 5);
  });

  test('#777 on #fff is about 4.48', () => {
    expect(contrastRatio('#777', '#fff')).toBeCloseTo(4.48, 2);
  });

  test.each(['red', '#12', '#12345g', '123456', '#1234567'])('rejects %s', (value) => {
    expect(() => contrastRatio(value, '#fff')).toThrow(`Invalid hex color: ${value}`);
  });
});

describe('toCssVariables', () => {
  test('emits colors, spacing and layout as custom properties', () => {
    const css = toCssVariables();
    expect(css).toContain('--gf-color-primary:#000F47;');
    expect(css).toContain('--gf-color-text-muted:#475467;');
    expect(css).toContain('--gf-space-4:16px;');
    expect(css).toContain('--gf-layout-sidebar-collapsed:64px;');
    expect(css).toContain('--gf-color-text:#101828;');
    expect(css).toContain('--gf-radius-button:12px;');
  });

  test('keeps font weights unitless and strings as-is', () => {
    const css = toCssVariables();
    expect(css).toContain('--gf-font-weight-medium:500;');
    expect(css).toContain('--gf-font-size-md:16px;');
    expect(css).toContain('--gf-font-family:Inter, system-ui, sans-serif;');
    expect(css).toContain('--gf-shadow-sm:0 1px 2px rgba(16, 24, 40, 0.05);');
  });

  test('is a single :root rule', () => {
    const css = toCssVariables();
    expect(css.startsWith(':root{--gf-color-bg:#FFFFFF;')).toBe(true);
    expect(css.endsWith(';}')).toBe(true);
    expect(css).not.toContain('\n');
  });

  test('accepts custom tokens', () => {
    expect(toCssVariables({ a: { fooBar: 3 } })).toBe(':root{--gf-a-foo-bar:3px;}');
  });
});
