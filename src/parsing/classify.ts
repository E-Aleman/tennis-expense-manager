import { mealOfTime, type CatKey } from '../domain/categories.ts';

export interface Classification {
  cat: CatKey | '';
  hint: '' | 'comida';
  /** La comida se dedujo por la hora. */
  byTime: boolean;
}

const RULES: readonly (readonly [RegExp, CatKey])[] = [
  [/hotel|hostal|hostel|\binn\b|lodge|motel|suites|alojamiento|hospedaje|airbnb|booking/, 'hotel'],
  [/uber|taxi|didi|cabify|indrive|lyft/, 'taxi'],
  [
    /avianca|copa air|aeromexico|airlines?|aerolinea|vuelo|flight|boarding|equipaje|baggage|volaris|jetblue|american air|united|delta/,
    'vuelo',
  ],
  [
    /autobus|\bbus\b|shuttle|transporte|tica bus|peaje|toll|parqueo|parking|estacionamiento/,
    'transporte',
  ],
  [/farmac|pharmac|drug/, 'farmacia'],
  [/gasolinera|gasolina|combustible|fuel|gas station|servicentro/, 'combustible'],
  [/lavanderia|laundry/, 'lavanderia'],
  [/inscripci|torneo|tournament|entry fee/, 'inscripcion'],
  [/encordad|string|pelotas|balls|raqueta|racket|cancha|court/, 'material'],
];

const FOOD =
  /restaurante?|\bsoda\b|\bmesa\s*:|cafe|cafeteria|pizza|burger|hamburguesa|pollo|comida|food|grill|kfc|mcdonald|subway|starbucks|\bbar\b|taqueria|pupuseria|marisqueria|buffet|propina|mesero|platillo|bebida|sandwich|latte|capuc+ino|espresso|empanada|\bcasado\b|horchata|refresco|batido|pupusa/;

const SUPER =
  /supermercado|\bsuper\s|walmart|wal-mart|mas x menos|\bmxm\b|automercado|\bpali\b|market|pulperia|minisuper|\bpricesmart\b/;

const NOT_FOOD = /hotel|hostal|airbnb|booking|gasolin|farmac|aerolinea|airlines/;

/** Clasificación local a partir del texto normalizado (minúsculas, sin tildes). */
export function classifyText(low: string, time: string | null, timeSure: boolean): Classification {
  const has = (re: RegExp) => re.test(low);
  const none: Classification = { cat: '', hint: '', byTime: false };
  if (has(/habitaci|\broom\b|\bnoches?\b|\bnights?\b|hospedaje|alojamiento|check.?in|airbnb/))
    return { ...none, cat: 'hotel' };
  if (has(/desayuno|breakfast|brunch/)) return { ...none, cat: 'desayuno' };
  if (has(/almuerzo|lunch|\bcomida del dia|menu del dia/)) return { ...none, cat: 'almuerzo' };
  if (has(/\bcena\b|dinner|supper/)) return { ...none, cat: 'cena' };
  // Un supermercado vende pollo y bebidas: se reconoce antes que la comida.
  if (has(SUPER) && !has(/restaurante?|\bsoda\b|propina|\bmesa\s*:/))
    return { ...none, cat: 'super' };
  if (has(FOOD) && !has(NOT_FOOD)) {
    const m = timeSure ? mealOfTime(time) : '';
    return m ? { cat: m, hint: '', byTime: true } : { ...none, hint: 'comida' };
  }
  for (const [re, k] of RULES) if (has(re)) return { ...none, cat: k };
  // Corrige el legacy: un supermercado que vende agua es «Supermercado», no «Hidratación».
  if (has(/agua|gatorade|powerade|electrolit|isotonic|hidrat/))
    return { ...none, cat: 'hidratacion' };
  return none;
}
