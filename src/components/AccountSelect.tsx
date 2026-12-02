import { TYPES, type Account } from '../lib/accounting'

export default function AccountSelect({ accounts, value, onChange, placeholder = 'اختر الحساب', className = 'input', required }: {
  accounts: Account[]; value: string; onChange: (id: string) => void; placeholder?: string; className?: string; required?: boolean
}) {
  return (
    <select className={className} value={value} onChange={e => onChange(e.target.value)} required={required} aria-label="الحساب">
      <option value="">{placeholder}</option>
      {TYPES.map(([t, label]) => {
        const list = accounts.filter(a => a.type === t)
        return list.length > 0 && (
          <optgroup key={t} label={label}>
            {list.map(a => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
          </optgroup>
        )
      })}
    </select>
  )
}
