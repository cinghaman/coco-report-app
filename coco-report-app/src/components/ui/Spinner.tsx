export default function Spinner({ fullPage = false }: { fullPage?: boolean }) {
  return (
    <div
      role="status"
      className={`flex items-center justify-center ${fullPage ? 'min-h-screen' : 'h-64'}`}
    >
      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-600" />
      <span className="sr-only">Loading…</span>
    </div>
  )
}
