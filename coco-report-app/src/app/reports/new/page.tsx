'use client'

import AppPage from '@/components/layout/AppPage'
import EODForm from '@/components/reports/EODForm'

export default function NewReportPage() {
  return (
    <AppPage
      width="max-w-4xl"
      title="New Daily Report"
      description="Create a new end-of-day report for your venue"
    >
      {(user) => <EODForm user={user} />}
    </AppPage>
  )
}
