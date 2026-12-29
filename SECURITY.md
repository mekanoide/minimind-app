# Security policy

## Supported versions

Security fixes land on `main` and in the latest tagged release. Older releases
do not receive backported fixes unless stated otherwise in a release note.

## Reporting a vulnerability

Please report suspected vulnerabilities **privately** by email to
**hello@minimind.es**. Do not open a public issue, discussion or pull request
for a security problem before a fix has been released.

Include as much of the following as you can:

- the affected version or commit;
- a description of the issue and its impact;
- steps to reproduce or a proof of concept;
- any suggested mitigation;
- how you would like to be credited (optional).

We aim to acknowledge reports within a few days and will keep you updated on
the assessment and fix. There is currently no paid bug bounty programme.

## Scope

In scope:

- the client application in this repository (`app/`);
- the encryption, key wrapping, sharing and sync logic;
- the database migrations and row-level security policies in `supabase/`.

Out of scope:

- testing against other people's accounts, Spaces or content without their
  explicit permission;
- denial-of-service, spam, social engineering or physical attacks;
- vulnerabilities in third-party services (report those to the provider);
- automated scanning that degrades the service.

Please do not access, modify or exfiltrate data that does not belong to you.
If you accidentally encounter someone else's data, stop and tell us.

## Disclosure

We will coordinate disclosure with you. Once a fix is available we may publish
a security advisory describing the issue, its impact and the fixed version.
We are happy to credit reporters who wish to be named.

## Security model and known limitations

See [`docs/SECURITY.md`](docs/SECURITY.md) for the architecture, what the server
can and cannot see, and the current known limitations. The code has not yet
undergone an independent third-party security audit.
