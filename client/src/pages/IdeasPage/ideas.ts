export type Person = { tab_num: number; fio: string }
export const reactions = [
  ['👍', 'Поддерживаю'], ['🔥', 'Круто'], ['💡', 'Оригинально'], ['🤝', 'Готов помочь'],
]
export type Idea = {
  id: string
  title: string
  description: string
  author: Person
  created: number
  edited?: number | null
  version?: number
  reason?: string
  revision?: boolean
  task?: {
    id: number; name: string; description: string; manager: string; approved: number
    score: number; quota: number; max_teams: number; deadline: string; initiator_tab_num?: number | null
    teams: number; participants: number; stage: string
  }
  archived?: boolean
  votes: Person[][]
  comments: { id?: string; author: Person; text: string; created: number }[]
}
