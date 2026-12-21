// SPDX-License-Identifier: GPL-3.0-or-later
// Run the suite against a temporary profile. Real saves are a separate opt-in.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {spawnSync} = require('node:child_process');
const profile = fs.mkdtempSync(path.join(os.tmpdir(),'watchkeeper-fixtures-'));
const env = {...process.env, LOCALAPPDATA:profile, USERPROFILE:profile,
  WATCH_GAME:profile, WATCH_NO_OPEN:'1', WATCH_TEST_FIXTURES:'1'};
delete env.WATCH_SAVES;
delete env.WATCH_FEED;
try {
  for (const args of [
    ['build-bridge.cjs'], ['desktop/parser/build.cjs'],
    ['test-helm.cjs'], ['test-dashboard.cjs'], ['test-chart.cjs'],
    ['test-cargo.cjs'], ['test-item-icons.cjs'], ['test-field.cjs'], ['test-instruments.cjs'], ['test-onboard.cjs'], ['test-deck.cjs'], ['test-layout-grid.cjs'], ['test-release.cjs'], ['test-updates.cjs'], ['test-discord-release.cjs'], ['test-save.cjs'], ['test-server.cjs'],
    ['test-feedback.cjs'], ['test-report.cjs'], ['test-app.cjs'], ['relay/test/test-relay.mjs'], ['desktop/parser/test.cjs','--fixtures']
  ]) {
    console.log('\nRunning ' + args.join(' '));
    const child=spawnSync(process.execPath,args,{cwd:__dirname,env,stdio:'inherit'});
    if (child.error) throw child.error;
    if (child.status !== 0) {
      process.exitCode=child.status || 1;
      break;
    }
  }
} finally {
  fs.rmdirSync(profile);
}
