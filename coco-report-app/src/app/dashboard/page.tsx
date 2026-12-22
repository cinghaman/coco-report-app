'use client'

import AppPage from '@/components/layout/AppPage'
import DashboardContent from '@/components/dashboard/DashboardContent'

export default function DashboardPage() {
  return <AppPage>{(user) => <DashboardContent user={user} />}</AppPage>
}
