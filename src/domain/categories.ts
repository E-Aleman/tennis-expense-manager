/** Subconceptos (tipo de gasto). `meal` = comida que se asigna a un equipo. */
export const CATS = [
  { k: 'desayuno', l: 'Desayuno', meal: true, ic: '🥐' },
  { k: 'almuerzo', l: 'Almuerzo', meal: true, ic: '🍽' },
  { k: 'cena', l: 'Cena', meal: true, ic: '🌙' },
  { k: 'merienda', l: 'Merienda', meal: true, ic: '🍎' },
  { k: 'hidratacion', l: 'Hidratación', sh: 'Hidrat.', meal: true, ic: '💧' },
  { k: 'hotel', l: 'Hotel', ic: '🏨' },
  { k: 'taxi', l: 'Taxi', ic: '🚕' },
  { k: 'transporte', l: 'Transporte', sh: 'Transp.', ic: '🚌' },
  { k: 'vuelo', l: 'Vuelo', ic: '✈️' },
  { k: 'lavanderia', l: 'Lavandería', sh: 'Lavand.', ic: '🧺' },
  { k: 'inscripcion', l: 'Inscripción', sh: 'Inscrip.', ic: '🎟' },
  { k: 'material', l: 'Material tenis', sh: 'Material', ic: '🎾' },
  { k: 'farmacia', l: 'Farmacia', ic: '💊' },
  { k: 'super', l: 'Supermercado', sh: 'Super', ic: '🛒' },
  { k: 'combustible', l: 'Combustible', sh: 'Combust.', ic: '⛽' },
  { k: 'otro', l: 'Otro', ic: '•' },
] as const satisfies readonly { k: string; l: string; sh?: string; meal?: boolean; ic: string }[];

export type CatKey = (typeof CATS)[number]['k'];

type CatDef = { k: CatKey; l: string; sh?: string; meal?: boolean; ic: string };
export const CAT_BY: Readonly<Record<CatKey, CatDef>> = Object.fromEntries(
  CATS.map((c) => [c.k, c as CatDef]),
) as Record<CatKey, CatDef>;

export const isCat = (k: unknown): k is CatKey => typeof k === 'string' && k in CAT_BY;
export const isMeal = (k: string | null | undefined): boolean =>
  !!(k && isCat(k) && CAT_BY[k].meal);

/** Equipos (para las comidas). «-» = sin equipo, elegido explícitamente. */
export const TEAMS = [
  { k: 'fem', l: 'Equipo femenino', s: ['Eq. Femenino', 'Eq.Femenino', 'Eq. Fem', 'Eq.Fem', 'Fem'] },
  { k: 'masc', l: 'Equipo masculino', s: ['Eq. Masculino', 'Eq.Masculino', 'Eq. Masc', 'Eq.Masc', 'Masc'] },
  { k: 'mixto', l: 'Equipo mixto', s: ['Eq. Mixto', 'Eq.Mixto', 'Mixto'] },
  { k: 'staff', l: 'Cuerpo técnico', s: ['Cuerpo técnico', 'C. técnico', 'C.técnico', 'Staff'] },
  { k: 'todos', l: 'Toda la delegación', s: ['Delegación', 'Deleg.', 'Todos'] },
] as const; // prettier-ignore

export type TeamKey = (typeof TEAMS)[number]['k'];
export type TeamChoice = TeamKey | '-' | '';
export const TEAM_BY: Readonly<Record<string, (typeof TEAMS)[number]>> = Object.fromEntries(
  TEAMS.map((t) => [t.k, t]),
);

/** Categorías de la base consolidada. */
export const GROUPS = [
  { k: 'alimentacion', l: 'Alimentación', ic: '🍽' },
  { k: 'transporte', l: 'Transporte', ic: '🚕' },
  { k: 'hospedaje', l: 'Hospedaje', ic: '🏨' },
  { k: 'combustible', l: 'Combustible', ic: '⛽' },
  { k: 'supermercado', l: 'Supermercado', ic: '🛒' },
  { k: 'deportivos', l: 'Gastos deportivos', ic: '🎾' },
  { k: 'lavanderia', l: 'Lavandería', ic: '🧺' },
  { k: 'medicos', l: 'Gastos médicos', ic: '💊' },
  { k: 'otros', l: 'Otros', ic: '•' },
] as const;

export type GroupKey = (typeof GROUPS)[number]['k'];

export const CAT_GROUP: Readonly<Record<CatKey, GroupKey>> = {
  desayuno: 'alimentacion',
  almuerzo: 'alimentacion',
  cena: 'alimentacion',
  merienda: 'alimentacion',
  hidratacion: 'alimentacion',
  hotel: 'hospedaje',
  taxi: 'transporte',
  transporte: 'transporte',
  vuelo: 'transporte',
  combustible: 'combustible',
  super: 'supermercado',
  material: 'deportivos',
  inscripcion: 'deportivos',
  lavanderia: 'lavanderia',
  farmacia: 'medicos',
  otro: 'otros',
};

export const groupOf = (e: { cat: CatKey | ''; catHint?: string }): GroupKey | '' =>
  e.cat ? CAT_GROUP[e.cat] : e.catHint === 'comida' ? 'alimentacion' : '';

export const groupLabel = (e: { cat: CatKey | ''; catHint?: string }): string => {
  const g = groupOf(e);
  return g ? (GROUPS.find((x) => x.k === g)?.l ?? 'Otros') : 'Sin categoría';
};

export const CONCEPT_MAX = 17;

/** Concepto de máximo 17 caracteres, p. ej. «Cena Eq. Femenino» o «Desayuno Eq.Masc». */
export function buildConcept(cat: CatKey | '', team: TeamChoice | undefined): string {
  if (!cat) return '';
  const c = CAT_BY[cat];
  const t = team ? TEAM_BY[team] : undefined;
  if (!t) return c.l.slice(0, CONCEPT_MAX);
  for (const n of [c.l, c.sh ?? c.l])
    for (const s of t.s) {
      const x = `${n} ${s}`;
      if (x.length <= CONCEPT_MAX) return x;
    }
  return (c.sh ?? c.l).slice(0, CONCEPT_MAX);
}

export function conceptLong(cat: CatKey | '', team: TeamChoice | undefined): string {
  if (!cat) return '';
  const t = team ? TEAM_BY[team] : undefined;
  return CAT_BY[cat].l + (t ? ` – ${t.l}` : '');
}

/** Detalle ampliado (columna Q): concepto largo · comercio · nº de factura · hora de la comida. */
export function buildDetail(e: {
  cat: CatKey | '';
  team: TeamChoice;
  merchant: string;
  invoiceNo: string;
  issueTime: string | null;
}): string {
  return [
    conceptLong(e.cat, e.team),
    e.merchant,
    e.invoiceNo && `Fact. ${e.invoiceNo}`,
    isMeal(e.cat) && e.issueTime && `Hora ${e.issueTime}`,
  ]
    .filter(Boolean)
    .join(' · ')
    .slice(0, 250);
}

/** Comida según la hora: 04:00–10:59 desayuno, 11:00–15:59 almuerzo, resto cena. */
export function mealOfTime(t: string | null | undefined): CatKey | '' {
  const m = /^(\d{1,2}):(\d{2})/.exec(t ?? '');
  if (!m) return '';
  const x = Number(m[1]) + Number(m[2]) / 60;
  return x >= 4 && x < 11 ? 'desayuno' : x >= 11 && x < 16 ? 'almuerzo' : 'cena';
}

export const PAY_METHODS = {
  tarjeta: 'Tarjeta',
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  app: 'App / en línea',
  mixto: 'Mixto',
} as const;
export type PayMethod = keyof typeof PAY_METHODS | '';
