'use client'

import AppPage from '@/components/layout/AppPage'
import CashReportForm from '@/components/cash-report/CashReportForm'
import { canUseCashReports } from '@/lib/venue-access'

export default function NewCashReportPage() {
  return (
    <AppPage
      allow={canUseCashReports}
      width="max-w-4xl"
      title="New cash report"
      description="Record cash income and expenses. Document numbers and descriptions are optional."
    >
      {(user) => <CashReportForm user={user} />}
    </AppPage>
  )
}
