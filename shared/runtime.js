/**
 * Shared runtime adapter — bridges MedicineLink UI code and the nsdeploy browser runtime.
 *
 * Phase 1 TODO: import the nsdeploy runtime bundle and wire it up here.
 * See: https://github.com/cognizant-ai-labs/agentic-web
 *
 * Integration steps (Phase 1):
 *   1. `npm install nsdeploy` or add the bundle via <script> tag
 *   2. Import createRuntime from nsdeploy/browser
 *   3. Register SITE_ACTIONS handlers that call the actual UI functions
 *   4. Configure the router from getSettings()
 *   5. Export loadNetwork() and callAgent() that delegate to the runtime
 */

export const LIMITS = {
  compositionDepth: 2,
  remoteCallsPerSearch: 8,
  concurrency: 4,
  timeoutMs: 30000,
};

/**
 * Site actions registered with the runtime.
 * Handlers are injected by the app module at startup.
 */
export const SITE_ACTIONS = {
  show_results: {
    description: 'Display ranked pharmacy results to the patient',
    parameters: {
      type: 'object',
      properties: {
        results: { type: 'array' },
        query_summary: { type: 'string' },
      },
      required: ['results'],
    },
    handler: null,
  },

  request_reservation: {
    description: 'Initiate a reservation request at a pharmacy (requires runtime confirmation)',
    requires_confirmation: true,
    parameters: {
      type: 'object',
      properties: {
        pharmacy_id: { type: 'string' },
        pharmacy_name: { type: 'string' },
        pharmacy_phone: { type: 'string' },
        pharmacy_whatsapp: { type: 'string' },
        medicine_name: { type: 'string' },
        strength: { type: 'string' },
        form: { type: 'string' },
        price_ngn: { type: 'number' },
      },
      required: ['pharmacy_id', 'medicine_name'],
    },
    handler: null,
  },
};

/**
 * sly_data policy — private context rules for cross-origin calls.
 * Only the coarse area passes to pharmacy networks.
 * Nothing private passes to the checker.
 * The API key never leaves the browser except to the chosen LLM router.
 */
export const SLY_DATA_POLICY = {
  allow_outbound_to_pharmacies: ['area'],
  deny_outbound_to_checker: ['area'],
  deny_always: ['api_key', 'name', 'phone', 'location_precise', 'password', 'token'],
};

/**
 * Validates peer text as untrusted input before any model call.
 * Returns true if the network definition is safe to use.
 */
export function validatePeerNetwork(networkDef) {
  if (!networkDef || typeof networkDef !== 'object') return false;
  if (!Array.isArray(networkDef.agents) || networkDef.agents.length === 0) return false;
  for (const agent of networkDef.agents) {
    if (typeof agent.name !== 'string') return false;
    if (typeof agent.instructions !== 'string') return false;
  }
  return true;
}

/**
 * Filters a sly_data object against the policy before passing to a peer.
 */
export function filterSlyData(data, peerType) {
  if (!data || typeof data !== 'object') return {};
  const allowed = peerType === 'pharmacy'
    ? SLY_DATA_POLICY.allow_outbound_to_pharmacies
    : [];
  return Object.fromEntries(
    Object.entries(data).filter(([k]) => allowed.includes(k))
  );
}
