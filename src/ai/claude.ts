import {
  buildConcept,
  isCat,
  mealOfTime,
  PAY_METHODS,
  type PayMethod,
  type TeamChoice,
} from '../domain/categories.ts';
import { COUNTRY_BY, isCurrency } from '../domain/geo.ts';
import { round2 } from '../domain/money.ts';
import type { Confidence } from '../domain/types.ts';
import type { ParsedReceipt } from '../parsing/receipt.ts';

/**
 * Lectura OPCIONAL de facturas con Claude (Anthropic). Apagada por defecto: solo se usa si el
 * usuario pega su propia clave. Se envía únicamente la imagen o el PDF de la factura.
 * El SDK se carga bajo demanda para no pesar en la app de quien no la usa.
 */
export const AI_MODEL = 'claude-opus-5-5';

/** Formatos que la API acepta como imagen o documento. */
export const AI_TYPES = /^(image\/(jpeg|png|webp|gif)|application\/pdf)$/;

export const AI_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'date', 'time', 'total', 'subtotal', 'tax', 'discount', 'tip', 'payment_method', 'currency',
    'country', 'merchant', 'invoice_number', 'category', 'printed_local_per_usd', 'summary',
  ],
  properties: {
    date: { type: 'string', description: 'Fecha de emisión AAAA-MM-DD, o vacío si no se ve.' },
    time: { type: 'string', description: 'Hora HH:MM en 24 h, o vacío.' },
    total: { type: 'number', description: 'Total final pagado (con impuestos y propina si están incluidos). 0 si no se puede leer.' },
    subtotal: { type: 'number', description: 'Subtotal antes de impuestos; 0 si no aparece.' },
    tax: { type: 'number', description: 'Suma de impuestos y cargos de servicio; 0 si no aparecen.' },
    discount: { type: 'number', description: 'Descuentos; 0 si no hay.' },
    tip: { type: 'number', description: 'Propina; 0 si no hay.' },
    payment_method: { type: 'string', enum: ['tarjeta', 'efectivo', 'transferencia', 'app', 'mixto', ''] },
    currency: { type: 'string', description: 'Código ISO 4217 del total (CRC, GTQ, MXN, USD…). Vacío si no se puede deducir.' },
    country: { type: 'string', description: 'Código ISO 3166-1 alfa-3 del país de emisión (CRI, GTM…). Vacío si no se puede deducir.' },
    merchant: { type: 'string', description: 'Nombre comercial del negocio.' },
    invoice_number: { type: 'string', description: 'Número de factura, recibo o ticket.' },
    category: {
      type: 'string',
      enum: ['desayuno', 'almuerzo', 'cena', 'merienda', 'hidratacion', 'comida', 'hotel', 'taxi', 'transporte', 'vuelo', 'lavanderia', 'inscripcion', 'material', 'farmacia', 'super', 'combustible', 'otro', ''],
    },
    printed_local_per_usd: { type: 'number', description: 'Tipo de cambio impreso (moneda local por 1 USD), 0 si no aparece.' },
    summary: { type: 'string', description: 'Resumen muy breve de lo comprado, en español (máx. 60 caracteres).' },
  },
} as const; // prettier-ignore

export interface AiFields {
  date: string;
  time: string;
  total: number;
  subtotal: number;
  tax: number;
  discount: number;
  tip: number;
  payment_method: string;
  currency: string;
  country: string;
  merchant: string;
  invoice_number: string;
  category: string;
  printed_local_per_usd: number;
  summary: string;
}

export function aiPrompt(
  country: string | null,
  start?: string | null,
  end?: string | null,
): string {
  return [
    'Lee esta factura de viáticos de un entrenador de tenis en gira y extrae sus datos.',
    '- Moneda: deduce el código ISO 4217 por símbolos, textos y el país (₡ = CRC; Q = GTQ; L/Lps = HNL; C$ = NIO; B/. = USD en Panamá; S/ = PEN; $ en México = MXN, en Colombia = COP, en Chile = CLP, en Argentina = ARS; $ en EE. UU., Ecuador, El Salvador o Puerto Rico = USD).',
    '- Si hay varias monedas, usa la del total pagado («TOTAL COLONES» con «Total dólares» de referencia → CRC).',
    '- Si la imagen trae la factura y el voucher de la misma compra, es UNA compra: no sumes los montos.',
    '- El total no es el subtotal, el efectivo entregado, el vuelto ni los impuestos.',
    '- Hora en 24 h; si el ticket usa 12 h sin AM/PM y el voucher trae 24 h, usa la del voucher. Las fechas pueden venir en formato mes/día/año.',
    '- category: en restaurantes elige desayuno, almuerzo o cena según el ticket o la hora (antes de 11:00 desayuno, 11:00–15:59 almuerzo, desde 16:00 cena); «comida» solo si no hay forma de saberlo.',
    '- Deja vacío (o 0) lo que no se vea. No inventes datos.',
    country ? `Contexto: la gira está normalmente en ${country}.` : '',
    start && end
      ? `La gira va del ${start} al ${end}: si una fecha es ambigua (día/mes o mes/día), elige la que cae en ese rango; si la fecha impresa cae fuera, devuélvela tal cual.`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}

const hi = (v: unknown): Confidence => (v ? 'high' : 'none');
const pn = (v: number) => (Number.isFinite(v) && v > 0 ? round2(v) : null);

/** Convierte la respuesta estructurada de la IA al mismo formato que la lectura local. */
export function aiToReceipt(x: AiFields, team?: TeamChoice): ParsedReceipt {
  const date = /^20\d\d-\d\d-\d\d$/.test(x.date) ? x.date : null;
  const time = /^\d{1,2}:\d\d$/.test(x.time) ? x.time.padStart(5, '0') : null;
  const total = pn(x.total);
  let code = x.currency.toUpperCase().trim();
  if (code === 'PAB') code = 'USD';
  const currency = isCurrency(code) ? code : null;
  const c3 = x.country.toUpperCase().trim();
  const country = COUNTRY_BY[c3] ? c3 : null;
  let cat: ParsedReceipt['cat'] = '';
  let hint: ParsedReceipt['hint'] = '';
  if (x.category === 'comida') {
    const m = mealOfTime(time);
    if (m) cat = m;
    else hint = 'comida';
  } else if (isCat(x.category)) cat = x.category;
  const merchant = x.merchant.trim().slice(0, 40);
  const invoice = x.invoice_number.trim().slice(0, 30);
  return {
    date,
    time,
    timeSure: !!time,
    total,
    candidates: total != null ? [total] : [],
    scores: total != null ? [[total, 10]] : [],
    computed: [],
    currency,
    curDoubt: false,
    country,
    merchant,
    invoice,
    cat,
    hint,
    byTime: false,
    concept: cat ? buildConcept(cat, team) : '',
    subtotal: pn(x.subtotal),
    tax: pn(x.tax),
    discount: pn(x.discount),
    tip: pn(x.tip),
    payMethod: (x.payment_method in PAY_METHODS ? x.payment_method : '') as PayMethod,
    items: x.summary.slice(0, 160),
    printedRate:
      Number.isFinite(x.printed_local_per_usd) && x.printed_local_per_usd > 1
        ? x.printed_local_per_usd
        : 0,
    conf: {
      date: hi(date),
      time: hi(time),
      amount: hi(total != null),
      currency: hi(currency),
      country: hi(country),
      merchant: hi(merchant),
      invoice: hi(invoice),
      cat: hi(cat),
    },
  };
}

/** Error con un mensaje claro para el usuario; `badKey` = no vale la pena reintentar con esta clave. */
export class AiError extends Error {
  constructor(
    message: string,
    readonly badKey = false,
  ) {
    super(message);
  }
}

async function client(key: string) {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  // La clave es del propio usuario y vive solo en su dispositivo; la llamada va directa a Anthropic.
  return {
    Anthropic,
    c: new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 1 }),
  };
}

function toAiError(e: unknown, A: Awaited<ReturnType<typeof client>>['Anthropic']): AiError {
  if (e instanceof AiError) return e;
  if (e instanceof A.AuthenticationError)
    return new AiError('la clave de la IA no es válida', true);
  if (e instanceof A.PermissionDeniedError)
    return new AiError('la clave no tiene permiso para este modelo', true);
  if (e instanceof A.RateLimitError)
    return new AiError('demasiadas lecturas seguidas; espera un momento');
  if (e instanceof A.BadRequestError)
    return /credit|balance/i.test(e.message)
      ? new AiError('la cuenta de la IA no tiene saldo', true)
      : new AiError('la IA no aceptó este documento');
  if (e instanceof A.APIConnectionError) return new AiError('sin conexión con la IA');
  if (e instanceof A.APIError) return new AiError(`error de la IA (${e.status ?? 'sin código'})`);
  return new AiError('la IA no respondió como se esperaba');
}

/** Reduce fotos grandes (la API limita el tamaño de cada imagen). */
async function shrink(blob: Blob): Promise<Blob> {
  if (blob.size <= 3.5e6 || typeof OffscreenCanvas === 'undefined') return blob;
  const bmp = await createImageBitmap(blob);
  const sc = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const cv = new OffscreenCanvas(Math.round(bmp.width * sc), Math.round(bmp.height * sc));
  cv.getContext('2d')?.drawImage(bmp, 0, 0, cv.width, cv.height);
  bmp.close();
  return cv.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
}

async function toBase64(blob: Blob): Promise<string> {
  const u8 = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000)
    s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Lee una factura con Claude. Lanza AiError con un mensaje claro si no se puede. */
export async function readWithClaude(
  key: string,
  file: { type: string; data: ArrayBuffer },
  ctx: {
    country?: string | null;
    team?: TeamChoice;
    tourStart?: string | null;
    tourEnd?: string | null;
  },
): Promise<ParsedReceipt> {
  if (!AI_TYPES.test(file.type)) throw new AiError('formato no compatible con la IA');
  const { Anthropic: A, c } = await client(key);
  try {
    const isPdf = file.type === 'application/pdf';
    const blob = isPdf
      ? new Blob([file.data], { type: file.type })
      : await shrink(new Blob([file.data], { type: file.type }));
    const data = await toBase64(blob);
    const media = (blob.type || file.type) as
      'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';
    const res = await c.beta.messages.create({
      model: AI_MODEL,
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      // Si un filtro de seguridad rechaza el documento, la API reintenta con otro modelo.
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema: AI_SCHEMA } },
      messages: [
        {
          role: 'user',
          content: [
            isPdf
              ? {
                  type: 'document',
                  source: { type: 'base64', media_type: 'application/pdf', data },
                }
              : { type: 'image', source: { type: 'base64', media_type: media, data } },
            { type: 'text', text: aiPrompt(ctx.country ?? null, ctx.tourStart, ctx.tourEnd) },
          ],
        },
      ],
    });
    if (res.stop_reason === 'refusal') throw new AiError('la IA no procesó este documento');
    if (res.stop_reason === 'max_tokens') throw new AiError('respuesta de la IA incompleta');
    const text = res.content.find((b) => b.type === 'text');
    if (!text || text.type !== 'text') throw new AiError('respuesta de la IA vacía');
    return aiToReceipt(JSON.parse(text.text) as AiFields, ctx.team);
  } catch (e) {
    throw toAiError(e, A);
  }
}

/** Comprueba que la clave funciona (no lee ninguna factura). */
export async function testKey(key: string): Promise<void> {
  const { Anthropic: A, c } = await client(key);
  try {
    await c.models.retrieve(AI_MODEL);
  } catch (e) {
    throw toAiError(e, A);
  }
}
