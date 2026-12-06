import { describe, expect, it } from 'vitest';
import {
  adaptiveThreshold,
  cleanGray,
  findInkBox,
  grayToRgba,
  inkOnPaper,
  scaleFor,
  toGray,
} from '../../../src/ocr/preprocess.ts';

describe('preprocesado de imagen', () => {
  it('escala: limita a 2200 px y amplía fotos pequeñas (más en modo bin)', () => {
    expect(scaleFor(4400, 3000, 'bin')).toBe(0.5);
    expect(scaleFor(800, 600, 'gray')).toBe(2);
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

  it('líneas tenues (cuadrícula) no son tinta; el texto sí', () => {
    const W = 60;
    const H = 60;
    const g = new Float32Array(W * H).fill(230);
    for (let x = 0; x < W; x++) g[10 * W + x] = 200; // línea de cuadrícula (contraste 30)
    for (let x = 20; x < 40; x++) g[30 * W + x] = 60; // trazo de tinta
    const out = adaptiveThreshold(g, W, H);
    expect(out[10 * W + 5]).toBe(255);
    expect(out[30 * W + 30]).toBe(0);
    const cg = cleanGray(g, W, H);
    expect(cg[10 * W + 5]).toBeGreaterThan(240); // casi blanco
    expect(cg[30 * W + 30]).toBe(60);
  });

  it('lo de color (cuadrícula azul, marca de agua rosada) se aclara; el gris no', () => {
    const g = toGray(new Uint8ClampedArray([150, 170, 230, 255, 90, 90, 90, 255]), 1);
    expect(g[0]).toBeGreaterThan(220);
    expect(g[1]).toBeCloseTo(90, 0);
  });

  it('ubica el recibo (tinta sobre papel claro) e ignora lo oscuro de alrededor', () => {
    const W = 200;
    const H = 200;
    const g = new Float32Array(W * H).fill(235);
    for (let y = 0; y < H; y++) for (let x = 0; x < 30; x++) g[y * W + x] = 40; // mesa/espiral oscura
    for (let y = 50; y < 170; y += 6)
      for (let x = 90; x < 150; x++) if (x % 4 !== 0) g[y * W + x] = 50; // renglones de texto
    const box = findInkBox(inkOnPaper(g, W, H), W, H);
    expect(box).not.toBeNull();
    expect(box?.x).toBeGreaterThan(60);
    expect((box?.x ?? 0) + (box?.w ?? 0)).toBeLessThan(170);
    expect(box?.y).toBeGreaterThan(30);
    // Una página llena de texto no se recorta.
    expect(findInkBox(new Uint8ClampedArray(W * H).fill(0), W, H)).toBeNull();
    expect(findInkBox(new Uint8ClampedArray(W * H).fill(255), W, H)).toBeNull();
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
