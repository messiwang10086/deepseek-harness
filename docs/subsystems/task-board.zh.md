# 任务看板

[English](task-board.md) | 中文

[`@deepseek-ai/dsh-task-board`](../../packages/board/task-board)拥有一块持久化的工作卡片看板：每张卡片是什么、它位于哪一列、它的工作活在哪个已存在的 Session、以及一次 agent 运行结束时看板自己完成的那一次移列。看板是 storage-domain 的拥有者，不是 Session 日志内容，也不是投影。

它关联**已经存在**的 Session，并且从不创建 Session。正因如此它才能是一个被动的观察者：它不持有 Agent，所以卡片无法自己开始工作，而它所做的每一次自动流转都是对别人驱动的那次运行的反应。

来源：[`packages/board/task-board/src/types.ts`](../../packages/board/task-board/src/types.ts)

## 公开类型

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

## 失败词汇表

每一个业务拒绝都以值的形式**返回**，绝不抛出。抛出的错误到达线缆时会变成网关通用的 `internal` 码、自身的错误码被抹掉，这会让客户端无法区分"输掉的 revision 竞争"和"主机不可达"—— 而这恰是看板的对账所依赖的唯一区别。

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

## 比较并设置

每张卡片带一个正数 `revision`，每次持久化变更都会递增它，而每次变更都回带其调用方观察到的那个 revision。revision 从 1 开始，因为在比较并设置的检查中，0 与"字段缺失"无法区分。

`delete` 是刻意的例外：无论传入什么 revision，卡片不存在都是**成功**，因为调用方的意图是"这张卡片没了"，而一次已送达的删除之后的重试不应读作失败。这个动词叫 `delete` 而不是 `remove`，因为浏览器的 Remote 命名空间服务自己拥有一个用于卸载方法的 `remove()`，冲突的线缆名会在挂载时被拒绝 —— 而那会让整个 api-remotes 插件失败，不只是这个命名空间。

## 自动流转

`agent/status` 是唯一表示"这个 Session 的工作不再推进"的信号，而一个 Agent 的 id **就是**它的 Session id —— 这个同一性就是全部的关联依据，也正是一个不持有 Agent 的看板能跟随每次运行的原因。

在 `idle` 这条边上，该 Session 所有处于 `running` 的卡片移动到 `review` 并记录 `lastOutcome`。三条规则约束它：

- 处于**其他**任何列的卡片不被触碰。在运行期间移动过它的人类优先于这次观察，未被触碰的卡片保留其 revision，作为"没有发生写入"的证据。
- 未关联**任何** Session 的卡片永不被触碰，无论哪个 Agent 进入空闲。
- 整次结算是**一个**写队列条目，而不是每张卡片一个。一次运行结束时有三张卡片未完，这是单一的一次观察，因此无关的变更无法落在第一张卡片的移动与最后一张之间 —— 否则观察者会看到一块从未真实存在过的看板。

`lastOutcome` 取 `completed`，因为 Agent 注册表报告的是静默，不是成功。

## 次序与持久化

一个 `task_board` 域持有单张以卡片 id 为键的 `cards` 表。没有全局单例：列内次序活在每张卡片自己的 `order` 上，因此看板没有任何不由卡片承载的状态，丢失的全局值也无法破坏行本身已经描述了的次序。

插入到某个兄弟之前时取其上方间隙的中点，因此不重写任何其他卡片，未被触碰的邻居保留其 revision。当两个邻居之间的整数间隙耗尽时，卡片落到锚点正下方，这可能让同一列的两张卡片取到相同的数值；此时看板次序按卡片 id 打破这个平局，因此连续两次读取绝不会让这一对重新洗牌。

读取是从域的权威内存同步完成的。写入在单一链上串行，因此两次并发移动不会交错成重复的 `order`；而且该链跟随每次操作的*已结算*结果，因此一次拒绝无法污染其后的写入。

## Web 界面

[`@deepseek-ai/dsh-client-ui-task-board`](../../packages/client/ui-task-board)把看板渲染为整框 `shell.overlay` 层中的一整幅界面，其触发器位于 `sidebar.footer.action`。占用浮层层而非 `conversation`，正是它保持增量的原因：会话界面及其中的每个座位都仍挂载在下方，因此关闭看板会回到一个从未离开过的 Session，而一张打开 Session 的卡片交接给的是一个活着的界面。

浏览器半侧拆开两层信封。生成的 Remote 界面的 `ok: false` 分支是**载体**失败；被载送的值内部还有看板自己的 `{ ok, error }` 分支，那是带稳定错误码的**业务**失败。只有后者被用于对账：`revision-conflict` 直接用回复替换那一张卡片，`task-not-found` 重取看板，而载体失败不改动任何卡片，因为传输故障不是任何东西移动过的证据。

每次提交的变更都发出 `taskBoard/changed`，由 Host 转发给打开着的页面。这条订阅正是一次结束的 agent 运行能无需轮询地出现在打开着的看板上的原因。

## 边界与限制

- 卡片无法开始自己的工作。看板关联已存在的 Session 且从不创建 Session，因此"指派这张卡片并运行它"是另一个包拥有的组合。
- `lastOutcome` 恒为 `completed`：`agent/status` 报告的是静默而非成功，因此失败或被取消的运行目前在这里无法区分。
- 一张卡片最多指名一个 Session，结算会扫描该 Session 的所有卡片；两者都没有索引，若某个 Session 真的拥有数千张卡片，就需要二级索引。
- `taskBoard/changed` 是进程内事件，因此在存储层的跨进程 revision 方案落地之前，第二个 Host 进程观察不到任何变化。同一 Host 上的两个浏览器正常收敛。
- 每次写入只触碰一张卡片。自动结算在一个队列条目内移动若干卡片，因此没有交错，但中途崩溃会让已经提交的那些移动留在原处。
- Host 契约不记录经过认证的行为者，因此假定调用方边界是可信的。
- Web 界面不提供键盘移动手段，也不提供卡片编辑器：卡片用指针重排，其标题一旦创建就固定。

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
