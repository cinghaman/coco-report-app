'use client'

import { use } from 'react'
import AppPage from '@/components/layout/AppPage'
import EODForm from '@/components/reports/EODForm'

export default function ReportEditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  return (
    <AppPage width="max-w-4xl" title="Edit Daily Report">
      {(user) => <EODForm user={user} reportId={id} />}
    </AppPage>
  )
}
