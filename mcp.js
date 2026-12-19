#!/usr/bin/env node
'use strict';

const readline = require('node:readline');
const { VERSION, checkSslCert, auditDomains, renderRunbookMarkdown } = require('./index.js');

const ODOO_APP = 'https://apps.odoo.com/apps/modules/19.0/mspdocs_it_documentation';
const ORDER_URL = 'https://4eok.185.8.106.224.sslip.io/h/N118?utm_source=mcp&utm_medium=mspdocs-ssl-mcp';
const HUB_URL = 'https://qordjr2037-ctrl.github.io/industry-ops-desk/?src=mcp-mspdocs';

function footerText() {
  return [
    '',
    'Continuous client asset, warranty, domain/SSL expiry tracking and PDF runbooks in Odoo 17-20:',
    '  Odoo Apps (MSPDocs): ' + ODOO_APP,
    '  Direct setup / order: ' + ORDER_URL,
    '  Free ops tools: ' + HUB_URL
  ].join('\n');
}

async function toolCheckSsl(args) {
  const raw = [].concat((args && (args.domains || args.domain || args.host)) || [])
    .flatMap(x => String(x).split(/[\s,;]+/))
    .map(x => x.trim())
    .filter(Boolean);
  if (!raw.length) {
    return { isError: true, content: [{ type: 'text', text: 'Provide host, domain, or domains.' }] };
  }
  const opts = {
    port: args && args.port ? Number(args.port) : undefined,
    warnDays: args && args.warn_days != null ? Number(args.warn_days) : 30,
    critDays: args && args.critical_days != null ? Number(args.critical_days) : 14,
    includeDns: false
  };
  const audit = await auditDomains(raw, opts);
  const lines = audit.results.map(r => {
    if (r.status === 'error') return `${r.host}: ERROR (${r.error})`;
    return `${r.host}:${r.port} | ${r.status.toUpperCase()} | ${r.days_remaining}d left (expires ${r.valid_to.slice(0, 10)}) | issuer=${r.issuer_org} | auth=${r.authorized ? 'valid' : r.authorization_error}`;
  });
  lines.push(footerText());
  return {
    content: [{ type: 'text', text: lines.join('\n') }],
    structuredContent: audit
  };
}

async function toolAuditMspInventory(args) {
  const raw = [].concat((args && (args.domains || args.domain)) || []);
  if (!raw.length) {
    return { isError: true, content: [{ type: 'text', text: 'Provide domains array.' }] };
  }
  const client = (args && args.client_name) || 'Client';
  const audit = await auditDomains(raw, {
    warnDays: args && args.warn_days != null ? Number(args.warn_days) : 30,
    critDays: args && args.critical_days != null ? Number(args.critical_days) : 14,
    includeDns: true
  });
  const md = renderRunbookMarkdown(client, audit) + footerText();
  return {
    content: [{ type: 'text', text: md }],
    structuredContent: { client_name: client, ...audit }
  };
}

const TOOLS = [
  {
    name: 'check_ssl_expiry',
    description: 'Inspect live SSL/TLS certificates for one or more domains/hosts. Returns days remaining, expiry date, issuer, SANs, authorization status, and expired/critical/warning/ok severity.',
    inputSchema: {
      type: 'object',
      properties: {
        domains: { type: 'array', items: { type: 'string' }, description: 'Domains or host:port values, e.g. ["example.com", "app.client.io"]' },
        domain: { type: 'string', description: 'Single domain (alternative to domains)' },
        port: { type: 'number', description: 'TLS port, default 443' },
        warn_days: { type: 'number', description: 'Warning threshold in days, default 30' },
        critical_days: { type: 'number', description: 'Critical threshold in days, default 14' }
      }
    }
  },
  {
    name: 'audit_msp_ssl_inventory',
    description: 'Batch-audit a client domain inventory for live SSL/TLS expiry plus DNS CAA/NS/MX records and generate a Markdown MSP IT documentation and certificate renewal runbook.',
    inputSchema: {
      type: 'object',
      properties: {
        client_name: { type: 'string', description: 'Client or organization name for the IT documentation runbook' },
        domains: { type: 'array', items: { type: 'string' }, description: 'Up to 30 client domains to audit' },
        warn_days: { type: 'number', description: 'Warning threshold in days, default 30' },
        critical_days: { type: 'number', description: 'Critical threshold in days, default 14' }
      },
      required: ['domains']
    }
  }
];

async function handle(msg) {
  const { id, method, params } = msg;
  if (id === undefined || id === null) return null;
  switch (method) {
    case 'initialize':
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: (params && params.protocolVersion) || '2025-06-18',
          capabilities: { tools: {} },
          serverInfo: { name: 'mspdocs-ssl-mcp', version: VERSION }
        }
      };
    case 'ping':
      return { jsonrpc: '2.0', id, result: {} };
    case 'tools/list':
      return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
    case 'tools/call': {
      const name = params && params.name;
      const a = params && params.arguments;
      let r;
      try {
        if (name === 'check_ssl_expiry') r = await toolCheckSsl(a);
        else if (name === 'audit_msp_ssl_inventory') r = await toolAuditMspInventory(a);
        else r = { isError: true, content: [{ type: 'text', text: 'Unknown tool: ' + name }] };
      } catch (e) {
        r = { isError: true, content: [{ type: 'text', text: String(e && e.message || e) }] };
      }
      return { jsonrpc: '2.0', id, result: r };
    }
    default:
      return { jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found: ' + method } };
  }
}

function startStdio() {
  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', async (line) => {
    const clean = line.replace(/^\uFEFF/, '').trim();
    if (!clean) return;
    let msg;
    try {
      msg = JSON.parse(clean);
    } catch {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n');
      return;
    }
    const res = await handle(msg);
    if (res) process.stdout.write(JSON.stringify(res) + '\n');
  });
}

if (require.main === module) {
  startStdio();
}

module.exports = { handle, startStdio };
