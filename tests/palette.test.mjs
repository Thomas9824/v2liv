import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { loadModule } from './loadModule.mjs';

const { CUSTOM_SURFACES, PALETTES, buildCustomColors, getContrast, parsePaletteChoice } =
  loadModule('palette');
const css = readFileSync(new URL('../src/palettes.css', import.meta.url), 'utf8');

function readPalette(id, mode) {
  for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^}]+)\}/g)) {
    if (!selector.includes(`[data-palette="${id}"]`)) continue;
    if (selector.includes('[data-theme="dark"]') !== (mode === 'dark')) continue;
    return Object.fromEntries([...body.matchAll(/--([a-z-]+): ([^;]+);/g)].map((m) => [m[1], m[2]]));
  }
  throw new Error(`${id} ${mode} introuvable`);
}

const readable = (text, background, name) =>
  assert.ok(
    getContrast(text, background) >= 4.5,
    `${name}: ${text} on ${background} = ${getContrast(text, background).toFixed(2)}`
  );

test('every palette is readable in both modes', () => {
  for (const { id } of PALETTES) {
    for (const mode of ['light', 'dark']) {
      const p = readPalette(id, mode);
      const name = `${id} ${mode}`;
      for (const background of ['canvas', 'surface', 'surface-raised', 'surface-muted']) {
        readable(p.ink, p[background], `${name} ink/${background}`);
        readable(p['ink-soft'], p[background], `${name} ink-soft/${background}`);
        readable(p.muted, p[background], `${name} muted/${background}`);
      }
      readable(p['accent-ink'], p.accent, `${name} accent-ink`);
      readable(p['accent-text'], p['surface-muted'], `${name} accent-text/muted`);
      readable(p['accent-text'], p['surface-raised'], `${name} accent-text/card`);
    }
  }
});

test('any custom colour is readable in both modes', () => {
  for (const hex of ['#000000', '#ffffff', '#000080', '#ffff00', '#ff0000', '#808080', '#00ff00']) {
    for (const surfaces of Object.values(CUSTOM_SURFACES)) {
      const { accent, ink, text } = buildCustomColors(hex, surfaces);
      readable(ink, accent, `${hex} ink`);
      readable(text, surfaces.muted, `${hex} text`);
      assert.ok(getContrast(accent, surfaces.card) >= 1.79, `${hex} visible on ${surfaces.card}`);
    }
  }
});

test('a custom colour that already works is kept as chosen', () => {
  assert.equal(buildCustomColors('#5b2bff', CUSTOM_SURFACES.light).accent, '#5b2bff');
});

test('a broken stored choice falls back to the default', () => {
  for (const stored of [null, '', 'null', '{', '{"id":"inconnu"}', '{"custom":"red"}']) {
    assert.deepEqual(parsePaletteChoice(stored), { id: 'origine', custom: '#5b2bff' }, String(stored));
  }
  assert.deepEqual(parsePaletteChoice('{"id":"volt","custom":"#112233"}'), { id: 'volt', custom: '#112233' });
});
