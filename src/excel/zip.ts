import { deflateSync, inflateSync } from 'fflate';

/**
 * Lectura y escritura ZIP propias (portadas del legacy) para poder copiar partes de un libro
 * Excel BYTE A BYTE: una entrada leída puede volver a escribirse con sus bytes comprimidos
 * originales, sin descomprimir ni recomprimir. fflate solo se usa para (des)comprimir.
 */

export interface ZipEntry {
  name: string;
  /** 0 = sin comprimir, 8 = deflate. */
  method: number;
  time: number;
  date: number;
  crc: number;
  csize: number;
  usize: number;
  /** Bytes tal como están en el ZIP (comprimidos si method = 8). */
  raw: Uint8Array;
}

/** Entrada a escribir: datos nuevos (`data`) o una entrada leída que se copia tal cual (`raw`). */
export type ZipInput =
  { name: string; data: Uint8Array; store?: boolean; time?: number; date?: number } | ZipEntry;

const CRC_T = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(u8: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < u8.length; i++) c = (CRC_T[(c ^ (u8[i] ?? 0)) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function readZip(u8: Uint8Array): ZipEntry[] {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 70000); i--)
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  if (eocd < 0) throw new Error('El archivo no es un ZIP válido.');
  const n = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const td = new TextDecoder();
  const out: ZipEntry[] = [];
  for (let i = 0; i < n; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('ZIP dañado.');
    const method = dv.getUint16(p + 10, true);
    const time = dv.getUint16(p + 12, true);
    const date = dv.getUint16(p + 14, true);
    const crc = dv.getUint32(p + 16, true);
    const csize = dv.getUint32(p + 20, true);
    const usize = dv.getUint32(p + 24, true);
    const nl = dv.getUint16(p + 28, true);
    const el = dv.getUint16(p + 30, true);
    const cl = dv.getUint16(p + 32, true);
    const lho = dv.getUint32(p + 42, true);
    const name = td.decode(u8.subarray(p + 46, p + 46 + nl));
    const lnl = dv.getUint16(lho + 26, true);
    const lel = dv.getUint16(lho + 28, true);
    const ds = lho + 30 + lnl + lel;
    out.push({ name, method, time, date, crc, csize, usize, raw: u8.subarray(ds, ds + csize) });
    p += 46 + nl + el + cl;
  }
  return out;
}

export function entryBytes(e: ZipEntry): Uint8Array {
  if (e.method === 0) return e.raw;
  if (e.method === 8) return inflateSync(e.raw, { out: new Uint8Array(e.usize) });
  throw new Error(`Compresión ZIP no soportada (${e.method}).`);
}

export const entryText = (e: ZipEntry): string => new TextDecoder().decode(entryBytes(e));

function dosDateTime(d = new Date()) {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

export function writeZip(entries: readonly ZipInput[]): Uint8Array {
  const te = new TextEncoder();
  const parts: Uint8Array[] = [];
  const cds: Uint8Array[] = [];
  const now = dosDateTime();
  let off = 0;
  for (const e of entries) {
    let raw: Uint8Array;
    let method: number;
    let crc: number;
    let usize: number;
    if ('raw' in e) {
      ({ raw, method, crc, usize } = e);
    } else {
      usize = e.data.length;
      crc = crc32(e.data);
      const c = e.store ? null : deflateSync(e.data, { level: 6 });
      if (c && c.length < e.data.length) [raw, method] = [c, 8];
      else [raw, method] = [e.data, 0];
    }
    const time = e.time ?? now.time;
    const date = e.date ?? now.date;
    const nb = te.encode(e.name);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true);
    lh.setUint16(4, 20, true);
    lh.setUint16(6, 0x0800, true); // nombres en UTF-8
    lh.setUint16(8, method, true);
    lh.setUint16(10, time, true);
    lh.setUint16(12, date, true);
    lh.setUint32(14, crc, true);
    lh.setUint32(18, raw.length, true);
    lh.setUint32(22, usize, true);
    lh.setUint16(26, nb.length, true);
    parts.push(new Uint8Array(lh.buffer), nb, raw);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    cd.setUint16(6, 20, true);
    cd.setUint16(8, 0x0800, true);
    cd.setUint16(10, method, true);
    cd.setUint16(12, time, true);
    cd.setUint16(14, date, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, raw.length, true);
    cd.setUint32(24, usize, true);
    cd.setUint16(28, nb.length, true);
    cd.setUint32(42, off, true);
    cds.push(new Uint8Array(cd.buffer), nb);
    off += 30 + nb.length + raw.length;
  }
  const cdSize = cds.reduce((s, x) => s + x.length, 0);
  const eo = new DataView(new ArrayBuffer(22));
  eo.setUint32(0, 0x06054b50, true);
  eo.setUint16(8, entries.length, true);
  eo.setUint16(10, entries.length, true);
  eo.setUint32(12, cdSize, true);
  eo.setUint32(16, off, true);
  const all = [...parts, ...cds, new Uint8Array(eo.buffer)];
  const out = new Uint8Array(all.reduce((s, x) => s + x.length, 0));
  let o = 0;
  for (const x of all) {
    out.set(x, o);
    o += x.length;
  }
  return out;
}
