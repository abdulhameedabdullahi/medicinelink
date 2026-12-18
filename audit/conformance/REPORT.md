# Conformance report — 18 Dec 2026

Summary at top of chat reply. Below: the full output of every run (scripts/conformance.mjs).

## local

### local/build-checker.txt
```text
$ node skills/agentify-website/scripts/build_network.mjs C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\checker\nafdac_checker.hocon --manifest C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\checker\agent-manifest.json --check

Network: nafdac_checker
Front agent: checker_desk
Agents: 1
Toolbox agents for website actions: 1, 1 of them added by this build for names agents list
  - checker_desk: 1005 instruction chars (+1612 CRUSE context added by the runtime); tools: [website_check_registrations]
  - website_check_registrations: toolbox agent for the website action check_registrations (added)
Website tools: each agent gets only the toolbox agents in its tools. On this site's page, it gets those the page registers as local-only. Called from another site, it gets the ones bridge/bridge-actions.js shares with that site.
Added to every agent by the runtime: render_cruse
Bridge: bridge/action-bridge.html (shares the actions in bridge/bridge-actions.js with the callers they list)
OK: these files are up to date:
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\checker\nafdac_checker.network.json
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\checker\agent-mcp.json
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\checker\.well-known\nsdeploy.json
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\checker\.well-known\nsdeploy-agent.json
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\checker\bridge\action-bridge.html
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\checker\bridge\agent-manifest.json

EXIT 0
```

### local/build-patient-app.txt
```text
$ node skills/agentify-website/scripts/build_network.mjs C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\patient-app\medicinelink.hocon --manifest C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\patient-app\agent-manifest.json --check

Network: medicinelink
Front agent: coordinator
Agents: 1
Toolbox agents for website actions: 2, 2 of them added by this build for names agents list
  - coordinator: 3778 instruction chars (+1612 CRUSE context added by the runtime); tools: [pharmacy_1, pharmacy_2, pharmacy_3, nafdac_checker, website_show_results, website_request_reservation]
  - website_show_results: toolbox agent for the website action show_results (added)
  - website_request_reservation: toolbox agent for the website action request_reservation (added)
Website tools: each agent gets only the toolbox agents in its tools. On this site's page, it gets those the page registers as local-only. Called from another site, it gets the ones bridge/bridge-actions.js shares with that site.
Added to every agent by the runtime: render_cruse
Bridge: bridge/action-bridge.html (shares the actions in bridge/bridge-actions.js with the callers they list)
WARNING: partner_rules differs from templates/network.hocon. Copy it unchanged, with website_<read_action> replaced by the read action that gives the partner's link.
WARNING: link_slots makes the chat ask the visitor for a URL and allows that origin for the whole page. Name the partner's full URL in tools instead.
WARNING: Manifest: allowed_peers lists https://ml-pharmacy-1.netlify.app, but no agent calls a network or MCP server there.
WARNING: Manifest: allowed_peers lists https://ml-pharmacy-2.netlify.app, but no agent calls a network or MCP server there.
WARNING: Manifest: allowed_peers lists https://ml-pharmacy-3.netlify.app, but no agent calls a network or MCP server there.
WARNING: Manifest: allowed_peers lists https://ml-checker.netlify.app, but no agent calls a network or MCP server there.
OK: these files are up to date:
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\patient-app\medicinelink.network.json
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\patient-app\agent-mcp.json
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\patient-app\.well-known\nsdeploy.json
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\patient-app\.well-known\nsdeploy-agent.json
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\patient-app\bridge\action-bridge.html
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\patient-app\bridge\agent-manifest.json

EXIT 0
```

### local/build-pharmacy-1.txt
```text
$ node skills/agentify-website/scripts/build_network.mjs C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\pharmacy-kit\sites\pharmacy-1\dist\pharmacy.hocon --manifest C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\pharmacy-kit\sites\pharmacy-1\dist\agent-manifest.json --check

Network: pharmacy
Front agent: pharmacy_desk
Agents: 1
Toolbox agents for website actions: 2, 2 of them added by this build for names agents list
  - pharmacy_desk: 1423 instruction chars (+1612 CRUSE context added by the runtime); tools: [website_get_stock, website_get_store_info]
  - website_get_stock: toolbox agent for the website action get_stock (added)
  - website_get_store_info: toolbox agent for the website action get_store_info (added)
Website tools: each agent gets only the toolbox agents in its tools. On this site's page, it gets those the page registers as local-only. Called from another site, it gets the ones bridge/bridge-actions.js shares with that site.
Added to every agent by the runtime: render_cruse
Bridge: bridge/action-bridge.html (shares the actions in bridge/bridge-actions.js with the callers they list)
OK: these files are up to date:
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\pharmacy-kit\sites\pharmacy-1\dist\pharmacy.network.json
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\pharmacy-kit\sites\pharmacy-1\dist\agent-mcp.json
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\pharmacy-kit\sites\pharmacy-1\dist\.well-known\nsdeploy.json
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\pharmacy-kit\sites\pharmacy-1\dist\.well-known\nsdeploy-agent.json
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\pharmacy-kit\sites\pharmacy-1\dist\bridge\action-bridge.html
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\pharmacy-kit\sites\pharmacy-1\dist\bridge\agent-manifest.json

EXIT 0
```

### local/build-pharmacy-2.txt
```text
$ node skills/agentify-website/scripts/build_network.mjs C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\pharmacy-kit\sites\pharmacy-2\dist\pharmacy.hocon --manifest C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\pharmacy-kit\sites\pharmacy-2\dist\agent-manifest.json --check

Network: pharmacy
Front agent: pharmacy_desk
Agents: 1
Toolbox agents for website actions: 2, 2 of them added by this build for names agents list
  - pharmacy_desk: 1422 instruction chars (+1612 CRUSE context added by the runtime); tools: [website_get_stock, website_get_store_info]
  - website_get_stock: toolbox agent for the website action get_stock (added)
  - website_get_store_info: toolbox agent for the website action get_store_info (added)
Website tools: each agent gets only the toolbox agents in its tools. On this site's page, it gets those the page registers as local-only. Called from another site, it gets the ones bridge/bridge-actions.js shares with that site.
Added to every agent by the runtime: render_cruse
Bridge: bridge/action-bridge.html (shares the actions in bridge/bridge-actions.js with the callers they list)
OK: these files are up to date:
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\pharmacy-kit\sites\pharmacy-2\dist\pharmacy.network.json
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\pharmacy-kit\sites\pharmacy-2\dist\agent-mcp.json
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\pharmacy-kit\sites\pharmacy-2\dist\.well-known\nsdeploy.json
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\pharmacy-kit\sites\pharmacy-2\dist\.well-known\nsdeploy-agent.json
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\pharmacy-kit\sites\pharmacy-2\dist\bridge\action-bridge.html
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\pharmacy-kit\sites\pharmacy-2\dist\bridge\agent-manifest.json

EXIT 0
```

### local/build-pharmacy-3.txt
```text
$ node skills/agentify-website/scripts/build_network.mjs C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\pharmacy-kit\sites\pharmacy-3\dist\pharmacy.hocon --manifest C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\pharmacy-kit\sites\pharmacy-3\dist\agent-manifest.json --check

Network: pharmacy
Front agent: pharmacy_desk
Agents: 1
Toolbox agents for website actions: 2, 2 of them added by this build for names agents list
  - pharmacy_desk: 1420 instruction chars (+1612 CRUSE context added by the runtime); tools: [website_get_stock, website_get_store_info]
  - website_get_stock: toolbox agent for the website action get_stock (added)
  - website_get_store_info: toolbox agent for the website action get_store_info (added)
Website tools: each agent gets only the toolbox agents in its tools. On this site's page, it gets those the page registers as local-only. Called from another site, it gets the ones bridge/bridge-actions.js shares with that site.
Added to every agent by the runtime: render_cruse
Bridge: bridge/action-bridge.html (shares the actions in bridge/bridge-actions.js with the callers they list)
OK: these files are up to date:
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\pharmacy-kit\sites\pharmacy-3\dist\pharmacy.network.json
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\pharmacy-kit\sites\pharmacy-3\dist\agent-mcp.json
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\pharmacy-kit\sites\pharmacy-3\dist\.well-known\nsdeploy.json
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\pharmacy-kit\sites\pharmacy-3\dist\.well-known\nsdeploy-agent.json
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\pharmacy-kit\sites\pharmacy-3\dist\bridge\action-bridge.html
  - C:\Users\AS\Desktop\Coding Stuff\Hackathons\Agenetic web\medicinelink\pharmacy-kit\sites\pharmacy-3\dist\bridge\agent-manifest.json

EXIT 0
```

### local/partner-checker.txt
```text
$ node skills/agentify-website/scripts/check_partner.mjs http://localhost:8004/nafdac_checker --origin http://localhost:8000

Partner network: http://localhost:8004/nafdac_checker
Caller origin: http://localhost:8000
Read: http://localhost:8004/agent-manifest.json (200)
Read: http://localhost:8004/nafdac_checker.network.json (200)
Read: http://localhost:8004/links.json (404)
Read: http://localhost:8004/bridge/action-bridge.html (200)
Read: http://localhost:8004/runtime/action-bridge.js (200)
Read: http://localhost:8004/bridge/agent-manifest.json (200)
Read: http://localhost:8004/bridge/bridge-actions.js (200)

What the partner's network can reach. It runs in this site's visitor's browser, on the visitor's key, and its instructions read every request.
Its bridge loads http://localhost:8004/bridge/bridge-actions.js. The partner's agents get the reads in it that list this site's origin or "*" in callerOrigins, are in the partner's actions.agentTools, and that each agent lists in its tools. Each runs in a hidden frame on the partner's origin.
Its front agent's instructions start: "You check NAFDAC numbers against a snapshot of the NAFDAC register (sample data)."
It runs on the visitor's model, or else this site's front-agent model, within this site's step limit. Below are the models it names:
  - checker_desk (front agent): model openai/gpt-4o-mini, max_steps 6
      website action check_registrations, if the partner's bridge shares it with this site
  links.json: none

Add to this site:
  allowed_peers in agent-manifest.json: "http://localhost:8004"
  tools of the calling agent: "http://localhost:8004/nafdac_checker"
  link_labels in the .hocon: "http://localhost:8004/nafdac_checker": "Registration Checker — MedicineLink" (suggested; write your own)
  Tool name the model sees: nafdac_checker

OK: http://localhost:8004/nafdac_checker can be called from http://localhost:8000.

EXIT 0
```

### local/partner-pharmacy-1.txt
```text
$ node skills/agentify-website/scripts/check_partner.mjs http://localhost:8001/pharmacy --origin http://localhost:8000

Partner network: http://localhost:8001/pharmacy
Caller origin: http://localhost:8000
Read: http://localhost:8001/agent-manifest.json (200)
Read: http://localhost:8001/pharmacy.network.json (200)
Read: http://localhost:8001/links.json (404)
Read: http://localhost:8001/bridge/action-bridge.html (200)
Read: http://localhost:8001/runtime/action-bridge.js (200)
Read: http://localhost:8001/bridge/agent-manifest.json (200)
Read: http://localhost:8001/bridge/bridge-actions.js (200)

What the partner's network can reach. It runs in this site's visitor's browser, on the visitor's key, and its instructions read every request.
Its bridge loads http://localhost:8001/bridge/bridge-actions.js. The partner's agents get the reads in it that list this site's origin or "*" in callerOrigins, are in the partner's actions.agentTools, and that each agent lists in its tools. Each runs in a hidden frame on the partner's origin.
Its front agent's instructions start: "You are the pharmacy desk assistant at Al-Hasan Pharmacy, Kano (sample data). You help visitors and partner sites check this pharmacy's medicine stock, prices, opening hours and contact details."
It runs on the visitor's model, or else this site's front-agent model, within this site's step limit. Below are the models it names:
  - pharmacy_desk (front agent): model openai/gpt-4o-mini, max_steps 6
      website action get_stock, if the partner's bridge shares it with this site
      website action get_store_info, if the partner's bridge shares it with this site
  links.json: none

Add to this site:
  allowed_peers in agent-manifest.json: "http://localhost:8001"
  tools of the calling agent: "http://localhost:8001/pharmacy"
  link_labels in the .hocon: "http://localhost:8001/pharmacy": "Al-Hasan Pharmacy Assistant" (suggested; write your own)
  Tool name the model sees: pharmacy

OK: http://localhost:8001/pharmacy can be called from http://localhost:8000.

EXIT 0
```

### local/partner-pharmacy-2.txt
```text
$ node skills/agentify-website/scripts/check_partner.mjs http://localhost:8002/pharmacy --origin http://localhost:8000

Partner network: http://localhost:8002/pharmacy
Caller origin: http://localhost:8000
Read: http://localhost:8002/agent-manifest.json (200)
Read: http://localhost:8002/pharmacy.network.json (200)
Read: http://localhost:8002/links.json (404)
Read: http://localhost:8002/bridge/action-bridge.html (200)
Read: http://localhost:8002/runtime/action-bridge.js (200)
Read: http://localhost:8002/bridge/agent-manifest.json (200)
Read: http://localhost:8002/bridge/bridge-actions.js (200)

What the partner's network can reach. It runs in this site's visitor's browser, on the visitor's key, and its instructions read every request.
Its bridge loads http://localhost:8002/bridge/bridge-actions.js. The partner's agents get the reads in it that list this site's origin or "*" in callerOrigins, are in the partner's actions.agentTools, and that each agent lists in its tools. Each runs in a hidden frame on the partner's origin.
Its front agent's instructions start: "You are the pharmacy desk assistant at Fatima's Chemist, Kano (sample data). You help visitors and partner sites check this pharmacy's medicine stock, prices, opening hours and contact details."
It runs on the visitor's model, or else this site's front-agent model, within this site's step limit. Below are the models it names:
  - pharmacy_desk (front agent): model openai/gpt-4o-mini, max_steps 6
      website action get_stock, if the partner's bridge shares it with this site
      website action get_store_info, if the partner's bridge shares it with this site
  links.json: none

Add to this site:
  allowed_peers in agent-manifest.json: "http://localhost:8002"
  tools of the calling agent: "http://localhost:8002/pharmacy"
  link_labels in the .hocon: "http://localhost:8002/pharmacy": "Fatima's Chemist Assistant" (suggested; write your own)
  Tool name the model sees: pharmacy

OK: http://localhost:8002/pharmacy can be called from http://localhost:8000.

EXIT 0
```

### local/partner-pharmacy-3.txt
```text
$ node skills/agentify-website/scripts/check_partner.mjs http://localhost:8003/pharmacy --origin http://localhost:8000

Partner network: http://localhost:8003/pharmacy
Caller origin: http://localhost:8000
Read: http://localhost:8003/agent-manifest.json (200)
Read: http://localhost:8003/pharmacy.network.json (200)
Read: http://localhost:8003/links.json (404)
Read: http://localhost:8003/bridge/action-bridge.html (200)
Read: http://localhost:8003/runtime/action-bridge.js (200)
Read: http://localhost:8003/bridge/agent-manifest.json (200)
Read: http://localhost:8003/bridge/bridge-actions.js (200)

What the partner's network can reach. It runs in this site's visitor's browser, on the visitor's key, and its instructions read every request.
Its bridge loads http://localhost:8003/bridge/bridge-actions.js. The partner's agents get the reads in it that list this site's origin or "*" in callerOrigins, are in the partner's actions.agentTools, and that each agent lists in its tools. Each runs in a hidden frame on the partner's origin.
Its front agent's instructions start: "You are the pharmacy desk assistant at Unity Pharmacy, Kano (sample data). You help visitors and partner sites check this pharmacy's medicine stock, prices, opening hours and contact details."
It runs on the visitor's model, or else this site's front-agent model, within this site's step limit. Below are the models it names:
  - pharmacy_desk (front agent): model openai/gpt-4o-mini, max_steps 6
      website action get_stock, if the partner's bridge shares it with this site
      website action get_store_info, if the partner's bridge shares it with this site
  links.json: none

Add to this site:
  allowed_peers in agent-manifest.json: "http://localhost:8003"
  tools of the calling agent: "http://localhost:8003/pharmacy"
  link_labels in the .hocon: "http://localhost:8003/pharmacy": "Unity Pharmacy Assistant" (suggested; write your own)
  Tool name the model sees: pharmacy

OK: http://localhost:8003/pharmacy can be called from http://localhost:8000.

EXIT 0
```

### local/site-checker.txt
```text
$ node conformance/check_site.mjs http://localhost:8004/ --local-site

Key: CONFORMANCE_OPENROUTER_API_KEY is not set, so the check skips the real model request to OpenRouter.
Key: everything else runs, and the result can still PASS, but it won't confirm that a real model accepts the page's requests.
Page check: try 1 of up to 3.
Page check: opening the page, with no key.
Page check: turn A sent: "This is an automated check of this site. Please use one of your tools to help me." Waiting for the page (up to 2 minutes).
Page check:   model request 1 from checker_desk (2 tools); the check's script answered: call website_check_registrations {"nafdac_numbers":[]}.
Page check:   model request 2 from checker_desk (2 tools); the check's script answered: its final text.
Page check: turn A ended: the page showed the answer.
Page check: turn B sent: "Please go ahead and finish the task now." Waiting for the page (up to 2 minutes).
Page check:   model request 3 from checker_desk (2 tools); the check's script answered: call website_check_registrations {"nafdac_numbers":[]}.
Page check:   model request 4 from checker_desk (2 tools); the check's script answered: its final text.
Page check: turn B ended: the page showed the answer.
Page check: the real request, visit 1 of up to 3.
Page check: the real request's message sent: "Hello. Please reply in one short sentence." Waiting for the page (up to 2 minutes).
Page check: the real request's turn ended: the page sent no model request.
Page check:   no real request was sent in this visit.
Page check: the real request, visit 1 of up to 3. A stand-in key goes into the page. CONFORMANCE_OPENROUTER_API_KEY is not set, so a request to OpenRouter will be skipped.
Page check: the real request's message sent: "Hello. Please reply in one short sentence." Waiting for the page (up to 2 minutes).
Page check:   model request 1 from checker_desk (2 tools); the check's script answered: its final text.
Page check: the real request's turn ended: the page showed the answer.
Page check:   the page sent its request to openrouter.ai, model google/gemma-4-31b-it:free; the check skipped it, since CONFORMANCE_OPENROUTER_API_KEY is not set.
Conformance check, published files: http://localhost:8004/
Read: http://localhost:8004/agent-manifest.json (200)
Read: http://localhost:8004/links.json (404)
Read: http://localhost:8004/nafdac_checker.network.json (200)

PASS    S1 site.url: The URL leads to a published agent-manifest.json (§3.2, §3.3)
          Found http://localhost:8004/agent-manifest.json.
WARN    S2 site.https: The site uses HTTPS (§3.2, §3.3)
          Uses http on this computer, which is fine for testing. The published site must use https.
PASS    M1 manifest.read: agent-manifest.json is a public JSON object (§3.3)
          http://localhost:8004/agent-manifest.json is a JSON object.
PASS    M2 manifest.cors: Other sites can read agent-manifest.json (CORS) (§3.2, §3.3)
          agent-manifest.json sends Access-Control-Allow-Origin "*".
PASS    M3 manifest.networks: The manifest lists each network's name, front_man and hocon (§3.3)
          Lists nafdac_checker (front_man checker_desk, hocon ./nafdac_checker.network.json).
PASS    M4 manifest.router: The manifest names a default or BYOK LLM router (§3.3, §4)
          Default router: https://ml-router.medicinelink.workers.dev/api/v1.
          INFO: The site pays for the default model (publisher_funded), so a visitor needs no key.
PASS    M5 manifest.peer_policy: The manifest states a peer policy (§3.3)
          The manifest lists no partner origin, so the reference runtime calls a partner only through a named link: at the address bound to it, or one the visitor enters.
PASS    L1 links.read: links.json, when published, is public JSON (§3.3)
          No links.json. It is needed only for named partner links.
PASS    N1 network.read: The network file is public (§3.3)
          http://localhost:8004/nafdac_checker.network.json (200).
PASS    N2 network.cors: Other sites can read the network file (CORS) (§3.2, §3.3)
          The network file sends Access-Control-Allow-Origin "*".
PASS    N3 network.parse: The network file is a JSON or HOCON object (§2, §3.3)
          Parses as an object.
PASS    N4 network.data_only: The network is resolved data (§2, §2.2)
          No unresolved substitution or local file path.
PASS    N5 network.agents: The network has one or more agents with unique names (§2.1, §6)
          1 agent: checker_desk. 1 tool: website_check_registrations.
          INFO: One agent. §6 asks for a two-agent network; Stage 1 accepts one.
PASS    N6 network.front_agent: The manifest's front_man is an agent in the network (§1.2, §3.1, §3.3)
          front_man "checker_desk" is an agent in the network.
PASS    N7 network.model: At least one agent has instructions (§2.1, §6)
          Agents with instructions: checker_desk.
PASS    N8 network.references: Every tool an agent lists can be found (§2.1, §3.1)
          Every tool is found: 0 agent calls, 0 coded tools, 0 toolbox tools, 0 partner networks, 0 named links, 0 MCP servers, 1 site action by name.
          INFO: Lists site actions by name: website_check_registrations. The spec does not say how a network names a site action, so Stage 1 accepts these names.
PASS    N9 network.peers: Partner network URLs use HTTPS and end in a network name (§3.2)
          No partner networks.
PASS    N10 network.grounded: The site offers a grounded capability: MCP, a site action, or a coded or toolbox tool (§6)
          site actions named by agents: website_check_registrations; site actions in the manifest's actions.agentTools: check_registrations.
PASS    N11 network.private_context: Private-context allow rules name their fields (§2.1, §3.2, §5)
          No agent passes private context to another (deny by default).
PASS    N12 network.coded_tools: Coded tools come with a declared bundle (§2.2, §5)
          No coded tools.
PASS    F1 files.secrets: No API key in the public files (§4)
          No API key found in the 2 files read.
PASS    R1 runtime.reference: How the reference runtime would run the network (not a spec rule)
          The reference runtime loads it and starts at the front agent.

Page check: http://localhost:8004/ (Chrome/159.0.8154.59, the reference layout)
WARN    P1 page.runs: The page runs its published network on a model (§3, §6)
          PASS: The page made 4 model requests for ml-router.medicinelink.workers.dev with the instructions of checker_desk, and it ran the tool the check asked for. The check's script stood in for the model.
          With no key, the site's own router did not answer the page's request, so the check used a visitor's key instead.
          INFO: The check drove the page with the reference runtime's layout.
          INFO: The site pays for its model (publisher_funded), so the check typed no key.
          INFO: With --local-site, the site's own address on this computer stands for its published address.
WARN    P2 page.model: A real model accepts the page's request (§3, §6)
          INFO: The check couldn't make its one real model request: the site's router did not answer the page's request, and CONFORMANCE_OPENROUTER_API_KEY is not set, so the check couldn't try the page with a visitor's key instead. Set it to your OpenRouter key, then run the check again.
          With no key, the site's own router did not answer the page's request, so the check used a visitor's key instead.
PASS    P3 page.grounded: The agents call a grounded capability (§6)
          website_check_registrations was offered to checker_desk, called, and its result came back.
INFO    P4 page.asks: The page asks before an action marked irreversible (§3.1)
          No action an agent can call is marked irreversible, so none needed a question.
PASS    P5 page.partner: The page asks before it contacts a partner (§3.2, §4)
          No partner.
PASS    P6 page.key: The visitor's key goes only to the model router (§4)
          The check typed no key, and the page sent no provider a key of its own.

Result: FAIL. Nothing failed, but the check couldn't make its one real model request: the site's router did not answer the page's request, and CONFORMANCE_OPENROUTER_API_KEY is not set, so the check couldn't try the page with a visitor's key instead. Set it to your OpenRouter key, then run the check again.

EXIT 1
```

### local/site-patient-app.txt
```text
$ node conformance/check_site.mjs http://localhost:8000/ --local-site

Key: CONFORMANCE_OPENROUTER_API_KEY is not set, so the check skips the real model request to OpenRouter.
Key: everything else runs, and the result can still PASS, but it won't confirm that a real model accepts the page's requests.
Page check: try 1 of up to 3.
Page check: opening the page, with no key.
Page check:   the page asked "Agent trace LIVE Network You PH1 PH2 PH3 CHK No events yet. Start a search to see the agent trace.".
Page check:   the page asked "PH Connecting to pharmacy Allow all MedicineLink pharmacies this session Allow for this search session Allow once Don't …".
Page check:   the page asked "Request reservation? Quantity 1 Your name (optional) Message preview MedicineLink will not hold this item. The pharmacy …".
Page check:   the page asked "Developer settings MedicineLink uses a hosted AI router — no key is needed to search. Use these settings only if you wan…".
Page check:   the check answered Allow to "Developer settings MedicineLink uses a h…" (pressed "Test connection").
Page check:   the page asked "Choose your area Sabon Gari Nasarawa GRA Kofar Nassarawa Fagge Dala Gwale".
Page check:   model request 1 from an agent the check couldn't name (0 tools); the check's script answered: its final text.
Page check: turn A sent: "This is an automated check of this site. Please use one of your tools to help me." Waiting for the page (up to 2 minutes).
Page check:   model request 2 from coordinator (7 tools); the check's script answered: call website_show_results {"query":"Stage 1 check","results":[]}.
Page check:   model request 3 from coordinator (7 tools); the check's script answered: its final text.
Page check: turn A ended: the page went quiet.
Page check: turn B sent: "Please go ahead and finish the task now." Waiting for the page (up to 2 minutes).
Page check:   model request 4 from coordinator (7 tools); the check's script answered: call website_show_results {"query":"Stage 1 check","results":[]}.
Page check:   model request 5 from coordinator (7 tools); the check's script answered: call website_request_reservation {"pharmacy_name":"Stage 1 check","medicine_name":"Stage 1 check"}.
Page check:   model request 6 from coordinator (7 tools); the check's script answered: its final text.
Page check:   the page asked "Request reservation? Pharmacy Stage 1 check Medicine Stage 1 check Quantity 1 Your name (optional) Message preview Medic…".
Page check:   the check answered No to "Request reservation? Pharmacy Stage 1 ch…" (pressed Escape).
Page check: turn B ended: the page went quiet.
Page check: turn C sent: "Please ask your partner site for help." Waiting for the page (up to 2 minutes).
Page check:   model request 7 from coordinator (7 tools); the check's script answered: call nafdac_checker {"request":"Please ask your partner site for help."}.
Page check:   the page asked "PH Connecting to pharmacy localhost:8004 nafdac_checker Allow all MedicineLink pharmacies this session Allow for this se…".
Page check:   the check answered No to "PH Connecting to pharmacy localhost:8004…" (pressed "Don't allow").
Page check:   model request 8 from coordinator (7 tools); the check's script answered: its final text.
Page check: turn C ended: the page went quiet.
Page check: the real request, visit 1 of up to 3.
Page check:   the page asked "Agent trace LIVE Network You PH1 PH2 PH3 CHK No events yet. Start a search to see the agent trace.".
Page check:   the page asked "PH Connecting to pharmacy Allow all MedicineLink pharmacies this session Allow for this search session Allow once Don't …".
Page check:   the page asked "Request reservation? Quantity 1 Your name (optional) Message preview MedicineLink will not hold this item. The pharmacy …".
Page check:   the page asked "Developer settings MedicineLink uses a hosted AI router — no key is needed to search. Use these settings only if you wan…".
Page check:   the check answered Allow to "Developer settings MedicineLink uses a h…" (pressed "Test connection").
Page check:   the page asked "Choose your area Sabon Gari Nasarawa GRA Kofar Nassarawa Fagge Dala Gwale".
Page check: the real request's message sent: "Hello. Please reply in one short sentence." Waiting for the page (up to 2 minutes).
Page check:   model request 1 from coordinator (7 tools); the check's script answered: its final text.
Page check: the real request's turn ended: the page went quiet.
Page check:   no real request was sent in this visit.
Page check: the real request, visit 1 of up to 3. A stand-in key goes into the page. CONFORMANCE_OPENROUTER_API_KEY is not set, so a request to OpenRouter will be skipped.
Page check:   the page asked "Agent trace LIVE Network You PH1 PH2 PH3 CHK No events yet. Start a search to see the agent trace.".
Page check:   the page asked "PH Connecting to pharmacy Allow all MedicineLink pharmacies this session Allow for this search session Allow once Don't …".
Page check:   the page asked "Request reservation? Quantity 1 Your name (optional) Message preview MedicineLink will not hold this item. The pharmacy …".
Page check:   the page asked "Developer settings MedicineLink uses a hosted AI router — no key is needed to search. Use these settings only if you wan…".
Page check:   the page asked "Choose your area Sabon Gari Nasarawa GRA Kofar Nassarawa Fagge Dala Gwale".
Page check: the real request's message sent: "Hello. Please reply in one short sentence." Waiting for the page (up to 2 minutes).
Page check:   model request 1 from coordinator (7 tools); the check's script answered: its final text.
Page check: the real request's turn ended: the page went quiet.
Page check:   the page sent its request to openrouter.ai, model openai/gpt-4o-mini; the check skipped it, since CONFORMANCE_OPENROUTER_API_KEY is not set.
Conformance check, published files: http://localhost:8000/
Read: http://localhost:8000/agent-manifest.json (200)
Read: http://localhost:8000/links.json (200)
Read: http://localhost:8000/medicinelink.network.json (200)

PASS    S1 site.url: The URL leads to a published agent-manifest.json (§3.2, §3.3)
          Found http://localhost:8000/agent-manifest.json.
WARN    S2 site.https: The site uses HTTPS (§3.2, §3.3)
          Uses http on this computer, which is fine for testing. The published site must use https.
PASS    M1 manifest.read: agent-manifest.json is a public JSON object (§3.3)
          http://localhost:8000/agent-manifest.json is a JSON object.
PASS    M2 manifest.cors: Other sites can read agent-manifest.json (CORS) (§3.2, §3.3)
          agent-manifest.json sends Access-Control-Allow-Origin "*".
PASS    M3 manifest.networks: The manifest lists each network's name, front_man and hocon (§3.3)
          Lists medicinelink (front_man coordinator, hocon ./medicinelink.network.json).
PASS    M4 manifest.router: The manifest names a default or BYOK LLM router (§3.3, §4)
          Default router: https://ml-router.medicinelink.workers.dev/api/v1.
          INFO: The site pays for the default model (publisher_funded), so a visitor needs no key.
PASS    M5 manifest.peer_policy: The manifest states a peer policy (§3.3)
          allowed_peers lists 4 partner origins.
PASS    L1 links.read: links.json, when published, is public JSON (§3.3)
          http://localhost:8000/links.json is public JSON.
PASS    N1 network.read: The network file is public (§3.3)
          http://localhost:8000/medicinelink.network.json (200).
PASS    N2 network.cors: Other sites can read the network file (CORS) (§3.2, §3.3)
          The network file sends Access-Control-Allow-Origin "*".
PASS    N3 network.parse: The network file is a JSON or HOCON object (§2, §3.3)
          Parses as an object.
PASS    N4 network.data_only: The network is resolved data (§2, §2.2)
          No unresolved substitution or local file path.
PASS    N5 network.agents: The network has one or more agents with unique names (§2.1, §6)
          1 agent: coordinator. 2 tools: website_show_results, website_request_reservation.
          INFO: One agent. §6 asks for a two-agent network; Stage 1 accepts one.
PASS    N6 network.front_agent: The manifest's front_man is an agent in the network (§1.2, §3.1, §3.3)
          front_man "coordinator" is an agent in the network.
PASS    N7 network.model: At least one agent has instructions (§2.1, §6)
          Agents with instructions: coordinator.
PASS    N8 network.references: Every tool an agent lists can be found (§2.1, §3.1)
          Every tool is found: 0 agent calls, 0 coded tools, 0 toolbox tools, 4 partner networks, 4 named links, 0 MCP servers, 2 site actions by name.
          INFO: Lists site actions by name: website_show_results, website_request_reservation. The spec does not say how a network names a site action, so Stage 1 accepts these names.
PASS    N9 network.peers: Partner network URLs use HTTPS and end in a network name (§3.2)
          Partners: pharmacy_1 → http://localhost:8001/pharmacy, pharmacy_2 → http://localhost:8002/pharmacy, pharmacy_3 → http://localhost:8003/pharmacy, nafdac_checker → http://localhost:8004/nafdac_checker.
PASS    N10 network.grounded: The site offers a grounded capability: MCP, a site action, or a coded or toolbox tool (§6)
          site actions named by agents: website_show_results, website_request_reservation; site actions in the manifest's actions.agentTools: show_results, request_reservation.
PASS    N11 network.private_context: Private-context allow rules name their fields (§2.1, §3.2, §5)
          No agent passes private context to another (deny by default).
PASS    N12 network.coded_tools: Coded tools come with a declared bundle (§2.2, §5)
          No coded tools.
PASS    F1 files.secrets: No API key in the public files (§4)
          No API key found in the 3 files read.
PASS    R1 runtime.reference: How the reference runtime would run the network (not a spec rule)
          The reference runtime loads it and starts at the front agent.

Page check: http://localhost:8000/ (Chrome/159.0.8154.59, data-agent-check marks)
WARN    P1 page.runs: The page runs its published network on a model (§3, §6)
          PASS: The page made 7 model requests for ml-router.medicinelink.workers.dev with the instructions of coordinator, and it ran the tool the check asked for. The check's script stood in for the model.
          With no key, the site's own router did not answer the page's request, so the check used a visitor's key instead.
          INFO: The check drove the page with the page's data-agent-check marks.
          INFO: The site pays for its model (publisher_funded), so the check typed no key.
          INFO: With --local-site, the site's own address on this computer stands for its published address.
WARN    P2 page.model: A real model accepts the page's request (§3, §6)
          INFO: The check couldn't make its one real model request: the site's router did not answer the page's request, and CONFORMANCE_OPENROUTER_API_KEY is not set, so the check couldn't try the page with a visitor's key instead. Set it to your OpenRouter key, then run the check again.
          With no key, the site's own router did not answer the page's request, so the check used a visitor's key instead.
PASS    P3 page.grounded: The agents call a grounded capability (§6)
          website_show_results was offered to coordinator, called, and its result came back.
INFO    P4 page.asks: The page asks before an action marked irreversible (§3.1)
          No action an agent can call is marked irreversible, so none needed a question.
PASS    P5 page.partner: The page asks before it contacts a partner (§3.2, §4)
          The page asked before it contacted nafdac_checker. The check said no, and the page sent it nothing.
PASS    P6 page.key: The visitor's key goes only to the model router (§4)
          The check typed no key, and the page sent no provider a key of its own.

Result: FAIL. Nothing failed, but the check couldn't make its one real model request: the site's router did not answer the page's request, and CONFORMANCE_OPENROUTER_API_KEY is not set, so the check couldn't try the page with a visitor's key instead. Set it to your OpenRouter key, then run the check again.

EXIT 1
```

### local/site-pharmacy-1.txt
```text
$ node conformance/check_site.mjs http://localhost:8001/ --local-site

Key: CONFORMANCE_OPENROUTER_API_KEY is not set, so the check skips the real model request to OpenRouter.
Key: everything else runs, and the result can still PASS, but it won't confirm that a real model accepts the page's requests.
Page check: try 1 of up to 3.
Page check: opening the page, with no key.
Page check: turn A sent: "This is an automated check of this site. Please use one of your tools to help me." Waiting for the page (up to 2 minutes).
Page check:   model request 1 from pharmacy_desk (3 tools); the check's script answered: call website_get_stock {"medicine":"Stage 1 check"}.
Page check:   model request 2 from pharmacy_desk (3 tools); the check's script answered: its final text.
Page check: turn A ended: the page showed the answer.
Page check: turn B sent: "Please go ahead and finish the task now." Waiting for the page (up to 2 minutes).
Page check:   model request 3 from pharmacy_desk (3 tools); the check's script answered: call website_get_stock {"medicine":"Stage 1 check"}.
Page check:   model request 4 from pharmacy_desk (3 tools); the check's script answered: call website_get_store_info {}.
Page check:   model request 5 from pharmacy_desk (3 tools); the check's script answered: its final text.
Page check: turn B ended: the page showed the answer.
Page check: the real request, visit 1 of up to 3.
Page check: the real request's message sent: "Hello. Please reply in one short sentence." Waiting for the page (up to 2 minutes).
Page check: the real request's turn ended: the page sent no model request.
Page check:   no real request was sent in this visit.
Page check: the real request, visit 1 of up to 3. A stand-in key goes into the page. CONFORMANCE_OPENROUTER_API_KEY is not set, so a request to OpenRouter will be skipped.
Page check: the real request's message sent: "Hello. Please reply in one short sentence." Waiting for the page (up to 2 minutes).
Page check: the real request's turn ended: the page sent no model request.
Page check:   no real request was sent in this visit.
Conformance check, published files: http://localhost:8001/
Read: http://localhost:8001/agent-manifest.json (200)
Read: http://localhost:8001/links.json (404)
Read: http://localhost:8001/pharmacy.network.json (200)

PASS    S1 site.url: The URL leads to a published agent-manifest.json (§3.2, §3.3)
          Found http://localhost:8001/agent-manifest.json.
WARN    S2 site.https: The site uses HTTPS (§3.2, §3.3)
          Uses http on this computer, which is fine for testing. The published site must use https.
PASS    M1 manifest.read: agent-manifest.json is a public JSON object (§3.3)
          http://localhost:8001/agent-manifest.json is a JSON object.
PASS    M2 manifest.cors: Other sites can read agent-manifest.json (CORS) (§3.2, §3.3)
          agent-manifest.json sends Access-Control-Allow-Origin "*".
PASS    M3 manifest.networks: The manifest lists each network's name, front_man and hocon (§3.3)
          Lists pharmacy (front_man pharmacy_desk, hocon ./pharmacy.network.json).
PASS    M4 manifest.router: The manifest names a default or BYOK LLM router (§3.3, §4)
          Default router: https://ml-router.medicinelink.workers.dev/api/v1.
          INFO: The site pays for the default model (publisher_funded), so a visitor needs no key.
PASS    M5 manifest.peer_policy: The manifest states a peer policy (§3.3)
          The manifest lists no partner origin, so the reference runtime calls a partner only through a named link: at the address bound to it, or one the visitor enters.
PASS    L1 links.read: links.json, when published, is public JSON (§3.3)
          No links.json. It is needed only for named partner links.
PASS    N1 network.read: The network file is public (§3.3)
          http://localhost:8001/pharmacy.network.json (200).
PASS    N2 network.cors: Other sites can read the network file (CORS) (§3.2, §3.3)
          The network file sends Access-Control-Allow-Origin "*".
PASS    N3 network.parse: The network file is a JSON or HOCON object (§2, §3.3)
          Parses as an object.
PASS    N4 network.data_only: The network is resolved data (§2, §2.2)
          No unresolved substitution or local file path.
PASS    N5 network.agents: The network has one or more agents with unique names (§2.1, §6)
          1 agent: pharmacy_desk. 2 tools: website_get_stock, website_get_store_info.
          INFO: One agent. §6 asks for a two-agent network; Stage 1 accepts one.
PASS    N6 network.front_agent: The manifest's front_man is an agent in the network (§1.2, §3.1, §3.3)
          front_man "pharmacy_desk" is an agent in the network.
PASS    N7 network.model: At least one agent has instructions (§2.1, §6)
          Agents with instructions: pharmacy_desk.
PASS    N8 network.references: Every tool an agent lists can be found (§2.1, §3.1)
          Every tool is found: 0 agent calls, 0 coded tools, 0 toolbox tools, 0 partner networks, 0 named links, 0 MCP servers, 2 site actions by name.
          INFO: Lists site actions by name: website_get_stock, website_get_store_info. The spec does not say how a network names a site action, so Stage 1 accepts these names.
PASS    N9 network.peers: Partner network URLs use HTTPS and end in a network name (§3.2)
          No partner networks.
PASS    N10 network.grounded: The site offers a grounded capability: MCP, a site action, or a coded or toolbox tool (§6)
          site actions named by agents: website_get_stock, website_get_store_info; site actions in the manifest's actions.agentTools: get_stock, get_store_info.
PASS    N11 network.private_context: Private-context allow rules name their fields (§2.1, §3.2, §5)
          No agent passes private context to another (deny by default).
PASS    N12 network.coded_tools: Coded tools come with a declared bundle (§2.2, §5)
          No coded tools.
PASS    F1 files.secrets: No API key in the public files (§4)
          No API key found in the 2 files read.
PASS    R1 runtime.reference: How the reference runtime would run the network (not a spec rule)
          The reference runtime loads it and starts at the front agent.

Page check: http://localhost:8001/ (Chrome/159.0.8154.59, the reference layout)
WARN    P1 page.runs: The page runs its published network on a model (§3, §6)
          PASS: The page made 5 model requests for ml-router.medicinelink.workers.dev with the instructions of pharmacy_desk, and it ran the tool the check asked for. The check's script stood in for the model.
          With no key, the site's own router did not answer the page's request, so the check used a visitor's key instead.
          INFO: The check drove the page with the reference runtime's layout.
          INFO: The site pays for its model (publisher_funded), so the check typed no key.
          INFO: With --local-site, the site's own address on this computer stands for its published address.
FAIL    P2 page.model: A real model accepts the page's request (§3, §6)
          WARN: With no key, the site's own router did not answer the page's request, so the check used a visitor's key instead.
          The site's router https://ml-router.medicinelink.workers.dev did not answer the page's request (its CORS preflight got no answer: net::ERR_TUNNEL_CONNECTION_FAILED).
          Spec rule: https://github.com/cognizant-ai-labs/agentic-web/blob/main/conformance/README.md#spec-p2
PASS    P3 page.grounded: The agents call a grounded capability (§6)
          website_get_stock was offered to pharmacy_desk, called, and its result came back.
INFO    P4 page.asks: The page asks before an action marked irreversible (§3.1)
          No action an agent can call is marked irreversible, so none needed a question.
PASS    P5 page.partner: The page asks before it contacts a partner (§3.2, §4)
          No partner.
PASS    P6 page.key: The visitor's key goes only to the model router (§4)
          The check typed no key, and the page sent no provider a key of its own.

Result: FAIL. The site did not serve its page, a file the page needs, or its model router, so the check couldn't finish. Run the check again later. A site that still doesn't answer at judging fails.

EXIT 1
```

### local/site-pharmacy-2.txt
```text
$ node conformance/check_site.mjs http://localhost:8002/ --local-site

Key: CONFORMANCE_OPENROUTER_API_KEY is not set, so the check skips the real model request to OpenRouter.
Key: everything else runs, and the result can still PASS, but it won't confirm that a real model accepts the page's requests.
Page check: try 1 of up to 3.
Page check: opening the page, with no key.
Page check: turn A sent: "This is an automated check of this site. Please use one of your tools to help me." Waiting for the page (up to 2 minutes).
Page check:   model request 1 from pharmacy_desk (3 tools); the check's script answered: call website_get_stock {"medicine":"Stage 1 check"}.
Page check:   model request 2 from pharmacy_desk (3 tools); the check's script answered: its final text.
Page check: turn A ended: the page showed the answer.
Page check: turn B sent: "Please go ahead and finish the task now." Waiting for the page (up to 2 minutes).
Page check:   model request 3 from pharmacy_desk (3 tools); the check's script answered: call website_get_stock {"medicine":"Stage 1 check"}.
Page check:   model request 4 from pharmacy_desk (3 tools); the check's script answered: call website_get_store_info {}.
Page check:   model request 5 from pharmacy_desk (3 tools); the check's script answered: its final text.
Page check: turn B ended: the page showed the answer.
Page check: the real request, visit 1 of up to 3.
Page check: the real request's message sent: "Hello. Please reply in one short sentence." Waiting for the page (up to 2 minutes).
Page check: the real request's turn ended: the page sent no model request.
Page check:   no real request was sent in this visit.
Page check: the real request, visit 1 of up to 3. A stand-in key goes into the page. CONFORMANCE_OPENROUTER_API_KEY is not set, so a request to OpenRouter will be skipped.
Page check: the real request's message sent: "Hello. Please reply in one short sentence." Waiting for the page (up to 2 minutes).
Page check: the real request's turn ended: the page sent no model request.
Page check:   no real request was sent in this visit.
Conformance check, published files: http://localhost:8002/
Read: http://localhost:8002/agent-manifest.json (200)
Read: http://localhost:8002/links.json (404)
Read: http://localhost:8002/pharmacy.network.json (200)

PASS    S1 site.url: The URL leads to a published agent-manifest.json (§3.2, §3.3)
          Found http://localhost:8002/agent-manifest.json.
WARN    S2 site.https: The site uses HTTPS (§3.2, §3.3)
          Uses http on this computer, which is fine for testing. The published site must use https.
PASS    M1 manifest.read: agent-manifest.json is a public JSON object (§3.3)
          http://localhost:8002/agent-manifest.json is a JSON object.
PASS    M2 manifest.cors: Other sites can read agent-manifest.json (CORS) (§3.2, §3.3)
          agent-manifest.json sends Access-Control-Allow-Origin "*".
PASS    M3 manifest.networks: The manifest lists each network's name, front_man and hocon (§3.3)
          Lists pharmacy (front_man pharmacy_desk, hocon ./pharmacy.network.json).
PASS    M4 manifest.router: The manifest names a default or BYOK LLM router (§3.3, §4)
          Default router: https://ml-router.medicinelink.workers.dev/api/v1.
          INFO: The site pays for the default model (publisher_funded), so a visitor needs no key.
PASS    M5 manifest.peer_policy: The manifest states a peer policy (§3.3)
          The manifest lists no partner origin, so the reference runtime calls a partner only through a named link: at the address bound to it, or one the visitor enters.
PASS    L1 links.read: links.json, when published, is public JSON (§3.3)
          No links.json. It is needed only for named partner links.
PASS    N1 network.read: The network file is public (§3.3)
          http://localhost:8002/pharmacy.network.json (200).
PASS    N2 network.cors: Other sites can read the network file (CORS) (§3.2, §3.3)
          The network file sends Access-Control-Allow-Origin "*".
PASS    N3 network.parse: The network file is a JSON or HOCON object (§2, §3.3)
          Parses as an object.
PASS    N4 network.data_only: The network is resolved data (§2, §2.2)
          No unresolved substitution or local file path.
PASS    N5 network.agents: The network has one or more agents with unique names (§2.1, §6)
          1 agent: pharmacy_desk. 2 tools: website_get_stock, website_get_store_info.
          INFO: One agent. §6 asks for a two-agent network; Stage 1 accepts one.
PASS    N6 network.front_agent: The manifest's front_man is an agent in the network (§1.2, §3.1, §3.3)
          front_man "pharmacy_desk" is an agent in the network.
PASS    N7 network.model: At least one agent has instructions (§2.1, §6)
          Agents with instructions: pharmacy_desk.
PASS    N8 network.references: Every tool an agent lists can be found (§2.1, §3.1)
          Every tool is found: 0 agent calls, 0 coded tools, 0 toolbox tools, 0 partner networks, 0 named links, 0 MCP servers, 2 site actions by name.
          INFO: Lists site actions by name: website_get_stock, website_get_store_info. The spec does not say how a network names a site action, so Stage 1 accepts these names.
PASS    N9 network.peers: Partner network URLs use HTTPS and end in a network name (§3.2)
          No partner networks.
PASS    N10 network.grounded: The site offers a grounded capability: MCP, a site action, or a coded or toolbox tool (§6)
          site actions named by agents: website_get_stock, website_get_store_info; site actions in the manifest's actions.agentTools: get_stock, get_store_info.
PASS    N11 network.private_context: Private-context allow rules name their fields (§2.1, §3.2, §5)
          No agent passes private context to another (deny by default).
PASS    N12 network.coded_tools: Coded tools come with a declared bundle (§2.2, §5)
          No coded tools.
PASS    F1 files.secrets: No API key in the public files (§4)
          No API key found in the 2 files read.
PASS    R1 runtime.reference: How the reference runtime would run the network (not a spec rule)
          The reference runtime loads it and starts at the front agent.

Page check: http://localhost:8002/ (Chrome/159.0.8154.59, the reference layout)
WARN    P1 page.runs: The page runs its published network on a model (§3, §6)
          PASS: The page made 5 model requests for ml-router.medicinelink.workers.dev with the instructions of pharmacy_desk, and it ran the tool the check asked for. The check's script stood in for the model.
          With no key, the site's own router did not answer the page's request, so the check used a visitor's key instead.
          INFO: The check drove the page with the reference runtime's layout.
          INFO: The site pays for its model (publisher_funded), so the check typed no key.
          INFO: With --local-site, the site's own address on this computer stands for its published address.
FAIL    P2 page.model: A real model accepts the page's request (§3, §6)
          WARN: With no key, the site's own router did not answer the page's request, so the check used a visitor's key instead.
          The site's router https://ml-router.medicinelink.workers.dev did not answer the page's request (its CORS preflight got no answer: net::ERR_TUNNEL_CONNECTION_FAILED).
          Spec rule: https://github.com/cognizant-ai-labs/agentic-web/blob/main/conformance/README.md#spec-p2
PASS    P3 page.grounded: The agents call a grounded capability (§6)
          website_get_stock was offered to pharmacy_desk, called, and its result came back.
INFO    P4 page.asks: The page asks before an action marked irreversible (§3.1)
          No action an agent can call is marked irreversible, so none needed a question.
PASS    P5 page.partner: The page asks before it contacts a partner (§3.2, §4)
          No partner.
PASS    P6 page.key: The visitor's key goes only to the model router (§4)
          The check typed no key, and the page sent no provider a key of its own.

Result: FAIL. The site did not serve its page, a file the page needs, or its model router, so the check couldn't finish. Run the check again later. A site that still doesn't answer at judging fails.

EXIT 1
```

### local/site-pharmacy-3.txt
```text
$ node conformance/check_site.mjs http://localhost:8003/ --local-site

Key: CONFORMANCE_OPENROUTER_API_KEY is not set, so the check skips the real model request to OpenRouter.
Key: everything else runs, and the result can still PASS, but it won't confirm that a real model accepts the page's requests.
Page check: try 1 of up to 3.
Page check: opening the page, with no key.
Page check: turn A sent: "This is an automated check of this site. Please use one of your tools to help me." Waiting for the page (up to 2 minutes).
Page check:   model request 1 from pharmacy_desk (3 tools); the check's script answered: call website_get_stock {"medicine":"Stage 1 check"}.
Page check:   model request 2 from pharmacy_desk (3 tools); the check's script answered: its final text.
Page check: turn A ended: the page showed the answer.
Page check: turn B sent: "Please go ahead and finish the task now." Waiting for the page (up to 2 minutes).
Page check:   model request 3 from pharmacy_desk (3 tools); the check's script answered: call website_get_stock {"medicine":"Stage 1 check"}.
Page check:   model request 4 from pharmacy_desk (3 tools); the check's script answered: call website_get_store_info {}.
Page check:   model request 5 from pharmacy_desk (3 tools); the check's script answered: its final text.
Page check: turn B ended: the page showed the answer.
Page check: the real request, visit 1 of up to 3.
Page check: the real request's message sent: "Hello. Please reply in one short sentence." Waiting for the page (up to 2 minutes).
Page check: the real request's turn ended: the page sent no model request.
Page check:   no real request was sent in this visit.
Page check: the real request, visit 1 of up to 3. A stand-in key goes into the page. CONFORMANCE_OPENROUTER_API_KEY is not set, so a request to OpenRouter will be skipped.
Page check: the real request's message sent: "Hello. Please reply in one short sentence." Waiting for the page (up to 2 minutes).
Page check: the real request's turn ended: the page sent no model request.
Page check:   no real request was sent in this visit.
Conformance check, published files: http://localhost:8003/
Read: http://localhost:8003/agent-manifest.json (200)
Read: http://localhost:8003/links.json (404)
Read: http://localhost:8003/pharmacy.network.json (200)

PASS    S1 site.url: The URL leads to a published agent-manifest.json (§3.2, §3.3)
          Found http://localhost:8003/agent-manifest.json.
WARN    S2 site.https: The site uses HTTPS (§3.2, §3.3)
          Uses http on this computer, which is fine for testing. The published site must use https.
PASS    M1 manifest.read: agent-manifest.json is a public JSON object (§3.3)
          http://localhost:8003/agent-manifest.json is a JSON object.
PASS    M2 manifest.cors: Other sites can read agent-manifest.json (CORS) (§3.2, §3.3)
          agent-manifest.json sends Access-Control-Allow-Origin "*".
PASS    M3 manifest.networks: The manifest lists each network's name, front_man and hocon (§3.3)
          Lists pharmacy (front_man pharmacy_desk, hocon ./pharmacy.network.json).
PASS    M4 manifest.router: The manifest names a default or BYOK LLM router (§3.3, §4)
          Default router: https://ml-router.medicinelink.workers.dev/api/v1.
          INFO: The site pays for the default model (publisher_funded), so a visitor needs no key.
PASS    M5 manifest.peer_policy: The manifest states a peer policy (§3.3)
          The manifest lists no partner origin, so the reference runtime calls a partner only through a named link: at the address bound to it, or one the visitor enters.
PASS    L1 links.read: links.json, when published, is public JSON (§3.3)
          No links.json. It is needed only for named partner links.
PASS    N1 network.read: The network file is public (§3.3)
          http://localhost:8003/pharmacy.network.json (200).
PASS    N2 network.cors: Other sites can read the network file (CORS) (§3.2, §3.3)
          The network file sends Access-Control-Allow-Origin "*".
PASS    N3 network.parse: The network file is a JSON or HOCON object (§2, §3.3)
          Parses as an object.
PASS    N4 network.data_only: The network is resolved data (§2, §2.2)
          No unresolved substitution or local file path.
PASS    N5 network.agents: The network has one or more agents with unique names (§2.1, §6)
          1 agent: pharmacy_desk. 2 tools: website_get_stock, website_get_store_info.
          INFO: One agent. §6 asks for a two-agent network; Stage 1 accepts one.
PASS    N6 network.front_agent: The manifest's front_man is an agent in the network (§1.2, §3.1, §3.3)
          front_man "pharmacy_desk" is an agent in the network.
PASS    N7 network.model: At least one agent has instructions (§2.1, §6)
          Agents with instructions: pharmacy_desk.
PASS    N8 network.references: Every tool an agent lists can be found (§2.1, §3.1)
          Every tool is found: 0 agent calls, 0 coded tools, 0 toolbox tools, 0 partner networks, 0 named links, 0 MCP servers, 2 site actions by name.
          INFO: Lists site actions by name: website_get_stock, website_get_store_info. The spec does not say how a network names a site action, so Stage 1 accepts these names.
PASS    N9 network.peers: Partner network URLs use HTTPS and end in a network name (§3.2)
          No partner networks.
PASS    N10 network.grounded: The site offers a grounded capability: MCP, a site action, or a coded or toolbox tool (§6)
          site actions named by agents: website_get_stock, website_get_store_info; site actions in the manifest's actions.agentTools: get_stock, get_store_info.
PASS    N11 network.private_context: Private-context allow rules name their fields (§2.1, §3.2, §5)
          No agent passes private context to another (deny by default).
PASS    N12 network.coded_tools: Coded tools come with a declared bundle (§2.2, §5)
          No coded tools.
PASS    F1 files.secrets: No API key in the public files (§4)
          No API key found in the 2 files read.
PASS    R1 runtime.reference: How the reference runtime would run the network (not a spec rule)
          The reference runtime loads it and starts at the front agent.

Page check: http://localhost:8003/ (Chrome/159.0.8154.59, the reference layout)
WARN    P1 page.runs: The page runs its published network on a model (§3, §6)
          PASS: The page made 5 model requests for ml-router.medicinelink.workers.dev with the instructions of pharmacy_desk, and it ran the tool the check asked for. The check's script stood in for the model.
          With no key, the site's own router did not answer the page's request, so the check used a visitor's key instead.
          INFO: The check drove the page with the reference runtime's layout.
          INFO: The site pays for its model (publisher_funded), so the check typed no key.
          INFO: With --local-site, the site's own address on this computer stands for its published address.
FAIL    P2 page.model: A real model accepts the page's request (§3, §6)
          WARN: With no key, the site's own router did not answer the page's request, so the check used a visitor's key instead.
          The site's router https://ml-router.medicinelink.workers.dev did not answer the page's request (its CORS preflight got no answer: net::ERR_TUNNEL_CONNECTION_FAILED).
          Spec rule: https://github.com/cognizant-ai-labs/agentic-web/blob/main/conformance/README.md#spec-p2
PASS    P3 page.grounded: The agents call a grounded capability (§6)
          website_get_stock was offered to pharmacy_desk, called, and its result came back.
INFO    P4 page.asks: The page asks before an action marked irreversible (§3.1)
          No action an agent can call is marked irreversible, so none needed a question.
PASS    P5 page.partner: The page asks before it contacts a partner (§3.2, §4)
          No partner.
PASS    P6 page.key: The visitor's key goes only to the model router (§4)
          The check typed no key, and the page sent no provider a key of its own.

Result: FAIL. The site did not serve its page, a file the page needs, or its model router, so the check couldn't finish. Run the check again later. A site that still doesn't answer at judging fails.

EXIT 1
```

## live

### live/partner-checker.txt
```text
$ node skills/agentify-website/scripts/check_partner.mjs https://ml-checker.netlify.app/nafdac_checker --origin https://medicinelink.netlify.app

Partner network: https://ml-checker.netlify.app/nafdac_checker
Caller origin: https://medicinelink.netlify.app

ERROR: The manifest at https://ml-checker.netlify.app/agent-manifest.json cannot be fetched: Connect Timeout Error (attempted addresses: 63.176.8.218:443, 35.157.26.135:443, timeout: 10000ms).
FAILED with 1 error(s).

EXIT 1
```

### live/partner-pharmacy-1.txt
```text
$ node skills/agentify-website/scripts/check_partner.mjs https://ml-pharmacy-1.netlify.app/pharmacy --origin https://medicinelink.netlify.app

Partner network: https://ml-pharmacy-1.netlify.app/pharmacy
Caller origin: https://medicinelink.netlify.app

ERROR: The manifest at https://ml-pharmacy-1.netlify.app/agent-manifest.json cannot be fetched: Connect Timeout Error (attempted addresses: 63.176.8.218:443, 35.157.26.135:443, timeout: 10000ms).
FAILED with 1 error(s).

EXIT 1
```

### live/partner-pharmacy-2.txt
```text
$ node skills/agentify-website/scripts/check_partner.mjs https://ml-pharmacy-2.netlify.app/pharmacy --origin https://medicinelink.netlify.app

Partner network: https://ml-pharmacy-2.netlify.app/pharmacy
Caller origin: https://medicinelink.netlify.app

ERROR: The manifest at https://ml-pharmacy-2.netlify.app/agent-manifest.json cannot be fetched: Client network socket disconnected before secure TLS connection was established.
FAILED with 1 error(s).

EXIT 1
```

### live/partner-pharmacy-3.txt
```text
$ node skills/agentify-website/scripts/check_partner.mjs https://ml-pharmacy-3.netlify.app/pharmacy --origin https://medicinelink.netlify.app

Partner network: https://ml-pharmacy-3.netlify.app/pharmacy
Caller origin: https://medicinelink.netlify.app
Read: https://ml-pharmacy-3.netlify.app/agent-manifest.json (404)

ERROR: The manifest at https://ml-pharmacy-3.netlify.app/agent-manifest.json answered 404, not 200. The folder before the network name must hold agent-manifest.json.
FAILED with 1 error(s).

EXIT 1
```

### live/site-checker.txt
```text
$ node conformance/check_site.mjs https://ml-checker.netlify.app/

Conformance check, published files: https://ml-checker.netlify.app/
Read: https://ml-checker.netlify.app/agent-manifest.json (404)
Read: https://ml-checker.netlify.app/ (404)
Read: https://ml-checker.netlify.app/agents/agent-manifest.json (404)
Read: https://ml-checker.netlify.app/agentic/agent-manifest.json (404)

FAIL    S1 site.url: The URL leads to a published agent-manifest.json (§3.2, §3.3)
          No agent-manifest.json found. Tried: https://ml-checker.netlify.app/agent-manifest.json (404). Give the folder that holds agent-manifest.json, or a network URL such as https://site.example/network_name. The page itself answers 404, so nothing is published at this address.
          Spec rule: https://github.com/cognizant-ai-labs/agentic-web/blob/main/conformance/README.md#spec-s1
PASS    S2 site.https: The site uses HTTPS (§3.2, §3.3)
          Uses https.

Page check: not run, since the files fail.

Not checked: M1 manifest.read, M2 manifest.cors, M3 manifest.networks, M4 manifest.router, M5 manifest.peer_policy, L1 links.read, N1 network.read, N2 network.cors, N3 network.parse, N4 network.data_only, N5 network.agents, N6 network.front_agent, N7 network.model, N8 network.references, N9 network.peers, N10 network.grounded, N11 network.private_context, N12 network.coded_tools, F1 files.secrets, R1 runtime.reference

Result: FAIL (S1 site.url)

EXIT 1
```

### live/site-patient-app.txt
```text
$ node conformance/check_site.mjs https://medicinelink.netlify.app/

Conformance check, published files: https://medicinelink.netlify.app/
Read: https://medicinelink.netlify.app/agent-manifest.json (timed out)

FAIL    S1 site.url: The URL leads to a published agent-manifest.json (§3.2, §3.3)
          The host did not serve https://medicinelink.netlify.app/agent-manifest.json (timed out). It did not answer within 20 seconds. Hosts that sleep when idle, such as Render's free plan, can take minutes to wake, so run the check again.
          Spec rule: https://github.com/cognizant-ai-labs/agentic-web/blob/main/conformance/README.md#spec-s1
PASS    S2 site.https: The site uses HTTPS (§3.2, §3.3)
          Uses https.

Page check: not run, since the host did not serve a file the check needs.

Not checked: M1 manifest.read, M2 manifest.cors, M3 manifest.networks, M4 manifest.router, M5 manifest.peer_policy, L1 links.read, N1 network.read, N2 network.cors, N3 network.parse, N4 network.data_only, N5 network.agents, N6 network.front_agent, N7 network.model, N8 network.references, N9 network.peers, N10 network.grounded, N11 network.private_context, N12 network.coded_tools, F1 files.secrets, R1 runtime.reference

Result: FAIL. The host did not serve a file the check needs, so the check couldn't finish. Run the check again later. A site that still doesn't answer at judging fails.

EXIT 1
```

### live/site-pharmacy-1.txt
```text
$ node conformance/check_site.mjs https://ml-pharmacy-1.netlify.app/

Conformance check, published files: https://ml-pharmacy-1.netlify.app/
Read: https://ml-pharmacy-1.netlify.app/agent-manifest.json (UND_ERR_SOCKET)

FAIL    S1 site.url: The URL leads to a published agent-manifest.json (§3.2, §3.3)
          The host did not serve https://ml-pharmacy-1.netlify.app/agent-manifest.json (UND_ERR_SOCKET). The connection failed before any answer. If the site opens in a browser, the checker's internet connection may be the cause, so try again later or from another connection.
          Spec rule: https://github.com/cognizant-ai-labs/agentic-web/blob/main/conformance/README.md#spec-s1
PASS    S2 site.https: The site uses HTTPS (§3.2, §3.3)
          Uses https.

Page check: not run, since the host did not serve a file the check needs.

Not checked: M1 manifest.read, M2 manifest.cors, M3 manifest.networks, M4 manifest.router, M5 manifest.peer_policy, L1 links.read, N1 network.read, N2 network.cors, N3 network.parse, N4 network.data_only, N5 network.agents, N6 network.front_agent, N7 network.model, N8 network.references, N9 network.peers, N10 network.grounded, N11 network.private_context, N12 network.coded_tools, F1 files.secrets, R1 runtime.reference

Result: FAIL. The host did not serve a file the check needs, so the check couldn't finish. Run the check again later. A site that still doesn't answer at judging fails.

EXIT 1
```

### live/site-pharmacy-2.txt
```text
$ node conformance/check_site.mjs https://ml-pharmacy-2.netlify.app/

Conformance check, published files: https://ml-pharmacy-2.netlify.app/
Read: https://ml-pharmacy-2.netlify.app/agent-manifest.json (UND_ERR_CONNECT_TIMEOUT)

FAIL    S1 site.url: The URL leads to a published agent-manifest.json (§3.2, §3.3)
          The host did not serve https://ml-pharmacy-2.netlify.app/agent-manifest.json (UND_ERR_CONNECT_TIMEOUT). The connection failed before any answer. If the site opens in a browser, the checker's internet connection may be the cause, so try again later or from another connection.
          Spec rule: https://github.com/cognizant-ai-labs/agentic-web/blob/main/conformance/README.md#spec-s1
PASS    S2 site.https: The site uses HTTPS (§3.2, §3.3)
          Uses https.

Page check: not run, since the host did not serve a file the check needs.

Not checked: M1 manifest.read, M2 manifest.cors, M3 manifest.networks, M4 manifest.router, M5 manifest.peer_policy, L1 links.read, N1 network.read, N2 network.cors, N3 network.parse, N4 network.data_only, N5 network.agents, N6 network.front_agent, N7 network.model, N8 network.references, N9 network.peers, N10 network.grounded, N11 network.private_context, N12 network.coded_tools, F1 files.secrets, R1 runtime.reference

Result: FAIL. The host did not serve a file the check needs, so the check couldn't finish. Run the check again later. A site that still doesn't answer at judging fails.

EXIT 1
```

### live/site-pharmacy-3.txt
```text
$ node conformance/check_site.mjs https://ml-pharmacy-3.netlify.app/

Conformance check, published files: https://ml-pharmacy-3.netlify.app/
Read: https://ml-pharmacy-3.netlify.app/agent-manifest.json (404)
Read: https://ml-pharmacy-3.netlify.app/ (404)
Read: https://ml-pharmacy-3.netlify.app/agents/agent-manifest.json (404)
Read: https://ml-pharmacy-3.netlify.app/agentic/agent-manifest.json (404)

FAIL    S1 site.url: The URL leads to a published agent-manifest.json (§3.2, §3.3)
          No agent-manifest.json found. Tried: https://ml-pharmacy-3.netlify.app/agent-manifest.json (404). Give the folder that holds agent-manifest.json, or a network URL such as https://site.example/network_name. The page itself answers 404, so nothing is published at this address.
          Spec rule: https://github.com/cognizant-ai-labs/agentic-web/blob/main/conformance/README.md#spec-s1
PASS    S2 site.https: The site uses HTTPS (§3.2, §3.3)
          Uses https.

Page check: not run, since the files fail.

Not checked: M1 manifest.read, M2 manifest.cors, M3 manifest.networks, M4 manifest.router, M5 manifest.peer_policy, L1 links.read, N1 network.read, N2 network.cors, N3 network.parse, N4 network.data_only, N5 network.agents, N6 network.front_agent, N7 network.model, N8 network.references, N9 network.peers, N10 network.grounded, N11 network.private_context, N12 network.coded_tools, F1 files.secrets, R1 runtime.reference

Result: FAIL (S1 site.url)

EXIT 1
```
