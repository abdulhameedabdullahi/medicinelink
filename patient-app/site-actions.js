export function registerActions(actions) {
  actions.register({
    name: 'show_results',
    description: 'Display medicine search results in the pharmacy comparison table.',
    effect: 'read',
    availability: 'local-only',
    callerOrigins: [],
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        query: { type: 'string', maxLength: 300 },
        results: {
          type: 'array',
          maxItems: 20,
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              pharmacy_name: { type: 'string', maxLength: 100 },
              medicine_name: { type: 'string', maxLength: 100 },
              strength: { type: 'string', maxLength: 50 },
              form: { type: 'string', maxLength: 50 },
              availability: { type: 'string', enum: ['plenty', 'few', 'out', 'unknown'] },
              price_ngn: { type: 'number', minimum: 0 },
              prescription_only: { type: 'boolean' },
              nafdac_number: { type: 'string', maxLength: 50 },
              pharmacy_phone: { type: 'string', maxLength: 30 },
              pharmacy_whatsapp: { type: 'string', maxLength: 30 },
              pharmacy_address: { type: 'string', maxLength: 200 },
              last_updated: { type: 'string', maxLength: 40 },
              nafdac_status: { type: 'string', enum: ['registered', 'not_found', 'ambiguous', 'expired'] },
            },
            required: ['pharmacy_name', 'medicine_name', 'availability'],
          },
        },
      },
      required: ['query', 'results'],
    },
    execute: async ({ query, results }) => {
      document.dispatchEvent(new CustomEvent('ml-show-results', { detail: { query, results } }));
      return { shown: results.length, query };
    },
  });

  actions.register({
    name: 'request_reservation',
    description: 'Open a WhatsApp reservation request for a medicine at a pharmacy.',
    effect: 'write',
    availability: 'local-only',
    callerOrigins: [],
    timeoutMs: 60000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        pharmacy_name: { type: 'string', maxLength: 100 },
        pharmacy_whatsapp: { type: 'string', maxLength: 30 },
        pharmacy_phone: { type: 'string', maxLength: 30 },
        medicine_name: { type: 'string', maxLength: 100 },
        strength: { type: 'string', maxLength: 50 },
        form: { type: 'string', maxLength: 50 },
        price_ngn: { type: 'number', minimum: 0 },
      },
      required: ['pharmacy_name', 'medicine_name'],
    },
    execute: async (args) => {
      document.dispatchEvent(new CustomEvent('ml-request-reservation', { detail: args }));
      return { status: 'dispatched' };
    },
  });
}
