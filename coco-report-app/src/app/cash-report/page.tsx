'use client'

import AppPage from '@/components/layout/AppPage'
import CashReportList from '@/components/cash-report/CashReportList'
import { canUseCashReports } from '@/lib/venue-access'

export default function CashReportListPage() {
  return (
    <AppPage
      allow={canUseCashReports}
      width="max-w-5xl"
      title="Cash Report"
      description="Opening cash carries over from the previous report for each venue."
    >
      {(user) => <CashReportList user={user} />}
    </AppPage>
  )
}
