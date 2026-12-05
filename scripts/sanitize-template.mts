// Genera la copia PUBLICABLE de la plantilla ITF a partir del original (que no se versiona):
//   node scripts/sanitize-template.mts "legacy/01 January 23 DEV Officers Exp.xlsx"
//
// Cambios (todo lo demás se copia byte a byte, comprimido tal cual):
//  - xl/worksheets/sheet1.xml: quita las celdas AA9:AC38 (nombre, código e iniciales de cada
//    entrenador) y AE9:AE23 (nombres en las cuentas personales), y la validación de C4 que
//    apuntaba a la lista.
//  - xl/sharedStrings.xml: vacía los textos que SOLO usaban esas celdas (los índices no cambian).
//  - docProps/core.xml: quita autor y último editor.
//  - xl/workbook.xml: quita la ruta local de OneDrive (x15ac:absPath).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { entryText, readZip, writeZip, type ZipInput } from '../src/excel/zip.ts';

const src = process.argv[2];
if (!src) throw new Error('Uso: node scripts/sanitize-template.mts <plantilla-original.xlsx>');
const out = 'public/templates/itf-expense-form.xlsx';

const ents = readZip(new Uint8Array(readFileSync(src)));
const get = (n: string) => {
  const e = ents.find((x) => x.name === n);
  if (!e) throw new Error(`Falta ${n}`);
  return entryText(e);
};

// AA9:AC38 = lista de entrenadores (nombre, código, iniciales).
// AE9:AE23 = descripción de las cuentas personales de cada entrenador (son nombres de personas);
// los códigos de cuenta (AD) se conservan porque solos no identifican a nadie.
const inCoach = (col: string, row: number) =>
  (/^A[ABC]$/.test(col) && row >= 9 && row <= 38) || (col === 'AE' && row >= 9 && row <= 23);

// 1) Hoja del formulario
let s1 = get('xl/worksheets/sheet1.xml');
const removedIdx = new Set<string>();
s1 = s1.replace(
  /<c r="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g,
  (m, col, row, attrs, inner) => {
    if (!inCoach(col, Number(row))) return m;
    if (/t="s"/.test(attrs)) {
      const v = /<v>(\d+)<\/v>/.exec(inner ?? '')?.[1];
      if (v) removedIdx.add(v);
    }
    return '';
  },
);
const before = (s1.match(/<dataValidation /g) ?? []).length;
s1 = s1.replace(
  /<dataValidation [^>]*>(?:(?!<\/dataValidation>)[\s\S])*\$AA\$9:\$AA\$38[\s\S]*?<\/dataValidation>/g,
  '',
);
const after = (s1.match(/<dataValidation /g) ?? []).length;
if (before - after !== 1)
  throw new Error(`Se esperaba quitar 1 validación (quitadas: ${before - after})`);
s1 = s1.replace(/<dataValidations count="\d+"/, `<dataValidations count="${after}"`);

// Textos compartidos que siguen en uso en cualquier hoja
const used = new Set<string>();
for (const e of ents.filter((x) => /^xl\/worksheets\/sheet\d+\.xml$/.test(x.name))) {
  const xml = e.name === 'xl/worksheets/sheet1.xml' ? s1 : entryText(e);
  for (const m of xml.matchAll(/<c [^>]*t="s"[^>]*><v>(\d+)<\/v>/g)) used.add(m[1] ?? '');
}

// 2) Textos compartidos: vacía los que solo usaba la lista de entrenadores
let i = -1;
let blanked = 0;
const ss = get('xl/sharedStrings.xml').replace(/<si>[\s\S]*?<\/si>/g, (m) => {
  i++;
  if (removedIdx.has(String(i)) && !used.has(String(i))) {
    blanked++;
    return '<si><t></t></si>';
  }
  return m;
});

// 3) Metadatos
const core = get('docProps/core.xml')
  .replace(/<dc:creator>[\s\S]*?<\/dc:creator>/, '<dc:creator></dc:creator>')
  .replace(
    /<cp:lastModifiedBy>[\s\S]*?<\/cp:lastModifiedBy>/,
    '<cp:lastModifiedBy></cp:lastModifiedBy>',
  );
const wb = get('xl/workbook.xml').replace(
  /<mc:AlternateContent[^>]*><mc:Choice Requires="x15"><x15ac:absPath [^>]*\/><\/mc:Choice><\/mc:AlternateContent>/,
  '',
);

const changed: Record<string, string> = {
  'xl/worksheets/sheet1.xml': s1,
  'xl/sharedStrings.xml': ss,
  'docProps/core.xml': core,
  'xl/workbook.xml': wb,
};
const enc = new TextEncoder();
const parts: ZipInput[] = ents.map((e) =>
  changed[e.name] != null
    ? { name: e.name, data: enc.encode(changed[e.name]), time: e.time, date: e.date }
    : e,
);
const bytes = writeZip(parts);
mkdirSync('public/templates', { recursive: true });
writeFileSync(out, bytes);
console.log(
  `Plantilla publicable: ${out}\n` +
    `  celdas quitadas: AA9:AC38 y AE9:AE23 · textos vaciados: ${blanked} · validación de C4 quitada\n` +
    `  SHA-256: ${createHash('sha256').update(bytes).digest('hex')}`,
);
