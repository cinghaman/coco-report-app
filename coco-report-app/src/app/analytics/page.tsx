'use client'

import AppPage from '@/components/layout/AppPage'
import AnalyticsContent from '@/components/analytics/AnalyticsContent'
import { canSeeFinancialTotals } from '@/lib/venue-access'

export default function AnalyticsPage() {
  return (
    <AppPage
      allow={canSeeFinancialTotals}
      title="Financial Report"
      description="Revenue, payment channels, operating costs and cash position."
    >
      {(user) => <AnalyticsContent user={user} />}
    </AppPage>
  )
}
