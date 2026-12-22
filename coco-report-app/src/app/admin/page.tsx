'use client'

import AppPage from '@/components/layout/AppPage'
import UserManagement from '@/components/admin/UserManagement'
import { canManageUsers } from '@/lib/venue-access'

export default function AdminPage() {
  return (
    <AppPage
      allow={canManageUsers}
      title="Users"
      description="Add people, choose their venues and approve new sign-ups."
    >
      {(user) => <UserManagement user={user} />}
    </AppPage>
  )
}
