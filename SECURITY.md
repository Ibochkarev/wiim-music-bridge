## Security Policy

### Reporting a vulnerability

Please do not open a public issue for security problems. Send a private report to the
maintainer (GitHub Security Advisories are preferred: "Report a vulnerability" in the
Security tab of the repository).

Include: affected version/commit, steps to reproduce, impact, and any suggested fix.

Never include a real Yandex Music token or a signed stream URL in a report, issue or PR.

### Scope

In scope: the bridge itself (Node.js server, Python adapter, admin endpoints, proxy),
configuration handling, and documentation that could lead to an insecure setup.

Out of scope: vulnerabilities in WiiM devices or WiiM Home, in the Yandex Music service,
or in third-party dependencies (report those upstream, but we still want to know).

### Supported versions

The project is pre-1.0: fixes go to the `main` branch.
