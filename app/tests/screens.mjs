import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const b = await chromium.launchPersistentContext('', {
  viewport: { width: 320, height: 568 },
  args: ['--single-process', '--no-zygote'],
  executablePath: process.env.CHROMIUM,
})
const scale = +(process.argv[2] || 1),
  width = +(process.argv[3] || 320),
  height = width === 320 ? 568 : 812
let root = 'shots' + scale + '-' + width
fs.mkdirSync(root, { recursive: true })
async function run(lang) {
  const errors = []
  const p = await b.newPage()
  await p.setViewportSize({ width, height })
  const ur = lang === 'ur'
  p.setDefaultTimeout(4000)
  p.on('pageerror', (err) => errors.push(err.message))
  p.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 200))
  })
  await p.route('**/*', (r) => {
    const u = new URL(r.request().url()),
      path = 'out' + decodeURI(u.pathname)
    if (u.hostname !== 'demo.test') return r.abort()
    if (u.pathname.startsWith('/api/'))
      return r.fulfill({
        json:
          u.pathname === '/api/device'
            ? { token: 'test' }
            : u.pathname === '/api/state'
              ? { now: new Date(), networkOn: true, emergencies: [] }
              : {},
      })
    return r.fulfill({ path: fs.existsSync(path) && fs.statSync(path).isFile() ? path : 'out/index.html' })
  })
  await p.addInitScript(
    ({ lang, scale }) => {
      window.scale = scale
      window.fix = { lat: 31.55, lng: 74.34, locationAt: new Date().toISOString() }
      const profile = {
        name: scale > 1.5 ? 'Ayesha'.repeat(16) : 'Ayesha Khan',
        phone: '',
        blood: 'AB+',
        contacts: [],
        allergies: [],
        medicines: [],
        conditions: [],
        notes: '',
        share: true,
        checkedAt: new Date().toISOString(),
      }
      window.seed = {
        deviceId: 'x',
        lang,
        base: location.origin,
        profile: {
          ...profile,
          family: [
            { ...profile, name: 'Ali', relation: scale > 1.5 ? 'Brother'.repeat(12) : 'Brother', allergies: ['Dust'] },
          ],
        },
        welcomed: true,
      }
    },
    { lang, scale },
  )
  const go = async (path = '') => {
    await p.goto('https://demo.test/' + path)
    await p.waitForFunction(() => window.s && !s.loading && document.body.innerText.length > 1)
    await p.evaluate(() => {
      s.stop()
      return document.fonts.ready
    })
  }
  const click = (en, other) =>
    p
      .getByText(ur ? other : en, { exact: true })
      .last()
      .click()
  const shot = async (name, n = 130) => {
    await p.waitForTimeout(n)
    await p.screenshot({ path: root + '/' + lang + name + '.png' })
    let overflow = await p.evaluate(() =>
      Array.from(document.querySelectorAll('div'))
        .filter((x) => x.offsetWidth && x.scrollWidth > x.clientWidth + 2 && x.children.length === 0)
        .map((x) => x.innerText.slice(0, 40)),
    )
    assert.deepEqual(errors, [], lang + ' ' + name)
    assert.deepEqual(overflow, [], lang + ' ' + name)
    const box = (en, u) =>
      p
        .getByText(ur ? u : en, { exact: true })
        .last()
        .boundingBox()
    const inView = (rect) => rect && rect.y >= 0 && rect.y + rect.height <= height + 1
    if (name === 'home' && scale === 1) {
      const hint = await box('Hold for 1 second', 'ایک سیکنڈ دبائیں')
      const help = await p.getByRole('button', { name: /Help\. Hold|مدد۔/ }).boundingBox()
      assert.ok(hint.y + hint.height < help.y + help.height - 32, 'hold text clipped')
    }
    if (name === 'confirm') {
      const stay = await box('Stay silent', 'خاموش رہیں'),
        on = await box('Turn sound on', 'آواز کھولیں')
      assert.ok(
        stay.y + stay.height <= on.y || stay.x + stay.width <= on.x || on.x + on.width <= stay.x,
        'sound choices overlap',
      )
    }
    if (name === 'other') {
      const coordinates = p.getByText(/31\.55000, 74\.34000/).last()
      assert.notEqual(await coordinates.evaluate(el => getComputedStyle(el).userSelect), 'none')
    }
    if (name === 'ring') assert.ok(inView(await box('Stay silent', 'خاموش رہیں')), 'silent control below screen')
    if (name === 'check') assert.ok(inView(await box('Send help now', 'ابھی مدد بھیجیں')), 'send below screen')
    if (name === 'live')
      assert.ok((await box('Mall Road, near G.O.R.', 'مال روڈ، جی او آر کے پاس')).y > 90, 'place covering pins')
    if (name === 'plant') {
      const drawing = await p.locator('svg[viewBox="0 0 80 100"]').first().boundingBox()
      const label = await box('You are close. Look around.', 'آپ قریب ہیں۔ آس پاس دیکھیں۔')
      assert.ok(drawing && drawing.y + drawing.height < label.y, 'figure overlaps directions')
    }
    if (name === 'helper')
      await p
        .getByText(ur ? 'نہیں لکھا گیا' : 'NOT FILLED', { exact: true })
        .last()
        .waitFor()
  }
  await go()
  await shot('home')
  await p.getByRole('switch').first().click()
  await p.waitForFunction(() => s.data.protect)
  await shot('armed')
  await p.getByRole('switch').first().click()
  await p.waitForFunction(() => !s.data.protect)
  for (let screen of process.argv[4] ? [] : ['settings', 'sensors', 'history', 'other', 'medical']) {
    await go(screen)
    await shot(screen)
  }
  for (let [key, en, u] of process.argv[4]
    ? []
    : [
        ['health', 'Health', 'صحت'],
        ['photo', 'Fill from a report', 'رپورٹ سے بھریں'],
        ['me', 'About me', 'میرے بارے میں'],
        ['family', 'Family contacts', 'گھر والوں کے نمبر'],
        ['hospital', 'My hospital', 'میرا ہسپتال'],
      ]) {
    await p
      .getByText(ur ? u : en, { exact: true })
      .last()
      .click()
    await shot(key)
    await go('medical')
  }
  await go()
  const change = (mode) =>
    p.evaluate((mode) => {
      const at = new Date().toISOString(),
        start = Date.now()
      const body = {
        clientId: 'demo',
        kind: mode === 'check' ? 'fall' : mode === 'find' ? 'other_person' : 'hurt',
        ...fix,
      }
      const e = {
        ...body,
        id: 'e',
        at,
        code: 'Z-111',
        status: 'assigned',
        media: [],
        log: [],
        unit: { id: 'a', label: 'Ambulance 04', service: 'Demo service', km: 1.7, etaMin: 6, lat: 31.57, lng: 74.36 },
        times: { seen: at, accepted: at },
        seen: { controlAt: at },
        place: { en: 'Mall Road, near G.O.R.', ur: 'مال روڈ، جی او آر کے پاس' },
      }
      const pending = { body, created: start - 12000, id: 'e', offered: true, skipped: mode !== 'question' }
      if (mode === 'check') {
        e.status = 'checking'
        pending.deadline = start + 10000
        pending.body.demo = true
      }
      if (mode === 'closed') {
        e.status = 'closed'
        delete e.unit
      }
      if (mode === 'riding' || mode === 'handed') {
        e.status = mode === 'riding' ? 'to_hospital' : 'closed'
        e.hospital = { id: 'h', name: 'Lahore General Hospital (demo)', confirmedBy: 'Demo desk' }
        e.times = { ...e.times, arrived: at, hospitalYes: at, ...(mode === 'handed' ? { handedOver: at } : {}) }
      }
      if (mode === 'cancelled' || mode === 'missed') {
        e.status = 'false_alarm'
        e.times = mode === 'missed' ? { seen: at, accepted: at, arrived: at } : {}
      }
      if (mode === 'quiet') pending.silent = true
      if (mode === 'ring') e.ring = { until: new Date(start + 50000).toISOString() }
      if (mode === 'card') e.prompts = [{ id: 'p', card: 'safe_to_talk', at }]
      if (mode === 'find') pending.going = true
      s.save({
        pending: mode === 'welcome' ? undefined : pending,
        last: ['offline', 'welcome'].includes(mode) ? undefined : e,
        welcomed: mode !== 'welcome',
      })
    }, mode)
  for (let mode of process.argv[4]?.split(',') ?? [
    'check',
    'offline',
    'question',
    'card',
    'live',
    'ring',
    'quiet',
    'riding',
    'handed',
    'closed',
    'missed',
    'cancelled',
    'welcome',
    'find',
  ]) {
    if (['find', 'riding', 'handed', 'closed', 'missed', 'cancelled'].includes(mode)) await go()
    await change(mode)
    if (mode === 'quiet')
      await p
        .getByText(ur ? 'آواز دوبارہ کھولیں' : 'Turn sound back on', { exact: true })
        .last()
        .scrollIntoViewIfNeeded()
    await shot(mode)
    if (mode === 'offline') {
      await click('More', 'مزید')
      await click('Show this to a helper', 'مدد کرنے والے کو دکھائیں')
      await shot('helper')
      await p
        .getByRole('button', { name: ur ? 'بند کریں' : 'Close', exact: true })
        .last()
        .click()
    }
    if (mode === 'quiet') {
      await click('Turn sound back on', 'آواز دوبارہ کھولیں')
      await shot('confirm')
      await click('More', 'مزید')
      await p
        .getByText(ur ? 'مزید' : 'More', { exact: true })
        .last()
        .scrollIntoViewIfNeeded()
      await shot('more')
      await click('Show this to a helper', 'مدد کرنے والے کو دکھائیں')
      await shot('helper')
      await p
        .getByRole('button', { name: ur ? 'بند کریں' : 'Close', exact: true })
        .last()
        .click()

      await p
        .getByText(ur ? 'English' : 'اردو', { exact: true })
        .last()
        .click()
      await p
        .getByText(ur ? 'More' : 'مزید', { exact: true })
        .last()
        .waitFor()
      assert.ok(await p.evaluate(() => s.data.pending.silent))
    }
    if (mode === 'handed') {
      await click('What happened when', 'کب کیا ہوا')
      await shot('times')
      await click('Help is still needed', 'ابھی بھی مدد چاہیے')
      await shot('again')
      await p.locator('#popup button').last().click()
      await p.waitForFunction(() => s.data.pending && !s.data.last && s.data.pending.body.kind === 'hurt')
    }
    if (mode === 'find') {
      await click('Find them', 'انہیں ڈھونڈیں')
      await shot('plant', 1040)
      await shot('flag', 1240)
    }
    if (mode === 'welcome') {
      await click('English', 'اردو')
      for (let i = 0; i < 3; i++) {
        await shot('allow' + i)
        await click('Skip', 'چھوڑ دیں')
      }
      await shot('sethealth')
      // Skipping health says what it costs, and "Fill it in" stays on the page.
      await click('Skip', 'چھوڑ دیں')
      await shot('skiphealth')
      await p.locator('#popup button').first().click()
      await click('Save and share', 'محفوظ کریں اور بھیجنے دیں')
      await p.waitForFunction(() => s.data.profile.share)
      await shot('sethospital')
      await p.locator('input:visible').last().fill('Lahore General')
      await click('Next', 'آگے')
      await p.waitForFunction(() => s.data.profile.myHospital?.name === 'Lahore General')
      await shot('setfamily')
      await click('Skip', 'چھوڑ دیں')
      await shot('watch')
      await click('Turn protection on', 'حفاظت آن کریں')
      await p.waitForFunction(() => s.data.welcomed && s.data.protect)
      await shot('ready')
    }
  }
}
try {
  await Promise.all(['en', 'ur'].map(run))
} finally {
  await b.close()
}
