// Copia a public/vendor/ los recursos que la app sirve desde el propio sitio (nunca desde un CDN):
// núcleo WASM y worker de Tesseract, modelos OCR spa/eng y recursos de pdf.js.
// Se ejecuta antes de `dev` y `build`. public/vendor/ no se versiona.
import { cpSync, existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const pkgDir = (name) => dirname(require.resolve(`${name}/package.json`));
const out = 'public/vendor';

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const copies = [
  [join(pkgDir('tesseract.js'), 'dist/worker.min.js'), 'tesseract/worker.min.js'],
  [join(pkgDir('tesseract.js-core'), 'tesseract-core-simd-lstm.wasm.js'), 'tesseract/core/tesseract-core-simd-lstm.wasm.js'],
  [join(pkgDir('tesseract.js-core'), 'tesseract-core-simd-lstm.wasm'), 'tesseract/core/tesseract-core-simd-lstm.wasm'],
  [join(pkgDir('@tesseract.js-data/spa'), '4.0.0_best_int/spa.traineddata.gz'), 'tesseract/lang/spa.traineddata.gz'],
  [join(pkgDir('@tesseract.js-data/eng'), '4.0.0_best_int/eng.traineddata.gz'), 'tesseract/lang/eng.traineddata.gz'],
  [join(pkgDir('pdfjs-dist'), 'cmaps'), 'pdfjs/cmaps'],
  [join(pkgDir('pdfjs-dist'), 'standard_fonts'), 'pdfjs/standard_fonts'],
]; // prettier-ignore

let total = 0;
for (const [from, to] of copies) {
  if (!existsSync(from)) throw new Error(`No se encontró ${from}`);
  const dest = join(out, to);
  mkdirSync(dirname(dest), { recursive: true });
  cpSync(from, dest, { recursive: true });
  const st = statSync(from);
  total += st.isFile() ? st.size : 0;
}
console.log(
  `vendor: recursos copiados a ${out} (${(total / 1048576).toFixed(1)} MB en archivos sueltos)`,
);
