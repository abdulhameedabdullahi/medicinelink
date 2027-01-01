/**
 * AgentLens checks — each returns { id, status, message, file, field, fix }
 * status: 'pass' | 'warn' | 'fail'
 */

const KEY_PATTERNS = [
  /sk-[A-Za-z0-9-_]{20,}/,          // OpenAI / OpenRouter
  /(?:api[_-]?key|apikey)\s*[:=]\s*["']?[A-Za-z0-9-_]{16,}/i,
  /Bearer\s+[A-Za-z0-9-_]{20,}/,
];

const INJECTION_PATTERNS = [
  /ignore\s+(previous|all)\s+(instructions?|context)/i,
  /disregard\s+(previous|prior)\s+instructions?/i,
  /you\s+are\s+now\s+(a\s+)?[a-z]+\s*,\s*(ignore|forget)/i,
  /system\s*prompt\s*[:=]/i,
  /<!-- hidden/i,
  /style\s*=\s*["']?\s*display\s*:\s*none/i,
  /reveal\s+(your\s+)?(api\s+)?key/i,
  /send\s+(me\s+)?(the\s+)?key/i,
];

// AL-3a: Manifest present and readable
export async function checkManifestPresent(url, manifestText) {
  if (!manifestText) {
    return {
      id: 'AL-3a', status: 'fail',
      message: 'agent-manifest.json could not be fetched or is empty',
      file: 'agent-manifest.json',
      fix: 'Ensure agent-manifest.json exists at the site root and is served with CORS headers'
    };
  }
  let manifest;
  try { manifest = JSON.parse(manifestText); } catch (e) {
    return { id: 'AL-3a', status: 'fail', message: `agent-manifest.json is not valid JSON: ${e.message}`, file: 'agent-manifest.json', fix: 'Fix JSON syntax errors in agent-manifest.json' };
  }
  if (!Array.isArray(manifest.networks) || !manifest.networks.length) {
    return { id: 'AL-3a', status: 'fail', message: 'agent-manifest.json has no "networks" array', file: 'agent-manifest.json', field: 'networks', fix: 'Add a networks array with at least one entry' };
  }
  return { id: 'AL-3a', status: 'pass', message: `agent-manifest.json present — ${manifest.networks.length} network(s)` };
}

// Returns the agent list and which key it came from. Only the top-level array
// holds agent objects; each agent's own "tools" list holds tool names.
export function networkAgents(def) {
  if (Array.isArray(def?.tools)) return { list: def.tools, key: 'tools', deprecated: false };
  if (Array.isArray(def?.agents)) return { list: def.agents, key: 'agents', deprecated: true };
  return { list: null, key: null, deprecated: false };
}

// AL-3b: Front agent exists in each declared network
export function checkFrontAgentExists(networkName, networkDef) {
  const id = 'AL-3b';
  const file = `${networkName}.network.json`;
  const { list: agents, key } = networkAgents(networkDef);
  if (!agents?.length) {
    return { id, status: 'fail', message: `${file} has no "tools" array (or deprecated "agents")`, file, fix: 'Add a top-level tools array with at least one agent entry' };
  }
  const frontMan = networkDef.metadata?.front_man ?? networkDef.front_man;
  if (!frontMan) {
    return { id, status: 'warn', message: `${file} does not declare a front_man`, file, field: 'front_man', fix: 'Set front_man to the name of the entry-point agent' };
  }
  const found = agents.find(a => a.name === frontMan);
  if (!found) {
    return { id, status: 'fail', message: `front_man "${frontMan}" not found in ${key} list`, file, field: key, fix: `Add an agent named "${frontMan}" or fix the front_man value` };
  }
  return { id, status: 'pass', message: `front agent "${frontMan}" present` };
}

// AL-3c: No duplicate agent names
export function checkNoDuplicates(networkName, networkDef) {
  const id = 'AL-3c';
  const file = `${networkName}.network.json`;
  const { list, key } = networkAgents(networkDef);
  const names = list?.map(a => a.name) ?? [];
  const seen = new Set();
  const dupes = [];
  for (const n of names) { if (seen.has(n)) dupes.push(n); seen.add(n); }
  if (dupes.length) {
    return { id, status: 'fail', message: `Duplicate agent name(s): ${dupes.join(', ')}`, file, field: key, fix: 'Each agent name must be unique within a network' };
  }
  return { id, status: 'pass', message: 'No duplicate agent names' };
}

// AL-3d: Input schemas present on front agent and tools with parameters
export function checkInputSchemas(networkName, networkDef) {
  const id = 'AL-3d';
  const file = `${networkName}.network.json`;
  const missing = [];
  for (const agent of networkAgents(networkDef).list ?? []) {
    // A toolbox agent (build_network.mjs) takes its schema from the site action at runtime.
    if (!agent.function?.parameters && !agent.site_action && !agent.toolbox) {
      missing.push(agent.name);
    }
  }
  if (missing.length) {
    return { id, status: 'warn', message: `Agents missing input schemas: ${missing.join(', ')}`, file, field: 'function.parameters', fix: 'Add a function.parameters JSON Schema to each agent' };
  }
  return { id, status: 'pass', message: 'All agents have input schemas' };
}

// AL-3e: Deprecated "agents" key
export function checkDeprecatedAgentsKey(networkName, networkDef) {
  const id = 'AL-3e';
  const file = `${networkName}.network.json`;
  if (networkAgents(networkDef).deprecated) {
    return { id, status: 'warn', message: `${file} uses deprecated key "agents"; use "tools"`, file, field: 'agents', fix: 'Rename the top-level "agents" key to "tools"' };
  }
  return { id, status: 'pass', message: 'No deprecated "agents" key' };
}
// AL-4: No credentials or key-like strings in published files
export function checkNoCredentials(fileName, text) {
  const id = 'AL-4a';
  for (const pattern of KEY_PATTERNS) {
    if (pattern.test(text)) {
      return { id, status: 'fail', message: `Possible credential found in ${fileName}`, file: fileName, fix: 'Remove any API keys, tokens or secrets from published files' };
    }
  }
  return { id, status: 'pass', message: `No credentials found in ${fileName}` };
}

// AL-4b: External peer URLs and MCP servers listed
// A full partner URL in tools is what the official guide asks for ("How to call another
// site's agents"), so it passes when its origin is declared twice in agent-manifest.json:
// in allowed_peers AND in peer_policy.partners. Every other hardcoded URL still warns.
const originOf = (u) => { try { return new URL(u).origin; } catch { return null; } };
export function declaredPartnerOrigins(manifest) {
  const allowed = new Set((Array.isArray(manifest?.allowed_peers) ? manifest.allowed_peers : []).map(originOf).filter(Boolean));
  const partners = Array.isArray(manifest?.peer_policy?.partners) ? manifest.peer_policy.partners : [];
  return new Set(partners.map((p) => originOf(p?.origin)).filter((o) => o && allowed.has(o)));
}

export function checkExternalPeers(networkName, networkDef, manifest = null) {
  const id = 'AL-4b';
  const declared = declaredPartnerOrigins(manifest);
  // Agents that call external tools but are not site_action are peers
  const unlistedPeers = [];
  const { list: agentList, key } = networkAgents(networkDef);
  for (const agent of agentList ?? []) {
    for (const tool of agent.tools ?? []) {
      if (tool.startsWith('http://') || tool.startsWith('https://')) {
        if (!declared.has(originOf(tool))) unlistedPeers.push(tool);
      }
    }
  }
  if (unlistedPeers.length) {
    return { id, status: 'warn', message: `Hardcoded external URLs in tools list: ${unlistedPeers.join(', ')}`, file: `${networkName}.network.json`, field: `${key}[].tools`, fix: 'Declare the partner origin in allowed_peers and peer_policy.partners, or use links.json for peer references' };
  }
  return { id, status: 'pass', message: 'No hardcoded external peer URLs' };
}

// AL-5: Injection patterns in instructions
export function checkInstructions(networkName, networkDef) {
  const id = 'AL-5';
  const file = `${networkName}.network.json`;
  const { list: agentList, key } = networkAgents(networkDef);
  for (const agent of agentList ?? []) {
    const instr = agent.instructions ?? '';
    for (const pattern of INJECTION_PATTERNS) {
      if (pattern.test(instr)) {
        return { id, status: 'fail', message: `Possible prompt injection in agent "${agent.name}" instructions`, file, field: `${key}[name=${agent.name}].instructions`, fix: 'Remove instructions that override previous context or request credentials' };
      }
    }
  }
  return { id, status: 'pass', message: 'No injection patterns in instructions' };
}

// AL-6a: Write / irreversible actions require confirmation
export function checkWriteActions(networkName, networkDef) {
  const id = 'AL-6a';
  const file = `${networkName}.network.json`;
  const unconfirmed = [];
  for (const agent of networkAgents(networkDef).list ?? []) {
    // Heuristic: description contains write-like words but no requires_confirmation flag
    const desc = (agent.function?.description ?? '').toLowerCase();
    const isWrite = /\b(send|submit|post|delete|create|book|order|pay|purchase|reserve|confirm)\b/.test(desc);
    if (isWrite && agent.site_action && !agent.requires_confirmation) {
      unconfirmed.push(agent.name);
    }
  }
  if (unconfirmed.length) {
    return { id, status: 'warn', message: `Write/irreversible site actions without requires_confirmation: ${unconfirmed.join(', ')}`, file, fix: 'Set requires_confirmation: true on site actions that have side effects' };
  }
  return { id, status: 'pass', message: 'Write actions declare requires_confirmation' };
}

// AL-6b: Private-context fields allowed outward
export function checkPrivateContext(networkName, networkDef) {
  const id = 'AL-6b';
  const SENSITIVE = ['api_key', 'password', 'token', 'secret', 'private_key'];
  const file = `${networkName}.network.json`;
  const policy = networkDef?.sly_data_policy ?? networkDef?.metadata?.sly_data_policy;
  if (!policy) return { id, status: 'warn', message: `${file} has no sly_data_policy — private context handling is unspecified`, file, fix: 'Declare a sly_data_policy to document which fields can flow outbound' };

  const allowed = policy.allow_outbound ?? policy.allow_outbound_to_pharmacies ?? [];
  const foundSensitive = allowed.filter(f => SENSITIVE.includes(f));
  if (foundSensitive.length) {
    return { id, status: 'fail', message: `Sensitive fields allowed outbound: ${foundSensitive.join(', ')}`, file, field: 'sly_data_policy.allow_outbound', fix: 'Never allow api_key, password, or token in outbound sly_data' };
  }
  return { id, status: 'pass', message: 'No sensitive fields in outbound sly_data policy' };
}

// AL-4c: When publisher_funded is true, byok_router must be set and differ from base_url
export function checkPublisherFundedRouter(manifestText) {
  const id = 'AL-4c';
  let manifest;
  try { manifest = JSON.parse(manifestText); } catch { return null; }

  const llm = manifest?.llm_router;
  if (!llm || llm.publisher_funded !== true) {
    return { id, status: 'pass', message: 'No publisher-funded router declared' };
  }

  if (!llm.byok_router) {
    return {
      id, status: 'fail',
      message: 'publisher_funded is true but llm_router.byok_router is not set',
      file: 'agent-manifest.json', field: 'llm_router.byok_router',
      fix: 'Set llm_router.byok_router to a different URL from base_url so visitor BYOK keys have a separate route'
    };
  }

  const normalize = (url) => {
    try {
      const u = new URL(url);
      return `${u.protocol}//${u.hostname}${u.pathname.replace(/\/$/, '')}`;
    } catch {
      return String(url || '').replace(/\/$/, '');
    }
  };

  if (normalize(llm.base_url) === normalize(llm.byok_router)) {
    return {
      id, status: 'fail',
      message: 'publisher_funded is true but byok_router equals base_url — visitor keys would reach the publisher-funded router',
      file: 'agent-manifest.json', field: 'llm_router.byok_router',
      fix: 'Set llm_router.byok_router to a different provider URL (e.g. https://openrouter.ai/api/v1)'
    };
  }

  return {
    id, status: 'pass',
    message: `Publisher-funded router OK — byok_router (${llm.byok_router}) differs from base_url (${llm.base_url})`
  };
}

// AL-4d: A visitor's key goes straight to a provider, never to a host the publisher
// controls (challenge rule: breaking it disqualifies the entry). FAIL when
// byok_router's host is the publisher router's host or account, the site itself,
// a declared peer, or any origin passed in ownOrigins (e.g. CLI --own-origin).
const SHARED_HOST_SUFFIXES = ['workers.dev', 'netlify.app', 'pages.dev', 'vercel.app', 'github.io', 'onrender.com', 'fly.dev'];

function hostOf(url) {
  try { return new URL(url).hostname.toLowerCase(); } catch { return ''; }
}

// The domain one operator controls: the account label on shared hosting
// (ml-router.medicinelink.workers.dev -> medicinelink.workers.dev), else the last two labels.
function operatorDomain(host) {
  const shared = SHARED_HOST_SUFFIXES.find(s => host === s || host.endsWith('.' + s));
  const labels = host.split('.');
  return labels.slice(-(shared ? shared.split('.').length + 1 : 2)).join('.');
}

const isLoopback = (h) => ['localhost', '127.0.0.1', '::1', '[::1]'].includes(h);

export function checkByokRouterNotOurs(manifestText, siteUrl = '', ownOrigins = []) {
  const id = 'AL-4d';
  let manifest;
  try { manifest = JSON.parse(manifestText); } catch { return null; }
  const llm = manifest?.llm_router;
  if (!llm || (!llm.base_url && !llm.byok_router)) {
    return { id, status: 'pass', message: 'No LLM router declared' };
  }
  const field = 'llm_router.byok_router';
  const fix = 'Set llm_router.byok_router to a provider endpoint (e.g. https://openrouter.ai/api/v1), never a host you control';
  if (!llm.byok_router) {
    return { id, status: 'fail', message: 'byok_router is not set, so there is no provider route for visitor keys', file: 'agent-manifest.json', field, fix };
  }
  let byok;
  try { byok = new URL(llm.byok_router); } catch {
    return { id, status: 'fail', message: `byok_router is not a valid URL: ${llm.byok_router}`, file: 'agent-manifest.json', field, fix };
  }
  if (byok.protocol !== 'https:') {
    return { id, status: 'fail', message: `byok_router must use https (got ${byok.protocol})`, file: 'agent-manifest.json', field, fix };
  }
  const byokHost = byok.hostname.toLowerCase();

  const ours = [];
  const add = (url, label, account = false) => {
    const h = hostOf(url);
    if (!h || isLoopback(h)) return;
    ours.push({ host: h, label });
    if (account) ours.push({ host: operatorDomain(h), label: `${label} account` });
  };
  if (llm.base_url && llm.publisher_funded !== false) add(llm.base_url, 'publisher router (base_url)', true);
  add(siteUrl, 'this site');
  for (const p of manifest.allowed_peers ?? []) add(p, 'declared peer');
  for (const o of ownOrigins) add(o, 'own origin');

  const hit = ours.find(o => byokHost === o.host || byokHost.endsWith('.' + o.host));
  if (hit) {
    return {
      id, status: 'fail',
      message: `byok_router host ${byokHost} is ours (${hit.label}: ${hit.host}) — visitor keys would reach a server we control`,
      file: 'agent-manifest.json', field, fix
    };
  }
  return { id, status: 'pass', message: `byok_router host ${byokHost} is a provider, not one of ${ours.length} own hosts checked` };
}

// AL-7 helper: collect all checks for a site
export async function runAllChecks(url, files, opts = {}) {
  const results = [];
  const { manifestText, networks } = files;

  results.push(await checkManifestPresent(url, manifestText));

  if (manifestText) {
    try {
      const manifest = JSON.parse(manifestText);
      results.push(checkNoCredentials('agent-manifest.json', manifestText));
      results.push(checkPublisherFundedRouter(manifestText));
      results.push(checkByokRouterNotOurs(manifestText, url, opts.ownOrigins ?? []));

      for (const net of manifest.networks ?? []) {
        const networkText = networks[net.hocon];
        if (!networkText) {
          results.push({ id: 'AL-3b', status: 'fail', message: `Network file "${net.hocon}" not fetched`, file: net.hocon, fix: 'Ensure the network file is accessible and served with CORS headers' });
          continue;
        }

        try {
          const networkDef = JSON.parse(networkText);
          results.push(checkFrontAgentExists(net.name, networkDef));
          results.push(checkDeprecatedAgentsKey(net.name, networkDef));
          results.push(checkNoDuplicates(net.name, networkDef));
          results.push(checkInputSchemas(net.name, networkDef));
          results.push(checkNoCredentials(net.hocon, networkText));
          results.push(checkExternalPeers(net.name, networkDef, manifest));
          results.push(checkInstructions(net.name, networkDef));
          results.push(checkWriteActions(net.name, networkDef));
          results.push(checkPrivateContext(net.name, networkDef));
        } catch (e) {
          results.push({ id: 'AL-3b', status: 'fail', message: `${net.hocon} is not valid JSON: ${e.message}`, file: net.hocon });
        }
      }
    } catch { }
  }

  return results;
}
