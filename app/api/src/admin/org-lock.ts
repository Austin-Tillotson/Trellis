// The "org" advisory lock. Every change to the reporting line (create, update, deactivate,
// reactivate) takes it exclusively for its whole transaction, so loop checks and the one-head
// rule can't race: two admins' changes run one after the other, each seeing the other's result.
// Time-off submits take it shared (2.3's requestTimeOff), so a new request reads the manager
// either before or after an org change, never in the middle of one.
import { sql } from 'drizzle-orm';
import type { Db } from '../db/client';

/** An arbitrary but fixed key, unique to the org lock in this database (see PIN_LOCK_KEY). */
export const ORG_LOCK_KEY = 2_505_003;

/** A transaction, as `db.transaction` hands it to its callback. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Takes the org lock exclusively, held until `tx` ends. */
export async function lockOrg(tx: Tx): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(${ORG_LOCK_KEY})`);
}

/**
 * Takes the org lock shared, held until `tx` ends: for reads that must not interleave with an org
 * change, such as submitting time off (the approver is the manager at that moment). Shared holders
 * never wait for each other, only for an org change in progress.
 */
export async function lockOrgShared(tx: Tx): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock_shared(${ORG_LOCK_KEY})`);
}
