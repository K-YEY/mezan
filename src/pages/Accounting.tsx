import type { ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { IconCalculator, IconNotebook, IconBook2, IconScale, IconListTree } from '@tabler/icons-react'
import { PageHeader } from '../components/ui'
import EntriesList from '../components/EntriesList'
import Ledger from './accounting/Ledger'
import TrialBalance from './accounting/TrialBalance'
import Accounts from './accounting/Accounts'

const TABS: [string, string, ReactNode][] = [
  ['entries', 'قيود اليومية', <IconNotebook size={15} />],
  ['ledger', 'دفتر الأستاذ', <IconBook2 size={15} />],
  ['trial', 'ميزان المراجعة', <IconScale size={15} />],
  ['accounts', 'دليل الحسابات', <IconListTree size={15} />],
]

export default function Accounting() {
  const [params, setParams] = useSearchParams()
  const t = params.get('t') ?? 'entries'
  return (
    <>
      <PageHeader icon={<IconCalculator size={16} />} title="المحاسبة" />
      <div className="flex shrink-0 overflow-x-auto overflow-y-hidden border-b border-line px-3 print:hidden">
        {TABS.map(([k, l, icon]) => (
          <button key={k} onClick={() => setParams(k === 'entries' ? {} : { t: k })}
            className={`-mb-px flex h-10 shrink-0 items-center gap-1.5 border-b-2 px-3 ${t === k ? 'border-neutral-900 font-medium' : 'border-transparent text-muted hover:text-neutral-800'}`}>{icon}{l}</button>
        ))}
      </div>
      {t === 'entries' && <EntriesList />}
      {t === 'ledger' && <Ledger />}
      {t === 'trial' && <TrialBalance />}
      {t === 'accounts' && <Accounts />}
    </>
  )
}
