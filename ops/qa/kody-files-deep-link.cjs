#!/usr/bin/env node
'use strict';

// Four local production-browser checks: 390x844 and 1280x844, light and dark.
// DEEP_LINK_FIXTURE is a credential-free JSON snapshot of the requested file.
// Set DEEP_LINK_REAL=1 to verify the app's reads against GitHub with the host's
// existing gh credential, held only in the capture script's Node process.
const { spawnSync } = require('node:child_process');
const { existsSync } = require('node:fs');
const repo = process.env.KODY_FILES_REPO || '/srv/codex/repos/kody-files';
const script = `${repo}/scripts/verify-deep-link.mjs`;
if (!existsSync(script) || !process.env.DEEP_LINK_FIXTURE) {
  console.error('Set DEEP_LINK_FIXTURE and ensure the Kody Files checkout is available.');
  process.exitCode = 1;
} else {
  const result = spawnSync(process.execPath, [script], { cwd: repo, env: process.env, stdio: 'inherit', timeout: 240000 });
  process.exitCode = result.status === 0 ? 0 : 1;
}
