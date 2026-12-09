# nsdeploy Browser Runtime — API Notes

Source: `agentic-web` repo (cognizant-ai-labs/agentic-web), commit Nov 11 2026 (nsdeploy commit `53a787c`).
Runtime files live in `skills/agentify-website/runtime/`. Copy the whole folder unchanged into each site.

---

## 1. Booting the runtime

```js
import { boot } from './runtime/index.js';

const booted = await boot('#agent-app', {
  originUrl: new URL('./', import.meta.url).href,       // folder containing agent-manifest.json
  sandboxWorkerUrl: new URL('runtime/sandbox-worker.js', import.meta.url).href,
});

// booted.engine  — the Engine instance
// booted.trace   — TraceBus for subscribing to events
// booted.actions — { register(def), refreshHostForms() }
// window.__nsweb — same object, exposed for debugging
```

`boot()` reads `agent-manifest.json` from `originUrl`, loads the network, compiles it, and mounts the full chat widget inside the DOM element matched by the selector.

---

## 2. Loading a network

The engine automatically loads the top network on `boot()`:

```js
const { manifest } = await engine.loadTop();
```

`loadTop()` fetches `{originUrl}/agent-manifest.json`, reads `networks[0]`, then fetches `{originUrl}/{networks[0].hocon}` (the `.network.json` file) and validates it. Validation rejects malformed structures, missing agents, duplicate names, unreachable front_man, before any model calls.

---

## 3. Sending a message / running a session

The runtime manages the conversation. User input goes through the chat widget UI mounted by `mountApp()`. There is no public `sendMessage(text)` API in the standard boot path — the runtime owns the chat input.

To hook into the flow:
```js
booted.engine.onActionConfirm = async (items) => { /* custom confirm dialog */ return true/false; };
booted.engine.onConsent      = async (info)  => { /* custom consent UI */; return defaultConsent(info); };
```

`onConsent` fires before any third-party origin contact. `info` has `{ origin, label, request }`. Return `"allow"`, `"always"`, or `"decline"`. Returning nothing means allow.

---

## 4. Registering site actions

Site actions are JavaScript functions the model can call as `website_<name>` tools.

**In `site-actions.js`** (loaded by manifest `actions.module`):
```js
export function registerActions(actions) {
  actions.register({
    name: 'get_stock',
    description: 'Look up medicine stock …',
    effect: 'read',           // 'read' | 'write' | 'irreversible'
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: { medicine: { type: 'string' } },
      required: ['medicine'],
    },
    execute: async ({ medicine }) => {
      const r = await fetch('./stock.json');
      const data = await r.json();
      return data.items.filter(i => i.medicine_name.toLowerCase().includes(medicine.toLowerCase()));
    },
  });
}
```

**In `agent-manifest.json`**:
```json
{
  "actions": {
    "version": 1,
    "module": "./site-actions.js",
    "bridge": "./bridge/action-bridge.html",
    "agentTools": ["get_stock"]   // names listed here become website_* tools
  }
}
```

The runtime adds `website_get_stock` to every agent's available tools in the local network. Agents list peer URLs in their `tools` array; local `website_*` tools are added automatically — do NOT put them in the network's `tools` arrays.

`effect: "irreversible"` makes the runtime show a confirmation dialog before execution. `"read"` and `"write"` run immediately (or with the runtime's generic review for `"write"`).

---

## 5. Referencing a peer network by URL

A peer is a network hosted at another origin. Reference it by URL in the calling agent's `tools` array inside the network JSON:

```json
{
  "tools": [{
    "name": "coordinator",
    "tools": ["https://pharmacy-site.netlify.app/pharmacy"]
  }]
}
```

URL convention: `{origin}/{network_name}` — the last path segment is the **exact network name** the runtime must find in the peer's `agent-manifest.json`.

**The calling site's `agent-manifest.json` must list the peer's origin in `allowed_peers`:**
```json
{ "allowed_peers": ["https://pharmacy-site.netlify.app"] }
```

Without this, `peer_policy: {mode: "closed"}` causes the runtime to refuse the call.

---

## 6. How the runtime resolves and runs a peer

1. Checks `allowed_peers` / `peer_policy` — refuses if not allowed.
2. Shows a **consent card** to the visitor (origin, label from `link_labels`, first 140 chars of request).
3. If user approves, fetches `{origin}/agent-manifest.json`.
4. Finds the entry whose `name` exactly matches the last path segment of the peer URL.
5. Fetches the `.network.json` file referenced by `hocon`.
6. Validates the network definition.
7. Loads `bridge/action-bridge.html` in a **hidden iframe** on the peer's origin.
8. The bridge iframe loads `bridge/agent-manifest.json`, which loads `bridge/bridge-actions.js`.
9. `bridge-actions.js` registers shared read actions with `callerOrigins` listing permitted origins.
10. The runtime runs the peer's front_man agent locally (in the caller's browser, on the caller's key).
11. When the peer's agent calls `website_<name>`, the runtime executes it in the bridge iframe via postMessage.
12. Result returned to calling agent. **API key never sent to the peer origin.**

Peer writes (effect: "irreversible") open a **popup window** on the peer's origin rather than an iframe.

---

## 7. Consent events

The runtime fires consent before:
- Third-party manifest fetch
- Peer-network invocation
- External MCP tool calls

```js
engine.onConsent = async (info) => {
  // info.origin  — the third-party origin
  // info.label   — name from link_labels or derived from origin
  // info.request — first 140 chars of the request being sent
  return "allow";   // or "always" (remember for session) or "decline"
};
```

A declined consent returns `"The user declined"` to the calling agent and nothing is sent to the peer origin.

---

## 8. Trace events

```js
booted.trace.on('*', event => console.log(event));
```

Events include: model calls, tool calls, peer network loads, errors, consent decisions. Available in the runtime's `⚙ Developer log` panel (inside the chat widget's AI model settings).

---

## 9. Key stays in the browser — BYOK rules

- The API key is stored in `localStorage` via `runtime/byok.js`. It is never placed in URLs, manifests, prompts, action arguments, or peer requests.
- For BYOK: set `llm_router.byok_router` in `agent-manifest.json` to the provider's base URL (e.g. `https://openrouter.ai/api/v1`).
- The runtime uses the visitor's saved key automatically; no key → chat shows "API key required".
- When calling a peer network, the peer runs on **the caller's key**. The peer site never sees the key.

---

## 10. `links.json` format (spec)

`links.json` lists this site's own exported networks. It is **not** a URL map to peer networks (that goes in the network's `tools` array).

```json
{
  "version": 1,
  "networks": {
    "my_network_name": {}
  }
}
```

---

## 11. `agent-manifest.json` required fields summary

| Field | Purpose |
|---|---|
| `brand` | Display name for the site |
| `networks[].name` | Network name (must match last path segment of peer URL) |
| `networks[].front_man` | Entry-point agent name |
| `networks[].hocon` | Path to the `.network.json` file |
| `llm_router.byok_router` | Provider URL for visitor keys |
| `allowed_peers` | Origins this site may contact (closed mode) |
| `deployment.mode` | `"static"` for Netlify/CDN |
| `actions.module` | Path to `site-actions.js` |
| `actions.bridge` | Path to `bridge/action-bridge.html` |
| `actions.agentTools` | Action names offered as `website_*` tools |

---

## 12. `network.json` required structure

```json
{
  "metadata": { "description": "…" },
  "llm_config": { "model_name": "openai/gpt-4o-mini" },
  "max_steps": 12,
  "tools": [
    {
      "name": "agent_name",
      "function": { "description": "…", "parameters": { … } },
      "instructions": "…",
      "tools": ["other_local_agent", "https://peer.example/peer_network"]
    }
  ]
}
```

**Key:** top-level key is `tools`, not `agents`. Local site_actions (website_*) are NOT listed here.

---

## 13. Bridge files

Required for a site to be called as a peer:

```
bridge/
├── action-bridge.html   — loads ../runtime/action-bridge.js
├── agent-manifest.json  — {"networks":[{"name":"..."}],"actions":{"version":1,"module":"./bridge-actions.js"}}
└── bridge-actions.js    — exports registerActions(actions), registers shared reads with callerOrigins
```

The bridge HTML **must not have** `X-Frame-Options: DENY`. Netlify's default global header blocks framing — add a specific override for `/bridge/*` that omits that header.
