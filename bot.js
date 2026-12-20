const mineflayer = require('mineflayer')

// Настройки берутся из переменных окружения (токен не лежит в коде)
const E = process.env
const CFG = {
  host: E.MC_HOST || 'IP_СЕРВЕРА',
  port: +(E.MC_PORT || 25565),
  version: '1.21.11',
  username: E.MC_USER || 'ПОЧТА_ИЛИ_НИК',
  auth: E.MC_AUTH || 'microsoft',               // 'offline' для пиратского сервера
  tgToken: E.TG_TOKEN || 'ТОКЕН_БОТА',
  tgChat: E.TG_CHAT || 'ТВОЙ_CHAT_ID',
  base: { x: +(E.BASE_X || 0), z: +(E.BASE_Z || 0) },
  radius: +(E.RADIUS || 50),
  friends: (E.FRIENDS || '').split(',').map(s => s.trim()).filter(Boolean),
  pass: E.MC_PASS || '',                        // пароль для /login и /register на пиратском сервере
  area: (E.AREA || '').split(',').map(Number),  // прямоугольник: x1,z1,x2,z2 (если задан, радиус не нужен)
  everyMin: +(E.CHECK_MIN || 30),              // как часто заходить
  stayMs: +(E.STAY_SEC || 25) * 1000            // сколько ждать после входа, пока прогрузится мир
}

// Мини-сайт, чтобы хостинг и пингер держали программу живой
require('http').createServer((q, r) => r.end('ok')).listen(E.PORT || 3000)

async function tg(text) {
  try {
    await fetch(`https://api.telegram.org/bot${CFG.tgToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: CFG.tgChat, text })
    })
  } catch (e) { console.log('tg error', e.message) }
}

let lastErr = 0
let first = true
let warnedFar = false

function check() {
  let finished = false
  const bot = mineflayer.createBot({
    host: CFG.host, port: CFG.port, version: CFG.version,
    username: CFG.username, auth: CFG.auth
  })

  const done = (why) => {
    if (finished) return
    finished = true
    console.log(new Date().toISOString(), 'done:', why || 'ok')
    clearTimeout(joinTimer)
    try { bot.quit() } catch (e) {}
    if (why && Date.now() - lastErr > 3600000) {
      lastErr = Date.now()
      tg(`❌ Проверка не удалась: ${why}. Попробую снова через ${CFG.everyMin} мин.`)
    }
    setTimeout(check, CFG.everyMin * 60000)
  }

  const joinTimer = setTimeout(() => done('не удалось зайти за 90 сек'), 90000)

  // вход на пиратском сервере (AuthMe и подобные)
  let sentAuth = 0
  bot.on('login', () => console.log('login ok (на сервере)'))
  bot.on('spawn', () => console.log('spawn'))
  bot.on('messagestr', (m) => {
    console.log('chat:', m.slice(0, 120))
    if (!CFG.pass || Date.now() - sentAuth < 3000) return
    const s = m.toLowerCase()
    if (s.includes('/register') || s.includes('зарегистр')) {
      sentAuth = Date.now(); bot.chat(`/register ${CFG.pass} ${CFG.pass}`)
    } else if (s.includes('/login') || s.includes('авториз') || s.includes('войдите')) {
      sentAuth = Date.now(); bot.chat(`/login ${CFG.pass}`)
    }
  })

  bot.once('spawn', () => {
    clearTimeout(joinTimer)
    // ждём, пока прогрузятся чанки и игроки вокруг
    setTimeout(() => {
      if (finished) return
      const me = bot.entity.position
      const dBot = Math.hypot(me.x - CFG.base.x, me.z - CFG.base.z)
      if (first) {
        first = false
        tg(`✅ Охранник работает. Проверка каждые ${CFG.everyMin} мин.\nСейчас бот на ${Math.round(me.x)} ${Math.round(me.y)} ${Math.round(me.z)} (${Math.round(dBot)} бл. от центра базы).`)
      }
      if (dBot > CFG.radius && !warnedFar) {
        warnedFar = true
        tg(`⚠️ Бот стоит далеко от базы (${Math.round(dBot)} бл.). Отведи его к базе, иначе проверка не работает.`)
      }
      const found = []
      for (const p of Object.values(bot.players)) {
        const e = p.entity
        if (!e || p.username === bot.username) continue
        if (CFG.friends.includes(p.username)) continue
        const d = Math.hypot(e.position.x - CFG.base.x, e.position.z - CFG.base.z)
        const A = CFG.area
        const inside = A.length === 4 && A.every(Number.isFinite)
          ? e.position.x >= Math.min(A[0], A[2]) && e.position.x <= Math.max(A[0], A[2]) &&
            e.position.z >= Math.min(A[1], A[3]) && e.position.z <= Math.max(A[1], A[3])
          : d <= CFG.radius
        if (inside) {
          found.push(`${p.username}: ${Math.round(e.position.x)} ${Math.round(e.position.y)} ${Math.round(e.position.z)} (${Math.round(d)} бл.)`)
        }
      }
      if (found.length) tg(`⚠️ На твоей территории:\n${found.join('\n')}`)
      console.log(new Date().toISOString(), 'check done, found:', found.length)
      done()
    }, CFG.stayMs)
  })

  bot.on('kicked', r => done('кик/бан: ' + JSON.stringify(r).slice(0, 300)))
  bot.on('error', e => { console.log(e.message); done(e.message.slice(0, 150)) })
  bot.on('end', () => done('соединение закрыто'))
}

check()
