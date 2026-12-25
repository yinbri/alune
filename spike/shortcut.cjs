// Puts a Alune shortcut on the desktop. Usage: npm run shortcut
const { app, shell } = require('electron'), crypto = require('node:crypto'), fs = require('node:fs'), os = require('node:os'), path = require('node:path')
app.whenReady().then(() => {
  const root = path.resolve(__dirname, '..'), link = path.join(app.getPath('desktop'), 'Alune.lnk')
  // Windows remembers an icon by its file path, so each version of the icon gets a name of its own.
  const picture = fs.readFileSync(path.join(root, 'src/renderer/public/icon.ico')), home = path.join(os.homedir(), '.league-companion')
  const icon = path.join(home, `icon-${crypto.createHash('sha1').update(picture).digest('hex').slice(0, 8)}.ico`)
  fs.mkdirSync(home, { recursive: true })
  for (const old of fs.readdirSync(home)) if (/^icon-[0-9a-f]{8}\.ico$/.test(old)) fs.rmSync(path.join(home, old))
  fs.writeFileSync(icon, picture)
  const ok = shell.writeShortcutLink(link, { target: process.execPath, args: `"${root}"`, cwd: root, icon, iconIndex: 0, appUserModelId: 'alune', description: 'League of Legends companion' })
  console.log(ok ? `Created ${link}` : 'Could not create the shortcut'); app.exit(ok ? 0 : 1)
})
