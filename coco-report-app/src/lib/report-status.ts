const COLORS: Record<string, string> = {
  draft: 'bg-yellow-100 text-yellow-800',
  submitted: 'bg-blue-100 text-blue-800',
  approved: 'bg-green-100 text-green-800',
}

export const statusColor = (status: string) => COLORS[status] ?? 'bg-gray-100 text-gray-800'
