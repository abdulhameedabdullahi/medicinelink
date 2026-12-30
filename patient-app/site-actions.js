export function registerActions(actions) {
  actions.register({
    name: 'show_results',
    description: 'Show the search results. Price, contact details and update time come from each pharmacy\'s own files.',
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
          maxItems: 9,
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              pharmacy: { type: 'string', maxLength: 100, description: 'The pharmacy tool that answered, exactly: pharmacy_1, pharmacy_2 or pharmacy_3.' },
              pharmacy_name: { type: 'string', maxLength: 100 },
              medicine_name: { type: 'string', maxLength: 100 },
              strength: { type: 'string', maxLength: 50 },
              form: { type: 'string', maxLength: 50 },
              availability: { type: 'string', enum: ['plenty', 'few', 'out', 'unknown'] },
              nafdac_number: { type: 'string', maxLength: 50 },
              nafdac_status: { type: 'string', enum: ['registered', 'not_found', 'ambiguous', 'expired'] },
            },
            required: ['medicine_name', 'availability'],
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

}
