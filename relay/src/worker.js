// SPDX-License-Identifier: GPL-3.0-or-later
// Cloudflare entry point. All logic lives in relay.js and gate.js, which the
// tests run under Node without this file (cloudflare:workers exists only in
// the Workers runtime).
import { DurableObject } from 'cloudflare:workers';
import { GateCore } from './gate.js';
import { handle, scheduled } from './relay.js';

export class Gate extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.core = new GateCore(ctx.storage); }
  admit(a) { return this.core.admit(a); }
  reserve(a) { return this.core.reserve(a); }
  commit(a) { return this.core.commit(a); }
  recoverDelivery(a) { return this.core.recoverDelivery(a); }
  disable(a) { return this.core.disable(a); }
  due(a) { return this.core.due(a); }
  settle(a) { return this.core.settle(a); }
  status(a) { return this.core.status(a); }
  alerted(a) { return this.core.alerted(a); }
  cleanup(a) { return this.core.cleanup(a); }
  begin(a) { return this.core.begin(a); }
  finish(a) { return this.core.finish(a); }
  tokens(a) { return this.core.tokens(a); }
  claimShot(a) { return this.core.claimShot(a); }
  commitShot(a) { return this.core.commitShot(a); }
}

const deps = { gate: env => env.GATE.get(env.GATE.idFromName('gate')), now: () => Date.now() };

export default {
  fetch(request, env) { return handle(request, env, deps); },
  scheduled(event, env, ctx) { ctx.waitUntil(scheduled(env, deps)); },
};
