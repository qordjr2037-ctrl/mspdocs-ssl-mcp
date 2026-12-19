# mspdocs-ssl-mcp

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-qordjr2037-ctrl-mspdocs-ssl-mcp-6a1e46a8/badge.svg)](https://www.tensorblock.co/mcp/servers/github-qordjr2037-ctrl-mspdocs-ssl-mcp-6a1e46a8)

[![Glama MCP Server](https://glama.ai/mcp/servers/@qordjr2037-ctrl/mspdocs-ssl-mcp/badges/score.svg)](https://glama.ai/mcp/servers/@qordjr2037-ctrl/mspdocs-ssl-mcp)

Zero-dependency **MCP server (stdio)** and **CLI (`npx`)** for Managed Service Providers (MSPs) and IT ops teams to:
- Check live **SSL/TLS certificate expiry**, issuer, SANs, and chain trust across client domains
- Audit **DNS CAA, NS, and MX records** before certificate renewal
- Generate ready-to-paste **Markdown IT documentation & renewal runbooks**

## One-Click Install (Claude Desktop `.mcpb`)

Download [mspdocs-ssl-mcp-1.0.1.mcpb](https://github.com/qordjr2037-ctrl/mspdocs-ssl-mcp/releases/download/v1.0.1/mspdocs-ssl-mcp-1.0.1.mcpb) and double-click to install in Claude Desktop.

## Quick Start (MCP Server)

Add to Claude Desktop, Cursor, Windsurf, or any MCP client:

```json
{
  "mcpServers": {
    "mspdocs-ssl": {
      "command": "npx",
      "args": ["-y", "mspdocs-ssl-mcp"]
    }
  }
}
```

### Tools Exposed
1. `check_ssl_expiry` — Live TLS handshake inspection for one or more `host[:port]` targets (`expired`, `critical`, `warning`, `ok`, days remaining, issuer, SANs).
2. `audit_msp_ssl_inventory` — Batch-audit up to 30 client domains (SSL/TLS + DNS CAA/NS/MX) and generate a Markdown MSP IT documentation & renewal runbook.

## Quick Start (CLI)

```bash
# Check live SSL expiry & CAA records
npx -y mspdocs-ssl-mcp example.com github.com

# Generate a client IT documentation runbook in Markdown
npx -y mspdocs-ssl-mcp --runbook "Acme Corp" example.com github.com

# Structured JSON output
npx -y mspdocs-ssl-mcp --json example.com
```

## Full IT Documentation & Automated Expiry Alerts in Odoo

Need continuous client asset tracking, warranty expiry, scheduled SSL/domain expiry alerts, runbook review reminders, and per-client PDF handoff reports inside Odoo 17–20?

- **MSPDocs IT Documentation for Odoo (17, 18, 19, 20)**: https://apps.odoo.com/apps/modules/19.0/mspdocs_it_documentation
- **Direct Setup / Order**: https://4eok.185.8.106.224.sslip.io/h/N118?utm_source=github&utm_medium=mspdocs-ssl-mcp
- **Free Industry Ops Tools**: https://qordjr2037-ctrl.github.io/industry-ops-desk/?src=gh-mspdocs-ssl-mcp

## License

MIT
