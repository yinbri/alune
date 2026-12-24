// Screenshots the built window with sample messages. Usage: electron spike/shot.cjs
const { app, BrowserWindow, nativeTheme } = require('electron'), fs = require('fs'), path = require('path')
app.setPath('userData', path.resolve('spike/work/shot'))
setTimeout(() => { console.log('TIMEOUT'); app.exit(1) }, 50000)
app.on('window-all-closed', () => {}) // Batches close every window in between.
process.on('unhandledRejection', e => { console.log(e); app.exit(1) })
app.whenReady().then(async () => {
  const c = JSON.parse(fs.readFileSync('spike/work/cards.json'))
  const g = JSON.parse(fs.readFileSync('spike/work/game.json'))
  const d = JSON.parse(fs.readFileSync('spike/work/pages.json'))
  const { facts, pictures } = JSON.parse(fs.readFileSync('spike/work/facts.json'))
  const known = facts.map((f) => ({ kind: 'data', ...f }))
  const answers = {
    counters: `**Aurora** is a hard lane, but none of these are lopsided.\n<card title="Ahri's hardest lanes"><pick of={ahri_mid.hardest} as="foe"><row><stat label="Ahri wins" value={foe.winRate} /><stat label="Against her average" value={foe.versusAverage} /><stat label="Games" value={foe.games} /></row></pick></card>\nBuy <item name="Zhonya's Hourglass" /> into <champ name="Zed" />.\n<card title="By game length"><bars of={ahri_mid.lengths} value="winRate" /></card>`,
    whatif: `Each extra CS a minute is worth about 20 gold.\n<card title="What more farm pays"><slider name="cs" label="CS a minute" min="4" max="10" step="0.5" start="7" /><row><stat label="Gold by 20 min" value={round(cs * 20 * 20)} /><stat label="Typed by the AI" value="55%" /></row></card>\n<card title="Your last games"><line of={my_games.recent} value="csPerMinute" /></card>\n<tabs><tab title="Teammates"><table of={ahri_mid_with_jungle.teammates} columns="winRate,games" /></tab><tab title="Tiers"><bars of={mid_tiers.champions} value="pickRate" /></tab></tabs>`,
  }
  const models = ['6.3 Astra', '6.2 Astra', '6.2 Sol', '6.1 Terra', '6.1 Sol', '6 Astra', '6 Sol', '6 Luna', '5.6 Luna'].map((n) => ({ id: 'gpt-' + n.toLowerCase().replace(' ', '-'), name: 'GPT-' + n, efforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'].slice(0, n.includes('Luna') ? 5 : 6), fast: !n.includes('Luna') }))
  const opt = { type: 'options', title: 'Enemy jungler is dead, Baron in 1:40', options: [{ name: 'Set up Baron vision', when: 'Your side waves are pushed', upside: 'You control the area first', downside: 'You fight with 1,340 gold unspent' }, { name: 'Recall and spend', when: 'You are low or waves are even', upside: 'Stronger for the next fight', downside: 'Gives up the short numbers advantage' }] }
  const txt = 'Ahri is about even here. **Save Charm** for when Zed reappears.\n- Stand behind minions\n- Punish when his shadow is down. [Riot notes](https://www.leagueoflegends.com/)'
  const shots = { matchup: [c[0], txt], build: [c[1]], vsbuild: [c[2]], compare: [c[3], c[4]], tiers: [c[5], opt], game: [{ type: 'worth', time: g.time, champion: 'Ahri', worth: g.worth, itemGold: g.you.itemGold, unspent: g.unspent, rulesPatch: '26.24' }, { type: 'game', time: g.time, yours: g.yours, enemy: g.enemy }] }
  const icon = (n) => d.list.find((x) => x.name === n)
  const draft = { role: 'mid', you: icon('Ahri'), allies: [], enemies: ['Zed', 'Darius', 'Viego'].map(icon), opponent: 'Zed', guessed: true, cards: d.versus }
  fs.writeFileSync('spike/work/stub.cjs', `crypto.randomUUID=()=>window.__id='00000000-0000-4000-8000-000000000001';const w={windowTheme:async()=>false,pictures:async()=>(${JSON.stringify(pictures)}),counterPicks:async()=>${JSON.stringify(d.weak)},teammates:async()=>${JSON.stringify(d.mates)},linkAccount:async(id)=>{throw new Error('OP.GG has no '+id+' on NA. Check the spelling and region.')},unlinkAccount:async()=>{},refreshAccount:async()=>{},overlayAct:async()=>{},overlayAsk:async()=>{},overlayButtons:async()=>{},overlayOn:async()=>true,setOverlayOn:async()=>{},overlayState:async()=>({typing:location.search.includes('typing'),mini:location.search.includes('mini'),conversationId:'a',hotkeys:[['1','Worth'],['2','Buy'],['3','Fight'],['4','Plan'],['Space','Type'],['H','Hide']].map(([k,label])=>({keys:'Ctrl+Shift+'+k,label}))}),game:async()=>location.hash==='#overlay'||location.search.includes('game')?${JSON.stringify(g)}:null,champSelect:async()=>location.search.includes('draft')?${JSON.stringify(draft)}:null,rulesStatus:async()=>({rules:'26.24',outdated:false}),profile:async()=>location.search.includes('noclient')?null:{...${JSON.stringify(d.profile)},region:'NA',link:location.search.includes('auto')?null:{checkedAt:Date.now()-300000,checking:false}},gameDetail:async()=>(${JSON.stringify(d.detail)}),champions:async()=>(${JSON.stringify(d.list)}),championPage:async()=>(${JSON.stringify(d.page)}),versus:async()=>(${JSON.stringify(d.versus)}),tierList:async(r)=>(${JSON.stringify(d.tiers)}).find(t=>t.role===r),ask:async(...a)=>{window.__asked=a},onProfile:()=>()=>{},onGame:()=>()=>{},onChampSelect:()=>()=>{},onOverlay:()=>()=>{},conversations:async()=>[{id:'a',title:'How do I play Ahri into Zed?',updatedAt:1}],messages:async()=>window.__m,aiStatus:async()=>({state:location.search.includes('out')?'signed-out':'ready',picker:location.search.includes('out')?undefined:{models:${JSON.stringify(models)},choice:location.search.includes('ultra')?{model:'gpt-6.3-astra',effort:'ultra',fast:true}:{model:'gpt-6.2-sol',effort:'medium',fast:false},standard:{model:'gpt-6.2-sol',effort:'medium',fast:false}}}),onChat:f=>{(window.__chat??=[]).push(f);return()=>{}},onAiStatus:()=>()=>{}};window.companion=w`)
  const emit = (p) => `window.__chat.forEach(f=>f(${JSON.stringify(p)}))`
  const shot = async (n, { width = 1360, height = 860, hash, search, run, dark }) => {
    const w = new BrowserWindow({ width, height, show: false, webPreferences: { preload: path.resolve('spike/work/stub.cjs'), contextIsolation: false, sandbox: false, offscreen: true } })
    await w.loadFile(path.resolve('out/renderer/index.html'), { hash, search })
    w.webContents.on('console-message', (e) => { if (e.level === 'error') console.log(n, e.message) })
    await w.webContents.executeJavaScript(`localStorage.setItem('tiers','table');document.documentElement.dataset.theme='${dark ? 'dark' : 'light'}';0`)
    await new Promise(r => setTimeout(r, 500))
    if (run) await w.webContents.executeJavaScript(run + ';0')
    await new Promise(r => setTimeout(r, 1800))
    fs.writeFileSync(`spike/work/${n}.png`, (await w.webContents.capturePage()).toPNG())
    w.destroy()
  }
  const history = (parts) => { const m = [{ role: 'user', parts: [{ kind: 'text', text: 'Sample question' }] }, { role: 'assistant', parts: parts.map(p => p.kind === 'data' ? p : typeof p === 'string' ? { kind: 'text', text: p } : { kind: 'card', card: p }) }]; return `window.__m=${JSON.stringify(m)};document.querySelector('.chats li button')?.click()` }
  const tab = (n, then = '') => `document.querySelectorAll('.tab')[${n}].click();setTimeout(()=>{${then}},350)`
  const account = "document.querySelector('.account').click()"
  const click = (text) => `[...document.querySelectorAll('main button')].find(b=>b.textContent.includes(${JSON.stringify(text)})).click()`
  const live = [{ type: 'start', question: 'How do I play Ahri into Zed?' }, { type: 'card', card: c[0] }, { type: 'text', itemId: 'a', delta: txt }].map(e => emit({ conversationId: 'x', ...e })).join(';').replaceAll('"conversationId":"x"', '"conversationId":window.__id')
  const jobs = [
    ['home', {}], ['home-dark', { dark: true, search: 'game' }], ['home-empty', { search: 'noclient' }], ['live', { search: 'game', dark: true, height: 1200 }], ['draft', { search: 'draft', height: 1300 }], ['live-empty', { run: tab(1) }],
    ['champions', { run: tab(2) }], ['champion-2', { run: tab(2, click('Ahri') + ";setTimeout(()=>document.querySelector('.split .stack').scrollIntoView(),500)") }], ['champion-3', { dark: true, run: tab(2, click('Ahri') + ";setTimeout(()=>document.querySelector('.lengths').scrollIntoView(),500)") }], ['champion-4', { run: tab(2, click('Ahri') + ";setTimeout(()=>document.querySelector('.trends').scrollIntoView(),500)") }], ['champion-wide', { width: 1900, height: 1000, run: tab(2, click('Ahri') + ";setTimeout(()=>document.querySelector('.split').scrollIntoView(),500)") }], ['tier-wide', { width: 1900, run: tab(3) }], ['champion-dark', { dark: true, height: 2300, run: tab(2, click('Ahri')) }], ['champion', { height: 2300, run: tab(2, click('Ahri')) }],
    ['champion-asked', { dark: true, run: tab(2, click('Ahri') + ';' + live) }],
    ['versus', { height: 3400, run: tab(2, click('Ahri') + ";setTimeout(()=>[...document.querySelectorAll('.split .stack button')][0].click(),300)") }],
    ['tier-list', { run: tab(3) }], ['tier-all', { dark: true, run: tab(3, "document.querySelector('main .segments input').click()") }], ['tier-groups', { height: 1100, run: tab(3, "[...document.querySelectorAll('.tools .segments input')][1].click()") }], ['tier-list-dark', { dark: true, run: tab(3) }], ['matches', { height: 1250, run: tab(4, "document.querySelector('.game-row').click()") }],
    ['model', { run: "document.querySelector('.model-button').click()" }], ['model-ultra', { dark: true, search: 'ultra', run: tab(2, "document.querySelector('.model-button').click()") }], ['model-list', { dark: true, run: "document.querySelector('.model-button').click();setTimeout(()=>document.querySelector('.model-now button').click(),200)" }],
    ['chat', { run: history(shots.matchup) }], ['home-out', { search: 'out' }],
    ['account', { run: account }], ['account-dark', { dark: true, run: account }], ['account-auto', { dark: true, search: 'auto', run: account }], ['account-new', { search: 'noclient', width: 440, run: account + ";setTimeout(()=>{const i=document.querySelector('.link-form input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,'Nobody#NA1');i.dispatchEvent(new Event('input',{bubbles:true}));setTimeout(()=>document.querySelector('.link-form .primary').click(),100)},200)" }],
    ['small', { width: 900, run: tab(4) }], ['phone', { width: 440, run: tab(3) }], ['phone-champion', { width: 440, height: 1400, run: tab(2, click('Ahri')) }], ['nodock', { width: 960, run: tab(2, click('Ahri')) }],
    ['answer', { height: 1150, run: history([...known, answers.counters]) }], ['answer-whatif', { dark: true, height: 1300, run: history([...known, answers.whatif]) }],
    ['overlay-idle', { width: 360, height: 420, hash: 'overlay', dark: true }], ['overlay-mini', { width: 360, height: 80, hash: 'overlay', search: 'mini', dark: true }], ['overlay-typing', { width: 360, height: 660, hash: 'overlay', search: 'typing', dark: true, run: [{ type: 'start', question: 'Who counters Ahri?' }, { type: 'text', itemId: 'z', delta: 'Aurora is her **hardest** lane.' }, { type: 'done' }].map(e => emit({ conversationId: 'a', ...e })).join(';') }],
    ['answer-overlay', { width: 360, height: 660, hash: 'overlay', dark: true, run: [{ type: 'start', question: 'Who counters Ahri?' }, ...facts.map((f) => ({ type: 'data', ...f })), { type: 'text', itemId: 'z', delta: answers.counters }].map(e => emit({ conversationId: 'a', ...e })).join(';') }],
    ...Object.entries(shots).map(([n, parts], i) => [n, { run: history(parts), dark: i % 2 === 1 }]),
    ['overlay', { width: 360, height: 660, hash: 'overlay', dark: true, run: [{ type: 'start', question: 'What am I worth?' }, { type: 'card', card: shots.game[0] }, { type: 'status', text: 'Weighing options' }].map(e => emit({ conversationId: 'a', ...e })).join(';') }],
  ].filter(([n]) => !process.env.ONLY || process.env.ONLY.split(',').includes(n))
  while (jobs.length) await Promise.all(jobs.splice(0, 6).map(([n, o]) => shot(n, o)))
  app.quit()
})
