# agentlens

AgentLens reads an agentic site's public files and reports risks before anyone connects to it: exposed credentials, injection patterns in instructions, write actions without confirmation, sensitive fields in outbound private context, the publisher-funded router setup and more.

```
node agentlens/src/cli.js --fixtures <site folder>
npm run agentlens:ci          # CI mode on all five MedicineLink agent sites
cd agentlens && npm test      # runs against fixtures/ (clean, unsafe-credentials, injection, deprecated-agents)
```

- `src/checks.js`: the checks (AL-1 … AL-6); `src/cli.js`: command line; `src/report.js`: output.
- `web/`: the browser inspector (https://ml-agentlens.netlify.app, local port 8005). It is a tool, not an agentic site, so CI does not scan it.

AgentLens lives on its own site and in the docs. It is not part of the patient's demo flow.
