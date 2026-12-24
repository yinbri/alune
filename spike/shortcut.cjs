// Puts a Alune shortcut on the desktop. Usage: npm run shortcut
const { app, shell } = require('electron'), path = require('node:path')
app.whenReady().then(() => {
  const root = path.resolve(__dirname, '..'), link = path.join(app.getPath('desktop'), 'Alune.lnk')
  const ok = shell.writeShortcutLink(link, { target: process.execPath, args: `"${root}"`, cwd: root, icon: path.join(root, 'src/renderer/public/icon.ico'), iconIndex: 0, appUserModelId: 'alune', description: 'League of Legends companion' })
  console.log(ok ? `Created ${link}` : 'Could not create the shortcut'); app.exit(ok ? 0 : 1)
})
