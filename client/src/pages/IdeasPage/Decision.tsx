import { useState } from 'react'
import { Alert, Badge, Button, Group, Paper, Stack, Text, Textarea } from '@mantine/core'
import { IconCheck, IconPencil, IconX } from '@tabler/icons-react'
import { TaskLink } from './IdeaLinks'
import s from './IdeasPage.module.css'
import type { Idea } from './ideas'
import type { TaskDraft } from '../../components/CreateTaskModal/CreateTaskModal'

export type DecisionChange =
  | { action: 'withdraw' | 'restore' }
  | { action: 'archive' | 'revise'; reason: string }
  | { action: 'approve'; task: TaskDraft }

export function Status({ idea }: { idea: Idea }) {
  const [color, label] = idea.archived ? ['gray', 'В архиве']
    : idea.task ? ['teal', 'Одобрена · ' + idea.task.stage]
    : idea.revision ? ['yellow', 'На доработке'] : ['orange', 'На рассмотрении']
  return <Badge color={color} variant="light" tt="none" size="md" style={{ whiteSpace: 'normal', height: 'auto', paddingBlock: 4 }}>{label}</Badge>
}

type Props = {
  idea: Idea
  manager: boolean
  own: boolean
  busy: boolean
  edit: () => void
  approve: () => void
  openTask: (id: number) => void
  save: (idea: Idea, change: DecisionChange) => Promise<boolean>
}

export default function Decision({ idea, manager, own, busy, edit, approve, openTask, save }: Props) {
  const [action, choose] = useState<'archive' | 'revise' | 'withdraw'>()
  const [reason, setReason] = useState('')
  const task = idea.task
  if (task) return <TaskLink task={task} onOpen={openTask}/>

  async function confirm() {
    if (!action) return
    const withdraw = action === 'withdraw'
    if (await save({ ...idea, archived: action !== 'revise', revision: action === 'revise',
      reason: withdraw ? 'Отозвана автором' : reason.trim() },
      withdraw ? { action: 'withdraw' } : { action, reason: reason.trim() })) {
      choose(undefined)
      setReason('')
    }
  }

  return <>
    {idea.reason && <Alert color={idea.archived ? 'gray' : 'orange'}>{idea.reason}</Alert>}
    {idea.archived ? manager && <Button color="orange" disabled={busy} variant="light" onClick={() =>
      save({ ...idea, archived: false, reason: undefined }, { action: 'restore' })}>Восстановить на рассмотрение</Button>
      : action ? <Stack className={s.decision} gap="sm">
        {action === 'withdraw' ? <strong>Отозвать идею? Восстановить её сможет руководитель.</strong>
          : <Textarea label={action === 'archive' ? 'Причина отклонения (необязательно)' : 'Что нужно доработать?'} required={action === 'revise'} maxLength={1500}
              value={reason} onChange={e => setReason(e.target.value)} />}
        <Group>
          <Button color="#B93809" loading={busy} disabled={action === 'revise' && !reason.trim()} onClick={confirm}>
            {action === 'revise' ? 'Вернуть автору' : action === 'archive' ? 'Отклонить и отправить в архив' : 'Отозвать идею'}
          </Button>
          <Button variant="default" disabled={busy} onClick={() => { choose(undefined); setReason('') }}>Отмена</Button>
        </Group>
      </Stack> : <>
        {manager && <Paper className={s.decision}>
          <Text size="sm" fw={700} mb="sm">{idea.revision ? 'Ожидаем правки автора' : 'Решение руководителя'}</Text>
          <div className={s.options}>
            {!idea.revision && <>
              <Button disabled={busy} radius="md" color="teal.8" leftSection={<IconCheck size={17}/>} onClick={approve}>Одобрить</Button>
              <Button disabled={busy} radius="md" color="#a83c0b" variant="light" leftSection={<IconPencil size={16}/>} onClick={() => choose('revise')}>На доработку</Button>
            </>}
            <Button disabled={busy} radius="md" color="red.8" variant="light" leftSection={<IconX size={17}/>} onClick={() => choose('archive')}>Отклонить</Button>
          </div>
        </Paper>}
        {own && <Group>
          <Button color="orange" disabled={busy} variant="light" onClick={edit}>{idea.revision ? 'Доработать' : 'Изменить'}</Button>
          <Button disabled={busy} variant="subtle" color="gray" onClick={() => choose('withdraw')}>Отозвать</Button>
        </Group>}
      </>}
  </>
}
