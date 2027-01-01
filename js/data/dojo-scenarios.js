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
import { scenario as videoUpload } from './dojo/video-upload.js';
import { scenario as liveScore } from './dojo/live-score.js';
import { scenario as liveStream } from './dojo/live-stream.js';
import { scenario as serverlessApi } from './dojo/serverless-api.js';
import { scenario as asyncOrders } from './dojo/async-orders.js';
import { scenario as eventFanout } from './dojo/event-fanout.js';
import { scenario as orderAndNotify } from './dojo/order-and-notify.js';
import { scenario as longReport } from './dojo/long-report.js';
import { scenario as sagaBooking } from './dojo/saga-booking.js';
import { scenario as bulkFiles } from './dojo/bulk-files.js';
import { scenario as ranking } from './dojo/ranking.js';
import { scenario as lambdaRdb } from './dojo/lambda-rdb.js';
import { scenario as productSearch } from './dojo/product-search.js';
import { scenario as flashSaleStock } from './dojo/flash-sale-stock.js';
import { scenario as saasTenantData } from './dojo/saas-tenant-data.js';
import { scenario as fileServer } from './dojo/file-server.js';
import { scenario as serverMove } from './dojo/server-move.js';
import { scenario as dbMigration } from './dojo/db-migration.js';
import { scenario as memberSystem } from './dojo/member-system.js';
import { scenario as cartPeak } from './dojo/cart-peak.js';
import { scenario as backupVault } from './dojo/backup-vault.js';
import { scenario as staticStability } from './dojo/static-stability.js';
import { scenario as slowDependency } from './dojo/slow-dependency.js';
import { scenario as drRegion } from './dojo/dr-region.js';
import { scenario as azBrownout } from './dojo/az-brownout.js';
import { scenario as cells } from './dojo/cells.js';
import { scenario as coreBankingRegion } from './dojo/core-banking-region.js';
import { scenario as multiAccount } from './dojo/multi-account.js';
import { scenario as opsAccess } from './dojo/ops-access.js';
import { scenario as vendorAccess } from './dojo/vendor-access.js';
import { scenario as workforceAccess } from './dojo/workforce-access.js';
import { scenario as ddosFlood } from './dojo/ddos-flood.js';
import { scenario as compromisedEc2 } from './dojo/compromised-ec2.js';
import { scenario as dataPerimeter } from './dojo/data-perimeter.js';
import { scenario as vpcEgress } from './dojo/vpc-egress.js';
import { scenario as saasPrivatelink } from './dojo/saas-privatelink.js';
import { scenario as globalUdp } from './dojo/global-udp.js';
import { scenario as hybridDns } from './dojo/hybrid-dns.js';
import { scenario as hybridNetwork } from './dojo/hybrid-network.js';
import { scenario as centralInspection } from './dojo/central-inspection.js';
import { scenario as overlappingCidr } from './dojo/overlapping-cidr.js';
import { scenario as logAnalytics } from './dojo/log-analytics.js';
import { scenario as zeroEtl } from './dojo/zero-etl.js';
import { scenario as cdcLake } from './dojo/cdc-lake.js';
import { scenario as streamEventTime } from './dojo/stream-event-time.js';
import { scenario as usageMetering } from './dojo/usage-metering.js';
import { scenario as ragSupport } from './dojo/rag-support.js';
import { scenario as inferHeavy } from './dojo/infer-heavy.js';
import { scenario as llmCost } from './dojo/llm-cost.js';
import { scenario as modelRelease } from './dojo/model-release.js';
import { scenario as agentApproval } from './dojo/agent-approval.js';
import { scenario as batchSpot } from './dojo/batch-spot.js';
import { scenario as s3Tiering } from './dojo/s3-tiering.js';
import { scenario as safeDeploy } from './dojo/safe-deploy.js';
import { scenario as goldenImage } from './dojo/golden-image.js';
import { scenario as alarmNoise } from './dojo/alarm-noise.js';
import { scenario as pipelineAccounts } from './dojo/pipeline-accounts.js';

export const DOJO_SCENARIOS = Object.freeze([
  staticGlobal,
  haWeb,
  readHeavy,
  videoUpload,
  liveScore,
  liveStream,
  serverlessApi,
  asyncOrders,
  eventFanout,
  orderAndNotify,
  longReport,
  sagaBooking,
  bulkFiles,
  ranking,
  lambdaRdb,
  productSearch,
  flashSaleStock,
  saasTenantData,
  fileServer,
  serverMove,
  dbMigration,
  memberSystem,
  cartPeak,
  backupVault,
  staticStability,
  slowDependency,
  drRegion,
  azBrownout,
  cells,
  coreBankingRegion,
  multiAccount,
  opsAccess,
  vendorAccess,
  workforceAccess,
  ddosFlood,
  compromisedEc2,
  dataPerimeter,
  vpcEgress,
  saasPrivatelink,
  globalUdp,
  hybridDns,
  hybridNetwork,
  centralInspection,
  overlappingCidr,
  logAnalytics,
  zeroEtl,
  cdcLake,
  streamEventTime,
  usageMetering,
  ragSupport,
  inferHeavy,
  llmCost,
  modelRelease,
  agentApproval,
  batchSpot,
  s3Tiering,
  safeDeploy,
  goldenImage,
  alarmNoise,
  pipelineAccounts,
]);

export function getDojoScenario(id) {
  return DOJO_SCENARIOS.find((s) => s.id === id) || null;
}
