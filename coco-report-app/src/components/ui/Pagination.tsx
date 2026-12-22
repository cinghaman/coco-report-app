export default function Pagination({
  page,
  pageSize,
  total,
  onChange,
}: {
  page: number
  pageSize: number
  total: number
  onChange: (page: number) => void
}) {
  const pages = Math.ceil(total / pageSize)
  if (pages <= 1) return null

  const first = Math.max(1, Math.min(page - 2, pages - 4))
  const numbers = Array.from({ length: Math.min(5, pages) }, (_, i) => first + i)
  const button =
    'rounded-md border px-3 py-2 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed'
  const idle = 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'

  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 bg-white px-4 py-3 sm:px-6"
    >
      <p className="text-sm text-gray-700">
        {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
      </p>
      <div className="flex gap-1">
        <button type="button" onClick={() => onChange(page - 1)} disabled={page <= 1} className={`${button} ${idle}`}>
          Previous
        </button>
        {numbers.map((n) => (
          <button
            type="button"
            key={n}
            onClick={() => onChange(n)}
            aria-current={n === page ? 'page' : undefined}
            className={`hidden sm:block ${button} ${
              n === page ? 'border-emerald-500 bg-emerald-50 text-emerald-700' : idle
            }`}
          >
            {n}
          </button>
        ))}
        <button type="button" onClick={() => onChange(page + 1)} disabled={page >= pages} className={`${button} ${idle}`}>
          Next
        </button>
      </div>
    </nav>
  )
}
