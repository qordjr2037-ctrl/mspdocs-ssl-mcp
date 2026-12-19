'use strict';

const tls = require('node:tls');
const dns = require('node:dns');

const VERSION = '1.0.0';

function normalizeHost(raw) {
  let s = String(raw || '').trim();
  if (!s) return { host: '', port: 443 };
  s = s.replace(/^https?:\/\//i, '').split('/')[0].split('?')[0].split('#')[0];
  let port = 443;
  const idx = s.lastIndexOf(':');
  if (idx > 0 && !s.includes(']')) {
    const p = Number(s.slice(idx + 1));
    if (Number.isInteger(p) && p > 0 && p <= 65535) {
      port = p;
      s = s.slice(0, idx);
    }
  }
  return { host: s.replace(/\.$/, '').toLowerCase(), port };
}

function parseSan(alt) {
  if (!alt) return [];
  return String(alt)
    .split(',')
    .map(x => x.trim().replace(/^DNS:/i, ''))
    .filter(Boolean);
}

function classifyDays(days, warnDays, critDays) {
  if (days < 0) return 'expired';
  if (days <= critDays) return 'critical';
  if (days <= warnDays) return 'warning';
  return 'ok';
}

function checkSslCert(rawHost, opts) {
  const options = opts || {};
  const parsed = normalizeHost(rawHost);
  const host = parsed.host;
  const port = options.port || parsed.port || 443;
  const timeout = options.timeout || 5000;
  const warnDays = options.warnDays != null ? Number(options.warnDays) : 30;
  const critDays = options.critDays != null ? Number(options.critDays) : 14;

  if (!host) {
    return Promise.resolve({
      host: '',
      port,
      status: 'error',
      error: 'empty host'
    });
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (obj) => {
      if (settled) return;
      settled = true;
      try { socket.destroy(); } catch {}
      resolve(obj);
    };

    const socket = tls.connect({
      host,
      port,
      servername: host,
      rejectUnauthorized: false,
      timeout
    }, () => {
      try {
        const cert = socket.getPeerCertificate(false);
        if (!cert || !cert.valid_to) {
          return finish({ host, port, status: 'error', error: 'no peer certificate returned' });
        }
        const validTo = new Date(cert.valid_to);
        const validFrom = cert.valid_from ? new Date(cert.valid_from) : null;
        const msLeft = validTo.getTime() - Date.now();
        const daysRemaining = Math.floor(msLeft / 86400000);
        const status = classifyDays(daysRemaining, warnDays, critDays);
        finish({
          host,
          port,
          status,
          authorized: Boolean(socket.authorized),
          authorization_error: socket.authorized ? null : (socket.authorizationError || 'untrusted'),
          days_remaining: daysRemaining,
          valid_from: validFrom ? validFrom.toISOString() : null,
          valid_to: validTo.toISOString(),
          subject_cn: (cert.subject && cert.subject.CN) || '',
          issuer_org: (cert.issuer && (cert.issuer.O || cert.issuer.CN)) || '',
          issuer_cn: (cert.issuer && cert.issuer.CN) || '',
          san: parseSan(cert.subjectaltname),
          protocol: socket.getProtocol ? socket.getProtocol() : null,
          serial_number: cert.serialNumber || '',
          fingerprint256: cert.fingerprint256 || ''
        });
      } catch (e) {
        finish({ host, port, status: 'error', error: String(e && e.message || e) });
      }
    });

    socket.setTimeout(timeout, () => {
      finish({ host, port, status: 'error', error: 'TLS handshake timeout (' + timeout + 'ms)' });
    });

    socket.on('error', (err) => {
      finish({ host, port, status: 'error', error: String(err && (err.code || err.message) || err) });
    });
  });
}

async function checkDomainDns(rawHost) {
  const { host } = normalizeHost(rawHost);
  if (!host) return { host: '', ns: [], mx: [], caa: [] };
  const safe = async (fn) => {
    try { return await fn(); } catch { return []; }
  };
  const [ns, mx, caa] = await Promise.all([
    safe(() => dns.promises.resolveNs(host)),
    safe(() => dns.promises.resolveMx(host)),
    safe(() => dns.promises.resolveCaa(host))
  ]);
  return {
    host,
    ns: (ns || []).slice(0, 6),
    mx: (mx || []).sort((a, b) => a.priority - b.priority).map(m => `${m.exchange} (prio ${m.priority})`).slice(0, 6),
    caa: (caa || []).map(c => `${c.critical ? 'critical ' : ''}${c.issue ? 'issue=' + c.issue : c.issuewild ? 'issuewild=' + c.issuewild : c.iodef ? 'iodef=' + c.iodef : JSON.stringify(c)}`).slice(0, 6)
  };
}

const RANK = { expired: 0, error: 1, critical: 2, warning: 3, ok: 4 };

async function auditDomains(domains, opts) {
  const options = opts || {};
  const list = [...new Set(
    [].concat(domains || [])
      .flatMap(d => String(d).split(/[\s,;]+/))
      .map(d => d.trim())
      .filter(Boolean)
  )].slice(0, 30);

  const includeDns = options.includeDns !== false;
  const results = [];
  const batchSize = 5;
  for (let i = 0; i < list.length; i += batchSize) {
    const chunk = list.slice(i, i + batchSize);
    const items = await Promise.all(chunk.map(async (d) => {
      const ssl = await checkSslCert(d, options);
      if (includeDns && ssl.host) {
        ssl.dns = await checkDomainDns(ssl.host);
      }
      return ssl;
    }));
    results.push(...items);
  }

  results.sort((a, b) => {
    const ra = RANK[a.status] ?? 9;
    const rb = RANK[b.status] ?? 9;
    if (ra !== rb) return ra - rb;
    return (a.days_remaining ?? 99999) - (b.days_remaining ?? 99999);
  });

  const summary = { total: results.length, expired: 0, critical: 0, warning: 0, ok: 0, error: 0 };
  for (const r of results) {
    if (summary[r.status] != null) summary[r.status] += 1;
  }

  return { checked_at: new Date().toISOString(), summary, results };
}

function renderRunbookMarkdown(clientName, audit) {
  const client = String(clientName || 'Client').trim();
  const lines = [
    `# IT Documentation & SSL Renewal Runbook — ${client}`,
    '',
    `- Audited at: ${audit.checked_at}`,
    `- Summary: ${audit.summary.total} domains (${audit.summary.expired} expired, ${audit.summary.critical} critical <=14d, ${audit.summary.warning} warning <=30d, ${audit.summary.ok} ok, ${audit.summary.error} error)`,
    '',
    '| Domain | Status | Days Left | Expires (UTC) | Issuer | Auth | CAA Records |',
    '|---|---|---:|---|---|---|---|'
  ];

  for (const r of audit.results) {
    const days = r.days_remaining != null ? String(r.days_remaining) : '-';
    const exp = r.valid_to ? r.valid_to.slice(0, 10) : (r.error || '-');
    const iss = r.issuer_org || '-';
    const auth = r.status === 'error' ? 'ERR' : (r.authorized ? 'valid' : (r.authorization_error || 'untrusted'));
    const caa = r.dns && r.dns.caa && r.dns.caa.length ? r.dns.caa.join('; ') : 'none';
    lines.push(`| ${r.host || '-'} | ${r.status.toUpperCase()} | ${days} | ${exp} | ${iss} | ${auth} | ${caa} |`);
  }

  lines.push(
    '',
    '## Standard Renewal Escalation Procedure',
    '1. **30 days before expiry (WARNING)**: Verify auto-renewal daemon (ACME/Certbot/Cloudflare/ALB) and CAA records.',
    '2. **14 days before expiry (CRITICAL)**: Open P2 MSP ticket, confirm DNS provider access, and test staging renewal.',
    '3. **Expired / Untrusted**: Escalate P1, rotate certificate immediately, and record incident in client IT documentation.',
    ''
  );
  return lines.join('\n');
}

module.exports = {
  VERSION,
  normalizeHost,
  checkSslCert,
  checkDomainDns,
  auditDomains,
  renderRunbookMarkdown
};
