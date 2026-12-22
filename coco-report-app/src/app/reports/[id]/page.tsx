'use client'

import { use } from 'react'
import AppPage from '@/components/layout/AppPage'
import ReportDetail from '@/components/reports/ReportDetail'

export default function ReportDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  return (
    <AppPage width="max-w-4xl">{(user) => <ReportDetail reportId={id} user={user} />}</AppPage>
  )
}
