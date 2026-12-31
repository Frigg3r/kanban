import { useEffect, useState, type FormEvent } from 'react'
import { Alert, Loader, Avatar, Button, Group, Modal, Stack, Textarea, TextInput, Tooltip } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { IconArrowLeft, IconBulb, IconMessageCircle, IconPlus, IconTrash } from '@tabler/icons-react'
import { reactions, type Idea, type Person } from './ideas'
import s from './IdeasPage.module.css'

import CreateTaskModal, { type TaskDraft } from '../../components/CreateTaskModal/CreateTaskModal'
import { Volunteers } from './IdeaLinks'
import Decision, { Status, type DecisionChange } from './Decision'

const endpoint = (import.meta.env.VITE_API_URL || 'http://localhost:8000') + '/ideas.php'

type Change = DecisionChange | { action: 'create' | 'edit' }
  | { action: 'vote'; kind: number; enabled: boolean }
  | { action: 'comment'; text: string }
  | { action: 'delete_comment'; comment_id?: string }

async function requestIdeas(options?: RequestInit): Promise<Idea[]> {
  const response = await fetch(endpoint, { cache: 'no-store', ...options })
  const data = await response.json()
  if (!response.ok || !Array.isArray(data)) throw new Error(data?.message || 'Ошибка API')
  return data
}

const tabs = ['Все идеи', 'Мои идеи', 'Архив']
const date = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

function Author({ person, time, edited }: { person: Person; time: number; edited?: number | null }) {
  return <Group gap={9} wrap="nowrap">
    <Avatar color="orange" size={34}>{person.fio.split(' ').slice(0, 2).map(n => n[0]).join('')}</Avatar>
    <div><strong>{person.fio}</strong><small>{date.format(time)}
      {edited && <span className={s.edited}>Изменено {date.format(edited)}</span>}
    </small></div>
  </Group>
}

function newIdea(author: Person) {
  return { id: crypto.randomUUID(), author, created: Date.now(), votes: reactions.map(() => []), comments: [] }
}

type Props = { user: Person & { role_id: number; local_session?: string }; onBack: () => void; initialIdea?: string; onTask: (id: number) => void }

export default function IdeasPage({ user, onBack, initialIdea, onTask }: Props) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [saving, setSaving] = useState(false)
  const [retry, setRetry] = useState(0)
  const me = { fio: user.fio, tab_num: Number(user.tab_num) }
  const [ideas, setIdeas] = useState<Idea[]>([])
  const [tab, setTab] = useState(0)
  const [selected, select] = useState(initialIdea ?? '')
  const [approving, setApproving] = useState(false)
  const manager = Number(user.role_id) === 2
  const [editing, edit] = useState(false)
  const [message, setMessage] = useState('')
  const active = ideas.find(i => i.id === selected)
  const own = (idea: Idea) => idea.author.tab_num === me.tab_num
  const filtered = ideas.filter(i => tab === 2 ? i.archived : !i.archived && (tab === 0 || own(i)))

  useEffect(() => {
    const controller = new AbortController()
    requestIdeas({ signal: controller.signal })
      .then(setIdeas)
      .catch(() => { if (!controller.signal.aborted) setError(true) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [retry])

  async function save(idea: Idea, change: Change) {
    if (saving) return false
    setSaving(true)
    try {
      const { id, title, description, archived } = idea
      const result = await requestIdeas({
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, title, description, archived, version: idea.version, session: user.local_session, ...change }),
      })
      setIdeas(result)
      return true
    } catch (err) {
      notifications.show({ color: 'red', message: err instanceof Error ? err.message : 'Ошибка сохранения' })
      return false
    } finally {
      setSaving(false)
    }
  }

  async function approve(draft: TaskDraft) {
    if (!active || active.task || !manager || saving) return
    if (await save(active, { action: 'approve', task: draft })) {
      setApproving(false)
      notifications.show({ color: 'teal', message: 'Идея одобрена. Задача добавлена в бэклог' })
    }
  }

  function close() {
    select('')
    setMessage('')
    edit(false)
  }

  async function submitIdea(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const title = String(data.get('title')).trim()
    const description = String(data.get('description')).trim()
    if (!title || !description) {
      notifications.show({ color: 'orange', message: 'Заполните название и описание' })
      return
    }
    const idea = active ?? newIdea(me)
    const edited = active && (title !== active.title || description !== active.description)
      ? Date.now() : active?.edited
    if (await save({ ...idea, edited, revision: false, reason: undefined, title, description }, { action: active ? 'edit' : 'create' })) {
      edit(false)
      if (!active) setTab(0)
    }
  }


  function actions(idea: Idea, details = false) {
    return <div className={s.actions}>
      {reactions.map(([emoji, label], index) => {
        const people = idea.votes[index]
        const pressed = people.some(p => p.tab_num === me.tab_num)
        return <Tooltip key={label} multiline maw={280} label={[label, ...people.map(p => p.fio)].join(' · ')}>
          <button type="button" aria-label={label} aria-pressed={pressed} disabled={saving || own(idea) || idea.archived}
            onClick={() => save(idea, { action: 'vote', kind: index, enabled: !pressed })}>
            {emoji} {people.length}
          </button>
        </Tooltip>
      })}
      {!details && <button aria-label="Обсуждение" onClick={() => select(idea.id)}>
        <IconMessageCircle size={18}/>{idea.comments.length}
      </button>}
    </div>
  }

  return <main className={s.page}>
    <div className={s.wrap}>
      <Group justify="space-between" mb={20}>
        <Button color="orange" variant="subtle" leftSection={<IconArrowLeft size={17}/>} onClick={onBack}>К доске</Button>
        <Group gap="xs">
          <span>{manager ? 'Руководитель' : 'Сотрудник'} · {me.fio}</span>
        </Group>
      </Group>
      <header>
        <Group gap="md">
          <div className={s.bulb}><IconBulb size={32}/></div>
          <h1>Банк идей</h1>
        </Group>
        <Button variant="gradient" gradient={{ from: '#B93809', to: '#D15305', deg: 135 }} radius="md" size="sm" h={44} disabled={loading || error} leftSection={<IconPlus size={18}/>} onClick={() => edit(true)}>Предложить идею</Button>
      </header>
      <div className={s.filters}>
        <nav>{tabs.map((name, i) => <button key={name} aria-pressed={i === tab} onClick={() => setTab(i)}>{name}</button>)}</nav>
      </div>
      <section className={s.grid}>
        {filtered.map(i => <article key={i.id}>
          <Status idea={i}/>
          <button className={s.title} onClick={() => select(i.id)}>{i.title}</button>
          <p>{i.description}</p>
          <button className={s.more} onClick={() => select(i.id)}>Подробнее →</button>
          <Author person={i.author} time={i.created} edited={i.edited}/>
          {actions(i)}
        </article>)}
      </section>
      {loading && <Loader color="orange" />}
      {error && <Alert color="red">Не удалось загрузить идеи. Проверьте PHP и таблицы из sql/ideas.sql.
        <Button color="orange" variant="subtle" onClick={() => { setError(false); setLoading(true); setRetry(retry + 1) }}>Повторить</Button>
      </Alert>}
      {!loading && !error && !filtered.length && <div className={s.empty}>
        {tab === 2 ? 'В архиве пока пусто' : 'Здесь пока нет идей'}
      </div>}
    </div>
    {active && approving && <CreateTaskModal opened source={active} loading={saving}
      onClose={() => setApproving(false)} onSubmit={approve}/>}
    <Modal opened={editing} onClose={() => edit(false)} centered radius="lg" size="lg" title={active ? 'Редактировать идею' : 'Предложить идею'}>
      {editing && <form onSubmit={submitIdea}>
        <Stack>
          <TextInput name="title" label="Название идеи" required maxLength={120} defaultValue={active?.title}/>
          <Textarea name="description" label="Описание" minRows={5} autosize required maxLength={4000} defaultValue={active?.description}/>
          <Group justify="end"><Button variant="default" onClick={() => edit(false)}>Отмена</Button><Button color="#B93809" loading={saving} type="submit">{active?.revision ? 'Отправить повторно' : active ? 'Сохранить' : 'Опубликовать'}</Button></Group>
        </Stack>
      </form>}
    </Modal>
    <Modal opened={!!active && !editing && !approving} onClose={close} centered size="lg" radius="lg">
      {active && <Stack className={s.detail}>
        <Status idea={active}/>
        <h2>{active.title}</h2>
        <Author person={active.author} time={active.created} edited={active.edited}/>
        <div className={s.body}>{active.description}</div>
        {actions(active, true)}
        <Volunteers names={active.votes[3].map(p => p.fio)}/>
        <Decision key={active.id} idea={active} manager={manager} own={own(active)} busy={saving}
          edit={() => edit(true)} approve={() => setApproving(true)} save={save}
          openTask={onTask}/>
        <div className={s.discussion}>Обсуждение <span>{active.comments.length}</span></div>
        {active.comments.map((c, index) => <div key={c.id ?? index}>
          <Group justify="space-between" align="flex-start">
            <Author person={c.author} time={c.created}/>
            {(manager || c.author.tab_num === me.tab_num) && (
              <Button size="xs" color="red" variant="light" radius="md"
                leftSection={<IconTrash size={14}/>} disabled={saving}
                onClick={async () => {
                  if (await save(active,
                    { action: 'delete_comment', comment_id: c.id })) {
                    notifications.show({ color: 'teal', message: 'Комментарий удалён' })
                  }
                }}>Удалить</Button>
            )}
          </Group>
          <div className={s.body}>{c.text}</div>
        </div>)}
        {!active.archived && <>
          <Textarea aria-label="Комментарий" placeholder="Добавить комментарий" maxLength={1500} value={message} onChange={e => setMessage(e.target.value)}/>
          <Button color="#B93809" ml="auto" disabled={saving || !message.trim()} onClick={async () => {
            if (await save(active, { action: 'comment', text: message.trim() })) setMessage('')
          }}>Отправить</Button>
        </>}
      </Stack>}
    </Modal>
  </main>
}
