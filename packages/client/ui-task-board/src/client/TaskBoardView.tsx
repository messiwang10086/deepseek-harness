/**
 * The board surface: one column per {@link TaskStatus}, cards dragged between
 * them, and a card's linked session opened by clicking its footer.
 *
 * Dragging uses the platform's own drag-and-drop rather than a pointer-event
 * library, because the board needs exactly one gesture (move a card onto a
 * column, optionally above a sibling) and that is what HTML5 DnD already
 * models — including the keyboard-accessible fallback the column menu provides
 * beside it.
 */

import { useCallback, useMemo, useState, type DragEvent } from 'react'
import { useSyncExternalStore } from 'react'
import clsx from 'clsx'
import { Button, Input, StateDot, type StateDotState } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { TaskCard, TaskStatus } from '@deepseek-ai/dsh-api-remotes/client'
import { BOARD_COLUMNS, groupByColumn } from './controller.ts'
import type { TaskBoardActionResult, TaskBoardController } from './controller.ts'
import { NS } from './locales.ts'
import css from './TaskBoardView.module.css'

/** The drag payload's MIME type; a board card is only ever dropped on a column. */
const CARD_MIME = 'application/x-dsh-task-card'

/** Injected business face of the board overlay entry. */
export interface TaskBoardInjected {
  /** The board's object layer (state store + verbs). */
  board: TaskBoardController
  /** Whether the board surface is currently shown. */
  isOpen: () => boolean
  /** Open the session a card is linked to. */
  openSession: (sessionId: string) => void
  /** Close the board and return to the conversation. */
  close: () => void
  /** Subscribe to board visibility changes. */
  subscribeOpen: (listener: () => void) => () => void
}

/** Full props: the runtime share for a root-scope overlay entry plus the face. */
export type TaskBoardViewProps =
  PropsRuntime<'shell.overlay'> & TaskBoardInjected & PropsLocale<typeof NS>

/** Column status marker; `running` is the only live column. */
function dotState(status: TaskStatus): StateDotState | undefined {
  switch (status) {
    case 'running': return 'ongoing'
    case 'review': return 'warning'
    case 'done': return 'done'
    default: return undefined
  }
}

/**
 * Render the board.
 * @param props - injected face; `t` rides the standard locale seat.
 * @returns the board surface while open; null while closed.
 */
export function TaskBoardView({
  board, isOpen, subscribeOpen, openSession, close, t,
}: TaskBoardViewProps) {
  const open = useSyncExternalStore(subscribeOpen, isOpen)
  const view = useSyncExternalStore(board.subscribe, board.getSnapshot)
  const [draft, setDraft] = useState('')
  const [dragging, setDragging] = useState<string | null>(null)
  const [over, setOver] = useState<TaskStatus | null>(null)
  // A refused mutation has to say so: the board reconciles the card silently,
  // and without this line the user would see their drag snap back with no
  // reason given.
  const [refusal, setRefusal] = useState<string | null>(null)
  const run = useCallback((action: Promise<TaskBoardActionResult>) => {
    void action.then((result) => {
      setRefusal(result.ok ? null : result.error.message)
    })
  }, [])

  const columns = useMemo(() => groupByColumn(view.cards), [view.cards])

  const submit = useCallback(() => {
    const title = draft.trim()
    if (title.length === 0) return
    setDraft('')
    run(board.create({ title }))
  }, [board, draft, run])

  const onDrop = useCallback((status: TaskStatus, beforeId?: string) => {
    setOver(null)
    setDragging(null)
    const id = dragging
    if (id === null) return
    const card = view.cards.find(candidate => String(candidate.id) === id)
    if (card === undefined) return
    // A drop that changes nothing is not a mutation: re-sending it would burn a
    // revision and make every other window re-render for no reason.
    if (card.status === status && beforeId === undefined) {
      const column = columns.get(status) ?? []
      if (column[column.length - 1]?.id === card.id) return
    }
    if (beforeId === String(card.id)) return
    run(board.move({
      id: card.id,
      revision: card.revision,
      status,
      ...(beforeId === undefined ? {} : { beforeId: beforeId as TaskCard['id'] }),
    }))
  }, [board, columns, dragging, run, view.cards])

  if (!open) return null

  return (
    <div className={css.scrim} role="region" aria-label={t('title')}>
      <div className={css.header}>
        <h2 className={css.title}>{t('title')}</h2>
        <span className={css.count}>
          {t(view.cards.length === 1 ? 'count.one' : 'count.other', { count: view.cards.length })}
        </span>
        <span className={css.headerSpacer} />
        <Button size="sm" onClick={() => { void board.refresh() }}>{t('action.refresh')}</Button>
        <Button size="sm" variant="outline" onClick={close}>{t('action.close')}</Button>
      </div>

      <div className={css.compose}>
        <Input
          // clsx, not the bare class: under noUncheckedIndexedAccess a CSS
          // module member is `string | undefined`, and Input's className is not
          // optional.
          className={clsx(css.composeInput)}
          value={draft}
          placeholder={t('compose.placeholder')}
          aria-label={t('compose.placeholder')}
          onChange={(event) => { setDraft(event.target.value) }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return
            event.preventDefault()
            submit()
          }}
        />
        <Button size="sm" variant="primary" onClick={submit} disabled={draft.trim().length === 0}>
          {t('compose.add')}
        </Button>
      </div>

      {(view.error ?? refusal) !== null && (
        <div className={css.notice} role="status">{view.error ?? refusal}</div>
      )}

      <div className={css.columns}>
        {BOARD_COLUMNS.map((status) => {
          const cards = columns.get(status) ?? []
          const marker = dotState(status)
          return (
            <section
              key={status}
              className={clsx(css.column, over === status && css.columnOver)}
              onDragOver={(event: DragEvent) => {
                if (!event.dataTransfer.types.includes(CARD_MIME)) return
                // Preventing default is what marks this column a drop target;
                // without it the browser refuses the drop entirely.
                event.preventDefault()
                setOver(status)
              }}
              onDragLeave={() => { setOver(current => (current === status ? null : current)) }}
              onDrop={(event: DragEvent) => {
                event.preventDefault()
                onDrop(status)
              }}
            >
              <header className={css.columnHead}>
                {marker !== undefined && <StateDot state={marker} />}
                <span>{t(`column.${status}`)}</span>
                <span className={css.columnCount}>{cards.length}</span>
              </header>
              <div className={css.cards}>
                {cards.length === 0 && <p className={css.empty}>{t('column.empty')}</p>}
                {cards.map(card => (
                  <article
                    key={String(card.id)}
                    className={clsx(css.card, dragging === String(card.id) && css.cardDragging)}
                    draggable
                    onDragStart={(event: DragEvent) => {
                      event.dataTransfer.setData(CARD_MIME, String(card.id))
                      event.dataTransfer.effectAllowed = 'move'
                      setDragging(String(card.id))
                    }}
                    onDragEnd={() => { setDragging(null); setOver(null) }}
                    onDragOver={(event: DragEvent) => {
                      if (!event.dataTransfer.types.includes(CARD_MIME)) return
                      event.preventDefault()
                      setOver(status)
                    }}
                    onDrop={(event: DragEvent) => {
                      // Dropping ON a card means "insert above it"; the column's
                      // own handler would append instead, so this stops there.
                      event.preventDefault()
                      event.stopPropagation()
                      onDrop(status, String(card.id))
                    }}
                  >
                    <span className={css.cardTitle}>{card.title}</span>
                    {card.detail !== undefined && (
                      <span className={css.cardDetail}>{card.detail}</span>
                    )}
                    <div className={css.cardFoot}>
                      {card.sessionId === undefined
                        ? <span className={css.cardUnlinked}>{t('card.unlinked')}</span>
                        : (
                          <button
                            type="button"
                            className={css.cardSession}
                            title={t('card.open')}
                            onClick={() => { openSession(card.sessionId as string) }}
                          >
                            {t('card.session', { id: card.sessionId.slice(0, 8) })}
                          </button>
                        )}
                      <button
                        type="button"
                        className={css.cardRemove}
                        aria-label={t('card.remove')}
                        title={t('card.remove')}
                        onClick={() => {
                          run(board.remove({ id: card.id, revision: card.revision }))
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
