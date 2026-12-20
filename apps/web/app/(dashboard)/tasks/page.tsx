import type { Metadata } from 'next'
import { getLocale } from 'next-intl/server'
import { TasksClient } from './tasks-client'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale()
  const isEn = locale === 'en'
  return {
    title: isEn ? 'Tasks' : 'Việc cần làm',
    description: isEn
      ? 'Studio operations task center and staff follow-ups.'
      : 'Trung tâm tác vụ vận hành và xử lý khách hàng.',
  }
}

export default function TasksPage() {
  return <TasksClient />
}
