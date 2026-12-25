// Draws every component in the built app on one page each for blocks and cards. Build and run "npm run shots" first. Usage: npm run gallery
const { app, BrowserWindow } = require('electron'), fs = require('fs'), path = require('path')
app.setPath('userData', path.resolve('spike/work/gallery'))
setTimeout(() => { console.log('TIMEOUT'); app.exit(1) }, 60000)
app.on('window-all-closed', () => {})
process.on('unhandledRejection', (e) => { console.log(e); app.exit(1) })
const read = (f) => JSON.parse(fs.readFileSync(`spike/work/${f}.json`)), sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const ZOOM = 1.5
const BLOCKS = [
  ['Card', 'A titled box around anything else', '<Card title="Before the fight"><Note>Group first, then start it.</Note></Card>'],
  ['Row', 'Puts things side by side', '<Card><Row><Stat label="Ahri wins" value={ahri_mid.winRate} /><Stat label="Games" value={ahri_mid.games} /></Row></Card>'],
  ['Stat', 'One big number', '<Card><Stat label="Ahri with Lee Sin" value={ahri_mid_with_jungle.teammates[0].winRate} note="502 games" /></Card>'],
  ['Note', 'Small print', '<Note>Emerald and above, this patch.</Note>'],
  ['Title, Text, Caption', 'Three sizes of words, by weight more than size', '<Card><Title size="xl">Ahri into Zed</Title><Text>Play for level 6, then roam.</Text><Text size="sm" tone="muted">He wins short trades before then.</Text><Caption>Emerald and above</Caption></Card>'],
  ['Col, Row, Divider', 'Rows with a label on the left and a value on the right', '<Card title="Ahri by game length"><Col><Row justify="between"><Text>Under 25 minutes</Text><Text weight="medium">{ahri_mid.lengths[0].winRate}</Text></Row><Divider /><Row justify="between"><Text>25 to 30 minutes</Text><Text weight="medium">{ahri_mid.lengths[1].winRate}</Text></Row><Divider /><Row justify="between"><Text>Over 30 minutes</Text><Text weight="medium">{ahri_mid.lengths[2].winRate}</Text></Row></Col></Card>'],
  ['Grid', 'Even columns that fold up when there is no room', '<Card><Grid columns={3}><Col><Caption>Win rate</Caption><Title>{ahri_mid.winRate}</Title></Col><Col><Caption>Games</Caption><Title>{ahri_mid.games}</Title></Col><Col><Caption>Hardest lane</Caption><Title>{ahri_mid.hardest[0].name}</Title></Col></Grid></Card>'],
  ['ChampionPicker', 'Click a champion and the answer changes', '<script>const [foe, setFoe] = useState(ahri_mid.hardest[0])</script><Card title="Ahri\'s hardest lanes"><ChampionPicker of={ahri_mid.hardest} value={foe} onChange={setFoe} /><Stat label={`Ahri wins into ${foe.name}`} value={foe.winRate} /></Card>'],
  ['Choice', 'Tabs for picking a plan or a step', '<script>const [x, setX] = useState("Safe")</script><Card><Choice label="Plan" options={["Safe","Aggressive"]} value={x} onChange={setX} /><Note>{x === "Safe" ? "Farm under your turret." : "Push and roam."}</Note></Card>'],
  ['Slider', 'Drag to try a number', '<script>const [cs, setCs] = useState(7)</script><Card title="What more farm pays"><Slider label="CS a minute" min={4} max={10} step={0.5} value={cs} onChange={setCs} /><Stat label="Farm gold by 20 min" value={cs * 20 * 20} /></Card>'],
  ['Button', 'Runs something in the answer', '<script>const [n, setN] = useState(0)</script><Row><Button onClick={() => setN(n + 1)}>Next step</Button></Row>'],
  ['Bars', 'Compares a few things', '<Card title="By game length"><Bars of={ahri_mid.lengths} value="winRate" /></Card>'],
  ['Line', 'Change over time', '<Card title="Ahri by patch"><Line of={ahri_mid.patches} value="winRate" /></Card>'],
  ['Table', 'Rows of facts', '<Table of={ahri_mid_with_jungle.teammates.slice(0, 4)} columns="winRate,games" />'],
  ['Champ', 'A champion inside a sentence', 'Save Charm for <Champ name="Zed" /> after he dashes.'],
  ['Item', 'An item inside a sentence', 'Buy <Item name="Zhonya\'s Hourglass" /> second.'],
  ['MiniMap', 'The whole map, a lane, or a close-up', '<MiniMap area="their raptors" zoom="close" />'],
  ['Pin', 'A champion, minions, ward or monster you can drag', '<MiniMap area="dragon"><Pin of="Jinx" at="bot river" label="You" /><Pin of="infernal dragon" at="dragon" /><Pin of="ward" at="bot scuttle" /><Pin of="Zed" at="their wolves" side="their" /></MiniMap>'],
  ['Path', 'A walking route around walls and turrets', '<MiniMap area="top" ranges="their"><Pin of="Volibear" at="their top gap" label="You" /><Path via="top lane > their top gap" label="1" /></MiniMap>'],
  ['Columns', 'Upright bars with a scale', '<Card title="Ahri by game length"><Columns of={ahri_mid.lengths} value="winRate" /></Card>'],
  ['Area', 'A trend with the space under it shaded', '<Card title="Ahri by patch"><Area of={ahri_mid.patches} value="winRate" /></Card>'],
  ['Tile', 'A card led by a picture', '<Row><Tile of="Ahri"><Text size="sm" tone="muted">Roams after level 6.</Text><Row><Badge tone="good">Easy to learn</Badge><Badge>Burst</Badge></Row></Tile><Tile of="Aurora"><Text size="sm" tone="muted">Outranges most mages.</Text><Row><Badge tone="danger">Hard lane</Badge><Badge>Poke</Badge></Row></Tile></Row>'],
  ['Badge', 'A small pill for a trait', '<Row><Badge tone="good">Strong early</Badge><Badge tone="danger">Weak to stuns</Badge><Badge>Scales with items</Badge></Row>'],
  ['Callout', 'One warning or key point set apart', '<Callout tone="danger" title="Before level 6">Zed wins every short trade. Give up minions rather than health.</Callout>'],
  ['Checklist', 'Steps to tick off', '<Card title="First five minutes"><Checklist items={["Ward the river at 2:45", "Push the third wave", "Recall on the cannon wave"]} /></Card>'],
  ['Ability, Rune, Spell', 'Game pictures inside a sentence', '<Card>Open with <Ability of="Ahri" slot="E" />, then <Ability of="Ahri" slot="Q" />. Take <Rune name="Electrocute" /> and keep <Spell name="Flash" /> for <Ability of="Ahri" slot="R" />. Build ability power and magic penetration.</Card>'],
  ['Kit', 'All five abilities with their keys', '<Card title="Ahri"><Kit of="Ahri" /></Card>'],
  ['Splash', 'Splash art as a banner', '<Splash of="Ahri" label="Ahri mid: roam after level 6" />'],
  ['Zone', 'A good or dangerous area', '<MiniMap area="top"><Zone at="their top gap" label="Safe gap" /><Zone at="their raptors" tone="danger" label="Jungler?" /></MiniMap>'],
]
app.whenReady().then(async () => {
  const cards = read('cards'), g = read('game'), { facts } = read('facts')
  const known = facts.map((f) => ({ kind: 'data', ...f }))
  const CARDS = [
    ['Matchup', 'How a lane goes, and what to build', cards[0]], ['Build', 'Runes, items and skill order', cards[1]], ['Compare champions', 'A few champions in one role', cards[3]], ['Items', 'What items cost and do', cards[4]], ['Tier list', 'The best in a role right now', cards[5]],
    ['Options', 'Choices with their tradeoffs', { type: 'options', title: 'Enemy jungler is dead, Baron in 1:40', options: [{ name: 'Set up Baron vision', when: 'Your side waves are pushed', upside: 'You control the area first', downside: 'You fight with 1,340 gold unspent' }, { name: 'Recall and spend', when: 'You are low or waves are even', upside: 'Stronger for the next fight', downside: 'Gives up the numbers advantage' }] }],
    ['Your worth', 'Gold for killing you, live', { type: 'worth', time: g.time, champion: 'Ahri', worth: g.worth, itemGold: g.you.itemGold, unspent: g.unspent, rulesPatch: '26.24' }], ['Live game', 'Both teams side by side', { type: 'game', time: g.time, yours: g.yours, enemy: g.enemy }],
  ]
  const art = fs.existsSync('spike/work/rift.webp') ? `data:image/webp;base64,${fs.readFileSync('spike/work/rift.webp', 'base64')}` : null
  let missing = 0
  const open = async (width, height, file, preload) => { const w = new BrowserWindow({ width, height, show: false, webPreferences: { ...(preload && { preload: path.resolve('spike/work/stub.cjs') }), contextIsolation: false, sandbox: false, offscreen: true, backgroundThrottling: false } }); await w.loadFile(path.resolve(file)); return w }
  const draw = async ([name, about, what]) => {
    const w = await open(960, 2600, 'out/renderer/index.html', true), js = (c) => w.webContents.executeJavaScript(c)
    w.setContentSize(960, 2600) // Taller than the screen is only allowed after opening.
    w.webContents.setZoomFactor(ZOOM)
    await w.webContents.insertCSS('.dock { display: none !important; }')
    await sleep(500)
    const parts = typeof what === 'string' ? [...known, { kind: 'text', text: what }] : [{ kind: 'card', card: what }]
    await js(`document.documentElement.dataset.theme='light';window.companion.riftMap=async()=>${JSON.stringify(art)};window.__m=${JSON.stringify([{ role: 'user', parts: [{ kind: 'text', text: name }] }, { role: 'assistant', parts }])};document.querySelector('.chats li button').click()`)
    await sleep(2500)
    const r = await js(`(()=>{const m=document.querySelector('.msg.assistant');if(!m||!m.innerText.trim()&&!m.querySelector('img'))return null;const r=m.getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()`)
    if (!r) { missing++; console.log('FAIL', name, 'drew nothing'); w.destroy(); return '' }
    const [x, y, width, height] = r.map((n) => Math.round(n * ZOOM))
    const shot = (await w.webContents.capturePage({ x: Math.max(0, x - 6), y: Math.max(0, y - 6), width: width + 12, height: Math.min(2590 - y, height + 12) })).toDataURL()
    w.destroy()
    return `<figure><figcaption><b>${name}</b><span>${about}</span></figcaption><img src="${shot}"></figure>`
  }
  const sheet = async (file, title, list) => {
    const done = []
    for (const jobs = [...list]; jobs.length;) done.push(...await Promise.all(jobs.splice(0, 9).map(draw)))
    fs.writeFileSync(`spike/work/${file}.html`, `<meta charset="utf-8"><style>body{margin:0;padding:40px;background:#e9ecee;font:16px "Segoe UI",sans-serif;color:#1a1d1f;width:1520px;box-sizing:content-box}::-webkit-scrollbar{display:none}h1{margin:0 0 24px;font-size:32px}main{columns:3;column-gap:20px}figure{break-inside:avoid;margin:0 0 20px;padding:16px;border-radius:14px;background:#fff}figcaption{display:grid;gap:2px;margin-bottom:12px}b{font-size:19px}span{color:#5a6469}img{display:block;width:100%}</style><h1>${title}</h1><main>${done.join('')}</main>`)
    const w = await open(1600, 900, `spike/work/${file}.html`)
    const tall = await w.webContents.executeJavaScript('document.documentElement.scrollHeight')
    w.setContentSize(1600, tall)
    await sleep(700)
    fs.writeFileSync(`spike/work/${file}.png`, (await w.webContents.capturePage()).toPNG())
    console.log(file, done.filter(Boolean).length, 'of', list.length, `1600x${tall}`)
  }
  await sheet('blocks', 'Building blocks: Codex mixes these into its own answers', BLOCKS)
  await sheet('ready-cards', 'Ready-made cards: the app fills these in', CARDS)
  app.exit(missing ? 1 : 0)
})
