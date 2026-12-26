import { BUILT_IN_PROVIDER, mediaDnsProvider } from "./dns.js";
import { createEdgeRun } from "./lease.js";
import { maintainLan, maintainTailnet } from "./lan.js";
import { maintainWan } from "./wan.js";

// One run of the node's media names, as the Worker's cron trigger runs it
// (Agent Note 2026-10-12-lan-direct-play,
// Agent Note 2026-10-13-media-off-the-worker,
// Agent Note 2026-10-14-dns-provider-plugins,
// Agent Note 2026-12-26-tailnet-direct-play): the LAN name, the remote one,
// then the tailnet's, sharing one run, so at most one certificate is ordered between them.
// While another run's order holds the lease (lease.js) the run chooses no
// name and orders nothing, and does the rest. A failure of one path, the
// plugins' loading included, is logged as "<path> maintenance failed" and
// never stops the others. The plugins' control entries load only for an
// instance whose media.dns chose a plugin's provider.

const consoleLog = (record) => console.log(record);

const providersFor = async (env, loadProviders) => (mediaDnsProvider(env) === BUILT_IN_PROVIDER ? [] : await loadProviders());

/**
 * The owner's "Check now" and remote-access switch in settings (api/owner.js):
 * runs of their own that a person waits on, so a provider whose nameservers
 * need time gets no new name and no order inside the request; the cron run
 * does both.
 * @param {object} [options]  loadProviders() as below; `onPathsChanged(env)`
 *   for the remote check; lan and wan as below
 */
export function ownerChecks({ loadProviders = async () => [], onPathsChanged = async () => {}, lan = {}, tailnet = {}, wan = {} } = {}) {
  return {
    checkLan: async (env) => maintainLan(env, { ...lan, providers: await providersFor(env, loadProviders), interactive: true }),
    checkTailnet: async (env) => maintainTailnet(env, { ...tailnet, providers: await providersFor(env, loadProviders), interactive: true }),
    checkWan: async (env) => maintainWan(env, { onPathsChanged: () => onPathsChanged(env), ...wan, providers: await providersFor(env, loadProviders), interactive: true }),
  };
}

/**
 * @param {object} env  the Worker's env
 * @param {object} [options]
 *   loadProviders() → the plugins' DNS providers (plugins.js); lan, wan, and
 *   tailnet are the options of maintainLan() and the others, test seams included
 * @returns {Promise<{ lan?: object, wan?: object, tailnet?: object }>} the owner's views of the paths that ran
 */
export async function maintainMediaNames(env, { loadProviders = async () => [], lan = {}, wan = {}, tailnet = {}, now = () => Date.now(), log = consoleLog } = {}) {
  const run = createEdgeRun(env.OAUTH_KV, { now });
  let providers = null;
  const views = {};
  try {
    for (const [path, label, maintain, options] of [["lan", "LAN", maintainLan, lan], ["wan", "Remote", maintainWan, wan], ["tailnet", "Tailnet", maintainTailnet, tailnet]]) {
      try {
        providers ??= await providersFor(env, loadProviders);
        views[path] = await maintain(env, { now, log, ...options, providers, run });
      } catch (error) {
        console.error(`${label} maintenance failed`, error);
      }
    }
  } finally {
    await run.done();
  }
  return views;
}
