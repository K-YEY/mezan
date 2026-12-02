// يبني الموقع ويرفع محتوى dist على فرع deploy في GitHub (Hostinger بيسحب منه).
// الاستخدام: npm run deploy
import { execSync } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'

const run = (cmd, cwd = '.') => execSync(cmd, { cwd, stdio: 'inherit' })
const out = (cmd) => execSync(cmd, { encoding: 'utf8' }).trim()

const remote = out('git remote get-url origin')
const rev = out('git rev-parse --short HEAD')

run('npm run build')
if (!existsSync('dist/index.html')) throw new Error('البناء فشل: dist/index.html مش موجود')

// فرع deploy فيه ملفات البناء بس، وبيتكتب من جديد كل مرة
rmSync('dist/.git', { recursive: true, force: true })
run('git init -q -b deploy', 'dist')
run('git add -A', 'dist')
run(`git -c user.name="${out('git config user.name')}" -c user.email="${out('git config user.email')}" commit -q -m "build from ${rev}"`, 'dist')
run(`git push -f "${remote}" deploy`, 'dist')
rmSync('dist/.git', { recursive: true, force: true })
console.log(`\nتم: فرع deploy اتحدث من ${rev}`)
