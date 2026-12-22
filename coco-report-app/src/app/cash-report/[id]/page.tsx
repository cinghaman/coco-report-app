'use client'

import { use, useState } from 'react'
import { useRouter } from 'next/navigation'
import AppPage from '@/components/layout/AppPage'
import CashReportForm from '@/components/cash-report/CashReportForm'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { authFetch } from '@/lib/auth-fetch'
import { canDeleteCashReports, canUseCashReports } from '@/lib/venue-access'

export default function EditCashReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleDelete = async () => {
    setDeleting(true)
    setError(null)
    try {
      const res = await authFetch(`/api/cash-reports/${id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error((await res.json()).error)
      router.replace('/cash-report')
    } catch (e) {
      setError((e instanceof Error && e.message) || 'Delete failed')
      setDeleting(false)
    }
  }

  return (
    <AppPage
      allow={canUseCashReports}
      width="max-w-4xl"
      title="Edit cash report"
      description="Update line items and save."
    >
      {(user) => (
        <>
          {canDeleteCashReports(user) && (
            <div className="mb-4 flex justify-end">
              <button
                type="button"
                onClick={() => setConfirming(true)}
                className="rounded-md border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-700 shadow-sm hover:bg-red-50"
              >
                Delete report
              </button>
            </div>
          )}
          <CashReportForm user={user} reportId={id} />
          {confirming && (
            <ConfirmDialog
              title="Delete cash report"
              busy={deleting}
              error={error}
              onConfirm={handleDelete}
              onCancel={() => setConfirming(false)}
            >
              This removes this cash report and all its line items. This cannot be undone.
            </ConfirmDialog>
          )}
        </>
      )}
    </AppPage>
  )
}
