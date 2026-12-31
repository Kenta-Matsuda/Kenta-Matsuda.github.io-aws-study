/**
 * Architecture Dojo (アーキテクチャ道場) — every scenario, in display order.
 *
 * The app does not import this file: it starts from the generated list
 * js/data/dojo-catalog.js and loads one scenario (js/data/dojo/<id>.js) when it
 * is opened. This list is for scripts and tests, and it is the source of the
 * catalogue. After changing it or a scenario, run:
 *   node scripts/sync-dojo-catalog.mjs
 *
 * Each scenario is plain data interpreted by js/dojoEngine.js: a diagram with
 * slots, the options for each slot (with machine-readable attributes), the
 * events that hit the design and the rules that say what each kind of design
 * does under each event. Text is bilingual: L(ja, en).
 *
 * Authoring rules (see docs/issues/architecture-dojo.md):
 *  - State only well-established AWS behaviour. No prices, quotas or exact
 *    timings; cost is a relative index.
 *  - `source` names the official article or documentation the design comes from.
 *  - A rule's `why` must explain the mechanism in the words an exam would use.
 *  - `solution` must earn three stars and every entry of `traps` must fail the
 *    requirement it names (tests/architecture-dojo.spec.mjs brute-forces both).
 *  - This is a teaching model. Numbers such as "70% served while scaling out"
 *    illustrate a behaviour; they are not measurements.
 */

import { scenario as staticGlobal } from './dojo/static-global.js';
import { scenario as haWeb } from './dojo/ha-web.js';
import { scenario as readHeavy } from './dojo/read-heavy.js';
import { scenario as serverlessApi } from './dojo/serverless-api.js';
import { scenario as asyncOrders } from './dojo/async-orders.js';
import { scenario as eventFanout } from './dojo/event-fanout.js';
import { scenario as sagaBooking } from './dojo/saga-booking.js';
import { scenario as backupVault } from './dojo/backup-vault.js';
import { scenario as dbMigration } from './dojo/db-migration.js';
import { scenario as drRegion } from './dojo/dr-region.js';
import { scenario as multiAccount } from './dojo/multi-account.js';
import { scenario as ddosFlood } from './dojo/ddos-flood.js';
import { scenario as opsAccess } from './dojo/ops-access.js';
import { scenario as vpcEgress } from './dojo/vpc-egress.js';
import { scenario as saasPrivatelink } from './dojo/saas-privatelink.js';
import { scenario as hybridNetwork } from './dojo/hybrid-network.js';
import { scenario as logAnalytics } from './dojo/log-analytics.js';
import { scenario as ragSupport } from './dojo/rag-support.js';
import { scenario as batchSpot } from './dojo/batch-spot.js';
import { scenario as safeDeploy } from './dojo/safe-deploy.js';

export const DOJO_SCENARIOS = Object.freeze([
  staticGlobal,
  haWeb,
  readHeavy,
  serverlessApi,
  asyncOrders,
  eventFanout,
  sagaBooking,
  backupVault,
  dbMigration,
  drRegion,
  multiAccount,
  ddosFlood,
  opsAccess,
  vpcEgress,
  saasPrivatelink,
  hybridNetwork,
  logAnalytics,
  ragSupport,
  batchSpot,
  safeDeploy,
]);

export function getDojoScenario(id) {
  return DOJO_SCENARIOS.find((s) => s.id === id) || null;
}
