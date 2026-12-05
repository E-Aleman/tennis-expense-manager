import { beforeEach, describe, expect, it, vi } from 'vitest';

/** SDK simulado: registra la petición y devuelve lo que diga cada prueba. Nunca llama a la red. */
const calls: { opts: Record<string, unknown>; params: Record<string, unknown> }[] = [];
let reply: () => Promise<unknown> = async () => ({});

vi.mock('@anthropic-ai/sdk', () => {
  class APIError extends Error {
    status?: number;
  }
  class AuthenticationError extends APIError {}
  class PermissionDeniedError extends APIError {}
  class RateLimitError extends APIError {}
  class BadRequestError extends APIError {}
  class APIConnectionError extends APIError {}
  class Anthropic {
    static APIError = APIError;
    static AuthenticationError = AuthenticationError;
    static PermissionDeniedError = PermissionDeniedError;
    static RateLimitError = RateLimitError;
    static BadRequestError = BadRequestError;
    static APIConnectionError = APIConnectionError;
    opts: Record<string, unknown>;
    constructor(opts: Record<string, unknown>) {
      this.opts = opts;
    }
    beta = {
      messages: {
        create: (params: Record<string, unknown>) => {
          calls.push({ opts: this.opts, params });
          return reply();
        },
      },
    };
    models = { retrieve: () => reply() };
  }
  return { default: Anthropic };
});

const { aiPrompt, aiToReceipt, readWithClaude, testKey, AI_MODEL } =
  await import('../../../src/ai/claude.ts');
const { default: Anthropic } = (await import('@anthropic-ai/sdk')) as unknown as {
  default: Record<string, new (m: string) => Error>;
};

const fields = {
  date: '2026-11-12', time: '19:30', total: 15990, subtotal: 13000, tax: 2990, discount: 0, tip: 0,
  payment_method: 'tarjeta', currency: 'crc', country: 'CRI', merchant: 'Restaurante Mar Azul',
  invoice_number: 'A-1', category: 'comida', printed_local_per_usd: 510, summary: 'Pescado y ensalada',
}; // prettier-ignore

const png = { type: 'image/png', data: new Uint8Array([137, 80, 78, 71]).buffer };

beforeEach(() => {
  calls.length = 0;
});

describe('lectura opcional con Claude', () => {
  it('convierte la respuesta al formato de la lectura local', () => {
    const r = aiToReceipt(fields, 'fem');
    expect(r).toMatchObject({ date: '2026-11-12', time: '19:30', total: 15990, currency: 'CRC', country: 'CRI', cat: 'cena', concept: 'Cena Eq. Femenino', payMethod: 'tarjeta', printedRate: 510, discount: null });
    expect(r.conf).toMatchObject({ amount: 'high', currency: 'high', cat: 'high' });
  }); // prettier-ignore

  it('no inventa: lo vacío queda vacío y sin confianza', () => {
    const r = aiToReceipt({ ...fields, date: '12/11', time: '', total: 0, currency: 'XYZ', country: '', category: 'comida', merchant: '', invoice_number: '' });
    expect(r).toMatchObject({ date: null, time: null, total: null, currency: null, country: null, cat: '', hint: 'comida' });
    expect(r.conf).toMatchObject({ date: 'none', amount: 'none', currency: 'none' });
    expect(aiToReceipt({ ...fields, currency: 'PAB' }).currency).toBe('USD');
  }); // prettier-ignore

  it('petición: modelo, salida estructurada, esfuerzo bajo y respaldo ante rechazos', async () => {
    reply = async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(fields) }] });
    const r = await readWithClaude('sk-ant-prueba', png, { country: 'CRI' });
    expect(r.total).toBe(15990);
    const { opts, params } = calls[0]!;
    expect(opts).toMatchObject({ apiKey: 'sk-ant-prueba', dangerouslyAllowBrowser: true });
    expect(params).toMatchObject({ model: AI_MODEL, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
    expect(params.output_config).toMatchObject({ effort: 'low', format: { type: 'json_schema' } });
    const content = (params.messages as { content: { type: string }[] }[])[0]!.content;
    expect(content.map((c) => c.type)).toEqual(['image', 'text']);
  }); // prettier-ignore

  it('PDF como documento', async () => {
    reply = async () => ({
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: JSON.stringify(fields) }],
    });
    await readWithClaude('k', { type: 'application/pdf', data: new Uint8Array([1]).buffer }, {});
    const content = (calls[0]!.params.messages as { content: { type: string }[] }[])[0]!.content;
    expect(content[0]!.type).toBe('document');
  });

  it('errores claros y sin reintentar con una clave inválida', async () => {
    reply = async () => { throw new Anthropic.AuthenticationError!('401'); }; // prettier-ignore
    await expect(readWithClaude('k', png, {})).rejects.toMatchObject({ message: 'la clave de la IA no es válida', badKey: true });
    reply = async () => { throw new Anthropic.RateLimitError!('429'); }; // prettier-ignore
    await expect(readWithClaude('k', png, {})).rejects.toMatchObject({ badKey: false });
    reply = async () => { throw new Anthropic.BadRequestError!('credit balance too low'); }; // prettier-ignore
    await expect(readWithClaude('k', png, {})).rejects.toMatchObject({ message: 'la cuenta de la IA no tiene saldo' });
    reply = async () => ({ stop_reason: 'refusal', content: [] });
    await expect(readWithClaude('k', png, {})).rejects.toThrow('no procesó');
    reply = async () => ({ stop_reason: 'max_tokens', content: [] });
    await expect(readWithClaude('k', png, {})).rejects.toThrow('incompleta');
    await expect(readWithClaude('k', { type: 'image/heic', data: new ArrayBuffer(1) }, {})).rejects.toThrow('formato');
    reply = async () => { throw new Anthropic.APIConnectionError!('net'); }; // prettier-ignore
    await expect(testKey('k')).rejects.toThrow('sin conexión');
  }); // prettier-ignore

  it('el contexto del país va en la instrucción', () => {
    expect(aiPrompt('CRI')).toContain('CRI');
    expect(aiPrompt(null)).not.toContain('Contexto');
  });
});
