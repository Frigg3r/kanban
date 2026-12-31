import { IconArrowUpRight, IconBulb, IconClipboardCheck, IconUsers } from '@tabler/icons-react'
import type { KanbanTaskDetails } from '../../types/kanban'
import type { Idea } from './ideas'
import s from './IdeasPage.module.css'

export function Volunteers({ names }: { names: string[] }) {
  if (!names.length) return null
  return <div className={s.volunteers}>
    <strong><IconUsers size={16}/>Готовы помочь:</strong>
    {names.map((name, i) => <span key={i}>{name}</span>)}
  </div>
}

export function IdeaLink({ origin, onOpen }: {
  origin: NonNullable<KanbanTaskDetails['origin']>
  onOpen: (id: string) => void
}) {
  return <section className={s.linkPanel}>
    <div className={s.linkTop}>
      <span className={s.linkLabel}><IconBulb size={18}/>Исходная идея</span>
      <button type="button" className={s.linkButton} onClick={() => onOpen(origin.id)}>
        Открыть идею <IconArrowUpRight size={16}/>
      </button>
    </div>
    <h3>{origin.title}</h3>
    <div className={s.meta}><span>Автор: {origin.author}</span><span>Лимит команд: {origin.max_teams}</span></div>
    {origin.volunteers && <Volunteers names={origin.volunteers.split(', ')}/>}
  </section>
}

export function TaskLink({ task, onOpen }: {
  task: NonNullable<Idea['task']>
  onOpen: (id: number) => void
}) {
  return <section className={s.linkPanel}>
    <div className={s.linkTop}>
      <span className={s.linkLabel}><IconClipboardCheck size={18}/>Задача №{task.id}</span>
      <button type="button" className={s.linkButton} onClick={() => onOpen(task.id)}>
        Перейти к задаче <IconArrowUpRight size={16}/>
      </button>
    </div>
    <h3>{task.name}</h3>
    <div className={s.meta}>
      <span>Руководитель: {task.manager}</span>
      <span>Одобрено {new Date(task.approved).toLocaleDateString('ru-RU')}</span>
    </div>
    <dl className={s.metrics}>
      <div><dt>Баллы</dt><dd>{task.score}</dd></div>
      <div><dt>Срок</dt><dd>{task.deadline.split('-').reverse().join('.')}</dd></div>
      <div><dt>Команды</dt><dd>{task.teams} из {task.max_teams}</dd></div>
      <div><dt>Участники</dt><dd>{task.participants}</dd></div>
      <div><dt>В команде</dt><dd>до {task.quota}</dd></div>
    </dl>
  </section>
}
