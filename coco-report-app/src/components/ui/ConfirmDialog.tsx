'use client'

import { useEffect, useRef } from 'react'

export default function ConfirmDialog({
  title,
  children,
  confirmLabel = 'Delete',
  busyLabel = 'Deleting…',
  busy,
  error,
  onConfirm,
  onCancel,
}: {
  title: string
  children: React.ReactNode
  confirmLabel?: string
  busyLabel?: string
  busy: boolean
  error?: string | null
  onConfirm: () => void
  onCancel: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)

  // A native modal dialog keeps focus inside and closes on Escape
  useEffect(() => {
    ref.current?.showModal()
  }, [])

  return (
    <dialog
      ref={ref}
      aria-labelledby="confirm-title"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) onCancel()
      }}
      onClick={(e) => {
        if (e.target === ref.current && !busy) onCancel()
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg bg-white shadow-xl backdrop:bg-gray-900/50"
    >
      <div className="p-6">
        <h3 id="confirm-title" className="text-lg font-medium text-gray-900">
          {title}
        </h3>
        <div className="mt-2 text-sm text-gray-600">{children}</div>
        {error && (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
          >
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  )
}
