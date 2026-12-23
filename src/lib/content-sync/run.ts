import { revalidatePath } from 'next/cache';
import type { DbSyncLog } from '@/lib/db';
import { sendWebhookAlert } from '@/lib/notifications';
import { reportError, type ReportArea } from '@/lib/report-error';
import * as store from './store';
import type { ContentSource, RunCounts, RunRequest, SourceItem, SyncResult } from './types';

/** A cron run is skipped when a run of the same content type completed this recently */
const THROTTLE_MS = 5 * 60 * 1000;

/** Leaves a push receiver, which has 60 seconds, time to finish the photo it is on */
const DEFAULT_BUDGET_MS = 45 * 1000;

/** The Removal guard holds removals that reach this count AND exceed this share of what is stored */
const GUARD_MIN_COUNT = 5;
const GUARD_MAX_SHARE = 0.2;

/** Failures a failure email describes before it only counts the rest */
const MAX_EMAILED_FAILURES = 10;

/** What differs between content types; runContentSync holds everything they share */
export interface ContentDefinition<Item extends SourceItem> {
  name: string;
  logType: DbSyncLog['sync_type'];
  area: ReportArea;
  /** Pages that show this content */
  pages: string[];
  /** Route a person calls to release held removals */
  syncRoute: string;
  source: ContentSource<Item>;
  storedKeys(): Promise<Set<string>>;
  write(item: Item): Promise<store.WriteAction | 'unsupported'>;
  /**
   * For content that is slow to write the first time. Items we already have are
   * updated together here, returning how many changed. Only new items go through
   * write(), and they are deferred once the time budget is spent.
   */
  updateStored?(items: Item[]): Promise<number>;
  remove(key: string): Promise<void>;
}

export function emptyCounts(): RunCounts {
  return {
    listed: 0,
    created: 0,
    updated: 0,
    unchanged: 0,
    removed: 0,
    held: 0,
    failed: 0,
    unsupported: 0,
    deferred: 0,
  };
}

function summarize(counts: RunCounts): string {
  const parts = [
    `Created: ${counts.created}`,
    `Updated: ${counts.updated}`,
    `Unchanged: ${counts.unchanged}`,
    `Removed: ${counts.removed}`,
  ];
  if (counts.failed > 0) parts.push(`Failed: ${counts.failed}`);
  if (counts.unsupported > 0) parts.push(`Unsupported: ${counts.unsupported}`);
  if (counts.deferred > 0) parts.push(`Deferred: ${counts.deferred}`);
  if (counts.held > 0) parts.push(`${store.HELD_LABEL}${counts.held}`);
  return parts.join(', ');
}

type FinalOutcome = Exclude<SyncResult['outcome'], 'throttled'>;

const LOG_STATUS: Record<Exclude<FinalOutcome, 'failed'>, DbSyncLog['status']> = {
  synced: 'success',
  removals_held: 'removals_held',
};

function finalOutcome(counts: RunCounts): FinalOutcome {
  if (counts.failed > 0) return 'failed';
  return counts.held > 0 ? 'removals_held' : 'synced';
}

function guardHolds(removals: number, stored: number, listed: number): boolean {
  if (removals === 0) return false;
  return listed === 0 || (removals >= GUARD_MIN_COUNT && removals / stored > GUARD_MAX_SHARE);
}

export async function runContentSync<Item extends SourceItem>(
  content: ContentDefinition<Item>,
  request: RunRequest
): Promise<SyncResult> {
  const { name, area, logType } = content;
  const { trigger, budgetMs = DEFAULT_BUDGET_MS } = request;
  const deadline = Date.now() + budgetMs;
  const counts = emptyCounts();
  /** One line per failure, for the failure email */
  const failures: string[] = [];

  function report(error: unknown, step: string, extra?: Record<string, unknown>): void {
    console.error(`Content sync of ${name} failed at ${step}:`, error);
    reportError(error, { area, tags: { trigger, step }, extra });
  }

  function fail(what: string, error: unknown, step: string, extra?: Record<string, unknown>): void {
    failures.push(`${what}: ${error}`);
    report(error, step, extra);
  }

  /**
   * Email about a failed run, unless an earlier run in the same spell of
   * failures already did. Then log it, noting whether that email has gone out.
   * If it hasn't, the next failed run tries again.
   */
  async function emailAndLogFailure(
    problem: string,
    logMessage: string,
    alreadyEmailed: boolean,
    emailedLabel: string
  ): Promise<void> {
    const unlisted = failures.length - MAX_EMAILED_FAILURES;
    const emailed =
      alreadyEmailed ||
      (await sendWebhookAlert({
        type: 'sync_failed',
        message: `${problem} You normally won't get another email about this until a sync of ${name} has worked and then failed again.`,
        details: {
          failures: [...failures.slice(0, MAX_EMAILED_FAILURES), ...(unlisted > 0 ? [`and ${unlisted} more`] : [])],
          counts,
        },
      }));
    await log('error', emailed ? `${logMessage}${emailedLabel}` : logMessage);
  }

  async function log(status: DbSyncLog['status'], message: string): Promise<void> {
    try {
      await store.logRun({ sync_type: logType, status, message, triggered_by: trigger });
    } catch (error) {
      report(error, 'log');
    }
  }

  async function writeAll(items: Item[], storedKeys: Set<string>): Promise<void> {
    let toWrite = items;

    if (content.updateStored) {
      const known = items.filter((item) => storedKeys.has(item.key));
      toWrite = items.filter((item) => !storedKeys.has(item.key));
      try {
        const updated = await content.updateStored(known);
        counts.updated += updated;
        counts.unchanged += known.length - updated;
      } catch (error) {
        counts.failed += known.length;
        fail(`Updating the ${known.length} ${name} already on the site`, error, 'update-stored');
      }
    }

    for (const item of toWrite) {
      if (content.updateStored && Date.now() >= deadline) {
        counts.deferred++;
        continue;
      }
      try {
        counts[await content.write(item)]++;
      } catch (error) {
        counts.failed++;
        fail(item.title, error, 'write', { key: item.key });
      }
    }
  }

  async function removeMissing(items: Item[], storedKeys: Set<string>): Promise<void> {
    const listedKeys = new Set(items.map((item) => item.key));
    const missing = [...storedKeys].filter((key) => !listedKeys.has(key));

    const released = request.trigger === 'manual' && request.releaseHeldRemovals === true;
    if (!released && guardHolds(missing.length, storedKeys.size, items.length)) {
      counts.held = missing.length;
      report(new Error(`Held removals of ${name}`), 'removal-guard', {
        held: missing.length,
        stored: storedKeys.size,
        listed: items.length,
      });
      return;
    }

    for (const key of missing) {
      try {
        await content.remove(key);
        counts.removed++;
      } catch (error) {
        counts.failed++;
        fail(`Removing one that is gone from Google (${key})`, error, 'remove', { key });
      }
    }
  }

  try {
    if (trigger === 'cron' && (await store.completedRunWithin(logType, THROTTLE_MS))) {
      return {
        success: true,
        outcome: 'throttled',
        message: `Sync of ${name} skipped: one completed in the last 5 minutes`,
        details: counts,
      };
    }

    const items = await content.source.list();
    const storedKeys = await content.storedKeys();
    counts.listed = items.length;

    await writeAll(items, storedKeys);
    await removeMissing(items, storedKeys);

    for (const page of content.pages) revalidatePath(page);

    const summary = summarize(counts);
    console.log(`Content sync of ${name} complete - ${summary}`);

    const lastRun = await store.lastRun(logType);
    const outcome = finalOutcome(counts);
    if (outcome === 'failed') {
      await emailAndLogFailure(
        `Not all ${name} could be synced. The sync went ahead with the rest.`,
        summary,
        lastRun.failureEmailed,
        store.FAILURE_EMAILED
      );
    } else {
      await log(LOG_STATUS[outcome], summary);
    }

    if (counts.held > 0 && !lastRun.held) {
      await sendWebhookAlert({
        type: 'removals_held',
        message:
          `${counts.held} ${name} are missing from Google but were kept on the site, in case Google was read wrongly. ` +
          `If they really are gone, POST to ${content.syncRoute}?release-held-removals=true to remove them.`,
        details: counts,
      });
    }

    return {
      success: outcome !== 'failed',
      outcome,
      message: `Sync of ${name} complete - ${summary}`,
      details: counts,
    };
  } catch (error) {
    report(error, 'run');
    failures.unshift(`${error}`);
    // An earlier email about failed items doesn't cover this, because now nothing syncs.
    // If the database is down we can't tell whether we've emailed, so email anyway.
    const alreadyEmailed = await store.lastRun(logType).then(
      (lastRun) => lastRun.runFailureEmailed,
      () => false
    );
    await emailAndLogFailure(
      `The sync of ${name} failed, so the site may be out of date.`,
      `${error}`,
      alreadyEmailed,
      store.RUN_FAILURE_EMAILED
    );
    return { success: false, outcome: 'failed', message: `Failed to sync ${name}: ${error}`, details: counts };
  }
}
