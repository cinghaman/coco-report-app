import type { NextRequest } from 'next/server'
import { deleteReport } from '@/lib/delete-report'

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return deleteReport(request, 'daily_reports', (await params).id)
}
