// إنشاء مستخدم مباشرة (بدون إيميل تأكيد). يستخدم المفتاح السري من .env — يشتغل على جهازك فقط.
// الاستخدام: node --env-file=.env scripts/create-user.mjs <email> <password> "<الاسم>"
const [email, password, name = ''] = process.argv.slice(2)
if (!email || !password) { console.error('الاستخدام: node --env-file=.env scripts/create-user.mjs <email> <password> "<الاسم>"'); process.exit(1) }

const res = await fetch(`${process.env.SUPABASE_URL}/auth/v1/admin/users`, {
  method: 'POST',
  headers: { apikey: process.env.SUPABASE_SECRET_KEY, Authorization: `Bearer ${process.env.SUPABASE_SECRET_KEY}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { full_name: name } }),
})
const body = await res.json()
if (!res.ok) { console.error('فشل:', body.msg || body.message || JSON.stringify(body)); process.exit(1) }
console.log('تم إنشاء المستخدم:', body.email)
