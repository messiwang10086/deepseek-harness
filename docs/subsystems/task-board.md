# Task Board

English | [中文](task-board.zh.md)

[`@deepseek-ai/dsh-task-board`](../../packages/board/task-board) owns a durable board of work cards: what each card is, which column it sits in, which existing Session its work lives in, and the one column move an ending agent run makes by itself. The board is a storage-domain owner, not Session-log content and not a projection.

It links cards to Sessions that **already exist** and never creates one. That is what lets it be a passive observer: it holds no Agent, so a card cannot start work, and every automatic transition is a reaction to a run someone else drove.

Source: [`packages/board/task-board/src/types.ts`](../../packages/board/task-board/src/types.ts)

## Public types

```ts type-equiv
/** Identifies one board card across its durable revisions. */
type TaskId = Branded<'TaskId'>
```

```ts type-equiv
/**
 * The board's column vocabulary — the one axis a card moves along.
 *
 * `review` is deliberately terminal-adjacent rather than terminal: an agent
 * run that finishes lands work THERE, never in `done`, because "the agent
 * stopped" and "a human accepted it" are different facts and only the second
 * one may close a card. `done` is reachable only by a human move.
 */
type TaskStatus = 'backlog' | 'todo' | 'running' | 'review' | 'done'
```

```ts type-equiv
/**
 * Why a card left `running`. Retained because "finished on its own" and
 * "someone stopped it" read identically once the card sits in `review`, and
 * only this field distinguishes them after the fact.
 */
type TaskRunOutcome = 'completed' | 'cancelled' | 'failed'
```

```ts type-equiv
/** One durable board card. */
interface TaskCard {
  readonly id: TaskId
  /** Single-line human intent; the card's whole title. */
  readonly title: string
  /** Optional longer intent shown when the card is opened. */
  readonly detail?: string
  /** Current column. */
  readonly status: TaskStatus
  /**
   * The session this card's work lives in. A card is linked to an EXISTING
   * session — this package never creates one — so absence means "not yet
   * assigned to any conversation", which is what keeps `backlog` honest.
   */
  readonly sessionId?: string
  /** Display order within the card's column; lower sorts first. */
  readonly order: number
  /** Outcome of the most recent agent run, when one has ended. */
  readonly lastOutcome?: TaskRunOutcome
  /** Epoch ms of creation. */
  readonly createdAt: number
  /** Epoch ms of the latest mutation, including an automatic one. */
  readonly updatedAt: number
  /**
   * Positive revision incremented by every durable mutation; the
   * compare-and-set token a client echoes back on a move.
   */
  readonly revision: number
}
```

```ts type-equiv
/** Create one card. */
interface CreateTaskRequest {
  readonly title: string
  readonly detail?: string
  /** Column the card opens in; defaults to `backlog`. */
  readonly status?: TaskStatus
  /** Existing session to link on creation. */
  readonly sessionId?: string
}
```

```ts type-equiv
/** Fields an edit may change; at least one must be present. */
interface EditTaskRequest {
  readonly id: TaskId
  /** Observed revision; a mismatch is rejected rather than overwritten. */
  readonly revision: number
  readonly title?: string
  readonly detail?: string
  /** Link, or relink, the card to an existing session. */
  readonly sessionId?: string
}
```

```ts type-equiv
/** Move one card to a column and position. */
interface MoveTaskRequest {
  readonly id: TaskId
  readonly revision: number
  readonly status: TaskStatus
  /**
   * Insert before this sibling; append to the column's end when absent.
   */
  readonly beforeId?: TaskId
}
```

```ts type-equiv
/** Delete one card. */
interface DeleteTaskRequest {
  readonly id: TaskId
  readonly revision: number
}
```

```ts type-equiv
/** The whole board, in one snapshot. */
interface TaskBoardSnapshot {
  /** Every card, pre-sorted by column then `order`. */
  readonly cards: readonly TaskCard[]
}
```

```ts type-equiv
/**
 * What changed on the board, as carried by the `taskBoard/changed` event. The
 * whole card rides along on a change so a consumer applies one value rather
 * than re-reading the board per event; a removal carries only the id, because
 * there is no post-change card to send.
 *
 * Declared here rather than beside the event so a client aggregate can name
 * the payload without pulling cordis into its compilation face.
 */
type TaskBoardChange =
  | { readonly kind: 'upsert'; readonly card: TaskCard }
  | { readonly kind: 'remove'; readonly id: string }
```

## Failure vocabulary

Every business rejection is **returned** as a value, never thrown. A thrown error reaches the wire as the gateway's generic `internal` code with its own code erased, which would leave a client unable to tell a lost revision race from an unreachable Host — the one distinction the board's reconciliation depends on.

```ts type-equiv
/** The addressed card does not exist. */
interface TaskNotFound {
  readonly code: 'task-not-found'
  readonly id: TaskId
}
```

```ts type-equiv
/**
 * A mutation did not match the addressed card's current revision. Carries the
 * authoritative card so a losing racer reconciles from this reply instead of
 * refetching the whole board.
 */
interface TaskRevisionConflict {
  readonly code: 'revision-conflict'
  readonly current: TaskCard
}
```

```ts type-equiv
/** A supplied title contains no non-whitespace character, or is too long. */
interface TaskInvalidTitle {
  readonly code: 'invalid-title'
  readonly maxLength: number
}
```

```ts type-equiv
/** A supplied detail exceeds the accepted length. */
interface TaskInvalidDetail {
  readonly code: 'invalid-detail'
  readonly maxLength: number
}
```

```ts type-equiv
/** A supplied status is outside the closed column vocabulary. */
interface TaskInvalidStatus {
  readonly code: 'invalid-status'
  readonly status: string
}
```

```ts type-equiv
/** An edit named no changeable field. */
interface TaskEmptyEdit {
  readonly code: 'empty-edit'
}
```

```ts type-equiv
/** Failures shared by the public board operations. */
type TaskBoardFailure =
  | TaskNotFound
  | TaskRevisionConflict
  | TaskInvalidTitle
  | TaskInvalidDetail
  | TaskInvalidStatus
  | TaskEmptyEdit
```

```ts type-equiv
/** Successful public operation result. */
interface TaskBoardSuccess<T> {
  readonly ok: true
  readonly value: T
}
```

```ts type-equiv
/** Rejected public operation result with a stable business failure. */
interface TaskBoardRejected<E extends TaskBoardFailure> {
  readonly ok: false
  readonly error: E
}
```

```ts type-equiv
/** Result returned by `create`. */
type CreateTaskResult =
  | TaskBoardSuccess<TaskCard>
  | TaskBoardRejected<TaskInvalidTitle | TaskInvalidDetail | TaskInvalidStatus>
```

```ts type-equiv
/** Result returned by `edit`. */
type EditTaskResult =
  | TaskBoardSuccess<TaskCard>
  | TaskBoardRejected<
    TaskNotFound | TaskRevisionConflict | TaskInvalidTitle | TaskInvalidDetail | TaskEmptyEdit
  >
```

```ts type-equiv
/** Result returned by `move`. */
type MoveTaskResult =
  | TaskBoardSuccess<TaskCard>
  | TaskBoardRejected<TaskNotFound | TaskRevisionConflict | TaskInvalidStatus>
```

```ts type-equiv
/** Idempotent deletion acknowledgement. */
interface DeleteTaskValue {
  /** Stable postcondition shared by the first deletion and every retry. */
  readonly absent: true
}
```

```ts type-equiv
/** Result returned by `remove`. */
type DeleteTaskResult =
  | TaskBoardSuccess<DeleteTaskValue>
  | TaskBoardRejected<TaskRevisionConflict>
```

## Compare-and-set

Every card carries a positive `revision` that each durable mutation increments, and every mutation echoes the revision its caller observed. Revisions start at 1 because zero would be indistinguishable from an absent field in a compare-and-set check.

`delete` is the deliberate exception: an absent card is **successful** regardless of the supplied revision, because the caller's intent is "this card is gone" and a retry after a delivered delete must not read as a failure. The verb is `delete` rather than `remove` because the browser's Remote namespace service owns a `remove()` of its own for unmounting a method, and a colliding wire name is refused at mount — which fails the whole api-remotes plugin, not just this namespace.

## The automatic transition

`agent/status` is the only signal meaning "this Session's work stopped moving", and an Agent's id **is** its Session id — that identity is the whole join, and it is why a board holding no Agent can follow every run.

On the `idle` edge, every `running` card of that Session moves to `review` and records `lastOutcome`. Three rules bound it:

- A card in any **other** column is left alone. A human who moved it during the run outranks this observation, and the untouched card keeps its revision as proof no write happened.
- A card linked to **no** Session is never touched, whichever Agent goes idle.
- The whole settle is **one** write-queue entry, not one per card. A run ending with three cards open is a single observation, so an unrelated mutation cannot land between the first card's move and the last's — an observer would otherwise see a board that was never true.

`lastOutcome` is `completed` because the Agent registry reports quiescence, not success.

## Ordering and durability

One `task_board` domain holds a single `cards` table keyed by card id. There is no global singleton: column order lives on each card's own `order`, so the board has no state a card does not carry and a lost global could not corrupt an ordering the rows already describe.

Inserting before a sibling takes the midpoint of the gap above it, so no other card is rewritten and untouched neighbours keep their revisions. When the integer gap between two neighbours is exhausted the card lands just below the anchor, which can put two cards of one column on the same number; board order then breaks that tie on card id, so two successive reads never reshuffle the pair.

Reads are synchronous from the domain's authoritative memory. Writes serialize on one chain so two concurrent moves cannot interleave into a duplicated `order`, and the chain follows each operation's *settled* result so a rejection cannot poison later writes.

## The Web surface

[`@deepseek-ai/dsh-client-ui-task-board`](../../packages/client/ui-task-board) renders the board as a full surface in the frame-wide `shell.overlay` layer, with its trigger in `sidebar.footer.action`. Taking the overlay layer rather than `conversation` is what keeps it additive: the conversation surface and every seat inside it stay mounted underneath, so closing the board returns to a Session that never went away and a card that opens a Session hands over to a live surface.

The browser half unwraps two envelopes. The generated Remote face's `ok: false` branch is a **carrier** failure; inside a carried value sits the board's own `{ ok, error }` branch, a **business** failure with a stable code. Only the second is reconciled against: `revision-conflict` replaces one card from the reply itself, `task-not-found` re-reads the board, and a carrier failure changes no card because a transport fault is not evidence anything moved.

Every committed mutation emits `taskBoard/changed`, which the Host forwards to open pages. That subscription is why an ending agent run appears on an open board with no polling.

## Boundaries and limitations

- A card cannot start its own work. The board links to existing Sessions and never creates one, so "assign this card and run it" is a composition another package owns.
- `lastOutcome` is always `completed`: `agent/status` reports quiescence, not success, so a failed or cancelled run is currently indistinguishable here.
- A card names at most one Session and the settle scans every card of that Session; neither is indexed, which would need a secondary index if one Session ever owned thousands of cards.
- `taskBoard/changed` is an in-process event, so a second Host process observes nothing until the storage layer's cross-process revision pattern lands. Two browsers on one Host converge normally.
- Each write touches one card. The automatic settle moves several inside one queue entry, so nothing interleaves, but a crash midway leaves the already-committed moves in place.
- The Host contract records no authenticated actor and therefore assumes a trusted caller boundary.
- The Web surface offers no keyboard move affordance and no card editor: a card is reordered with a pointer, and its title is fixed once created.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — this section is byte-identical in both language sides of the page. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

<a id="ctxtaskboard--taskboardservice"></a>

### `ctx.taskBoard` — `TaskBoardService`

Durable task board. Reads are synchronous from the domain's authoritative memory; writes serialize on one chain so two concurrent moves cannot interleave into a duplicated `order`.

```ts cordis-catalog
/**
 * The whole board, pre-sorted.
 * @returns every card in render order.
 */
@Remote('list') list(): Promise<TaskBoardSnapshot>

/**
 * The registered task kinds, for the client's type picker.
 * @returns every kind's displayable facts.
 */
@Remote('types') types(): Promise<TaskTypeSnapshot>

/**
 * Create one card at the end of its column.
 * @param request - title, optional detail, opening column, task kind, and session link.
 * @returns the committed card, or an explicit business failure.
 */
@Remote('create') create(request: CreateTaskRequest): Promise<CreateTaskResult>

/**
 * Change one card's title, detail, or session link.
 * @param request - target, observed revision, and the fields to change.
 * @returns the committed card, or an explicit business failure.
 */
@Remote('edit') edit(request: EditTaskRequest): Promise<EditTaskResult>

/**
 * Move one card to a column and position.
 * @param request - target, observed revision, destination column, and anchor.
 * @returns the committed card, or an explicit business failure.
 */
@Remote('move') move(request: MoveTaskRequest): Promise<MoveTaskResult>

/**
 * Run one card: create an agent for the card's task kind, link the card to
 * that session, move it to `running`, then deliver the kind's prompt. The
 * existing `agent/status` transition lands it in `review` when the run ends,
 * so a run is the whole "create → execute → settle" composition the board
 * used to defer.
 *
 * The card is committed BEFORE the first prompt so the agent's idle
 * announcement (which enqueues a settle behind this operation) always sees
 * the already-linked card rather than racing the write.
 * @param request - target and observed revision.
 * @returns the committed card, or an explicit business failure.
 */
@Remote('run') run(request: RunTaskRequest): Promise<RunTaskResult>

/**
 * Remove one card. The linked session is untouched — the board owns the
 * card, never the conversation.
 *
 * Absence is successful regardless of the supplied revision: the caller's
 * intent is "this card is gone", and a retry after a delivered delete must
 * not read as a failure.
 * @param request - target and observed revision.
 * @returns the stable absent postcondition, or a revision conflict.
 */
@Remote('delete') delete(request: DeleteTaskRequest): Promise<DeleteTaskResult>
```

Source: [`packages/board/task-board/src/index.ts:143`](../../packages/board/task-board/src/index.ts)

<a id="ctxtasktypes--tasktyperegistry"></a>

### `ctx.taskTypes` — `TaskTypeRegistry`

Named registry of task kinds. Duplicate ids throw at registration rather than silently shadowing: a board card names one exact kind, and a silent replacement would change what "run this card" means behind every window.

```ts cordis-catalog
/**
 * Register one task kind.
 * @param type - the kind; its id must not already be registered.
 * @throws if a kind with the same id is already registered.
 */
register(type: TaskType): void

/**
 * Look up one registered kind.
 * @param id - the kind id to resolve.
 * @returns the registered kind, or undefined when no plugin registered it.
 */
resolve(id: string): TaskType | undefined

/**
 * The displayable facts of every registered kind, for the client picker.
 * @returns every kind's id, label, and description.
 */
list(): readonly TaskTypeInfo[]
```

Source: [`packages/board/task-type/src/index.ts:64`](../../packages/board/task-type/src/index.ts)

<a id="taskboard-events"></a>

### `taskBoard/*` events

<a id="taskboardchanged--emit"></a>

#### `taskBoard/changed` — emit

One board mutation committed durably. Emitted after the write reaches the medium, so a listener that reads the board sees the same value the payload carries. Listener failures are contained and cannot veto the mutation that already committed.

This is the only thing that keeps an open board current: every mutation — a human's and the automatic one an ending agent run causes alike — emits it, so a browser never polls and never has to guess that a card moved beneath it.

```ts cordis-catalog
/**
 * One board mutation committed durably. Emitted after the write reaches
 * the medium, so a listener that reads the board sees the same value the
 * payload carries. Listener failures are contained and cannot veto the
 * mutation that already committed.
 *
 * This is the only thing that keeps an open board current: every mutation
 * — a human's and the automatic one an ending agent run causes alike —
 * emits it, so a browser never polls and never has to guess that a card
 * moved beneath it.
 * @param change - the post-mutation card, or the removed card's id.
 * @mode emit
 */
'taskBoard/changed'(change: TaskBoardChange): void
```

Source: [`packages/board/task-board/src/types.ts:284`](../../packages/board/task-board/src/types.ts)
<!-- END GENERATED cordis-surface -->
