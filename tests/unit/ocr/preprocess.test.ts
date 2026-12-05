import { describe, expect, it } from 'vitest';
import { adaptiveThreshold, grayToRgba, scaleFor, toGray } from '../../../src/ocr/preprocess.ts';

describe('preprocesado de imagen', () => {
  it('escala: limita a 2200 px y amplía fotos pequeñas solo en modo bin', () => {
    expect(scaleFor(4400, 3000, 'bin')).toBe(0.5);
    expect(scaleFor(800, 600, 'gray')).toBe(1);
    expect(scaleFor(800, 600, 'bin')).toBe(2.5);
  });

  it('umbral adaptativo: texto oscuro en negro y fondo con sombra en blanco', () => {
    const W = 40;
    const H = 40;
    const g = new Float32Array(W * H);
    // Fondo con degradado (sombra) de 120 a 230 y una línea de «texto» oscura.
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) g[y * W + x] = 120 + (110 * x) / W - (y === 20 ? 90 : 0);
    const out = adaptiveThreshold(g, W, H);
    expect(out[20 * W + 30]).toBe(0); // texto
    expect(out[5 * W + 5]).toBe(255); // fondo oscuro por la sombra, pero fondo
    expect(out[5 * W + 35]).toBe(255);
  });

  it('gris con contraste y vuelta a RGBA', () => {
    const rgba = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]);
    const g = toGray(rgba);
    expect(g[0]).toBe(255);
    expect(g[1]).toBe(0);
    const out = new Uint8ClampedArray(8);
    grayToRgba(g, out);
    expect([...out]).toEqual([255, 255, 255, 255, 0, 0, 0, 255]);
  });
});
