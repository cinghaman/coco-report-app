'use client'

import { useEffect, useState } from 'react'
import { formatPln } from '@/lib/money'
import { supabase, type Venue } from '@/lib/supabase'

type Stats = { total: number; approved: number; gross: number; net: number }

const PAGE = 1000

async function loadStats(venueId: string, withTotals: boolean): Promise<Stats> {
  const count = (approvedOnly: boolean) => {
    const query = supabase
      .from('daily_reports')
      .select('id', { count: 'exact', head: true })
      .eq('venue_id', venueId)
    return approvedOnly ? query.eq('status', 'approved') : query
  }
  const [all, approved] = await Promise.all([count(false), count(true)])
  if (all.error || approved.error) throw all.error ?? approved.error

  let gross = 0
  let net = 0
  for (let from = 0; withTotals; from += PAGE) {
    const { data, error } = await supabase
      .from('daily_reports')
      .select('gross_revenue, net_revenue')
      .eq('venue_id', venueId)
      .eq('status', 'approved')
      .order('id')
      .range(from, from + PAGE - 1)
    if (error) throw error
    for (const row of data) {
      gross += Number(row.gross_revenue) || 0
      net += Number(row.net_revenue) || 0
    }
    if (data.length < PAGE) break
  }
  return { total: all.count ?? 0, approved: approved.count ?? 0, gross, net }
}

/** All-time figures per venue. `version` changes when a report is deleted. */
export default function VenueCards({
  venues,
  showTotals,
  version,
}: {
  venues: Venue[]
  showTotals: boolean
  version: number
}) {
  const [stats, setStats] = useState<Record<string, Stats> | 'failed' | null>(null)

  useEffect(() => {
    let active = true
    Promise.all(venues.map(async (v) => [v.id, await loadStats(v.id, showTotals)] as const))
      .then((rows) => active && setStats(Object.fromEntries(rows)))
      .catch(() => active && setStats('failed'))
    return () => {
      active = false
    }
  }, [venues, showTotals, version])

  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
      {venues.map((venue) => {
        const s = stats && stats !== 'failed' ? stats[venue.id] : null
        const text = (value: string) => (s ? value : stats === 'failed' ? 'Unavailable' : '…')
        return (
          <div
            key={venue.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-white p-5 shadow"
          >
            <div>
              <h2 className="text-lg font-medium text-gray-900">{venue.name}</h2>
              <p className="text-sm text-gray-500">
                {text(`${s?.total} reports · ${s?.approved} approved`)}
              </p>
            </div>
            {showTotals && (
              <dl className="tabular-nums sm:text-right">
                <dt className="sr-only">All-time gross revenue</dt>
                <dd className="text-xl font-bold text-emerald-700">
                  {text(`${formatPln(s?.gross ?? 0)} gross`)}
                </dd>
                <dt className="sr-only">All-time net revenue</dt>
                <dd className="font-medium text-gray-600">{text(`${formatPln(s?.net ?? 0)} net`)}</dd>
              </dl>
            )}
          </div>
        )
      })}
    </div>
  )
}
