#!/usr/bin/env node
'use strict';

const { VERSION, auditDomains, renderRunbookMarkdown } = require('./index.js');
const { startStdio } = require('./mcp.js');

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes('--mcp')) {
    startStdio();
    return;
  }
  if (args.includes('-h') || args.includes('--help')) {
    console.log([
      `mspdocs-ssl-mcp v${VERSION} — SSL/TLS expiry checker & MSP IT documentation runbook MCP server`,
      '',
      'Usage:',
      '  npx -y mspdocs-ssl-mcp                      Start MCP stdio server (Claude Desktop / Cursor / Windsurf)',
      '  npx -y mspdocs-ssl-mcp example.com ...      Check live SSL expiry & CAA records from CLI',
      '  npx -y mspdocs-ssl-mcp --runbook "Acme" a.com b.com   Output Markdown IT documentation runbook',
      '  npx -y mspdocs-ssl-mcp --json example.com   Output structured JSON'
    ].join('\n'));
    return;
  }

  let asJson = false;
  let asRunbook = false;
  let clientName = 'Client';
  const domains = [];

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--json') asJson = true;
    else if (a === '--runbook') {
      asRunbook = true;
      if (args[i + 1] && !args[i + 1].startsWith('-') && !args[i + 1].includes('.')) {
        clientName = args[++i];
      }
    } else if (!a.startsWith('-')) {
      domains.push(a);
    }
  }

  if (!domains.length) {
    console.error('No domains provided. Run with --help for usage.');
    process.exit(1);
  }

  const audit = await auditDomains(domains, { includeDns: true });
  if (asJson) {
    console.log(JSON.stringify(audit, null, 2));
  } else if (asRunbook) {
    console.log(renderRunbookMarkdown(clientName, audit));
  } else {
    for (const r of audit.results) {
      if (r.status === 'error') {
        console.log(`${r.host}: ERROR (${r.error})`);
      } else {
        const caa = r.dns && r.dns.caa && r.dns.caa.length ? r.dns.caa.join(', ') : 'none';
        console.log(`${r.host}:${r.port}  ${r.status.toUpperCase()}  ${r.days_remaining}d left  expires=${r.valid_to.slice(0, 10)}  issuer=${r.issuer_org}  caa=${caa}`);
      }
    }
  }
}

main().catch((e) => {
  console.error(String(e && e.message || e));
  process.exit(1);
});
