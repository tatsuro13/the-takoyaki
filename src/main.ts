import { PickDrag, opposition } from './pick'
import { aimHeight, Drizzle } from './drizzle'
import './style.css'
import { KitchenView, type Frame, type Stage } from './scene'
import {
  Pan,
  showcase,
  names,
  ingredients,
  cookingTools,
  toppings,
  heatNames,
  wet,
  readiness,
  labels,
  report,
  clamp,
  smooth,
  depth,
  type Tool,
  canLift,
  type Topping,
} from './simulation'
import { halfDepth, holeX, holeZ } from './iron'
import { KitchenAudio } from './audio'
import { icon } from './icons'

const el = (id: string) => document.getElementById(id)!
const btn = (id: string) => el(id) as HTMLButtonElement
const modal = el('modal') as HTMLDialogElement
const canvas = el('scene') as HTMLCanvasElement
const view = new KitchenView(canvas)
const audio = new KitchenAudio()
const preference = matchMedia('(prefers-reduced-motion: reduce)')
const pointer = { x: 0, y: 0, down: false, show: false, dx: 0, dy: 0, liftTime: 0, dock: 0 }
const pickDrag = new PickDrag()
const frame: Frame = {
  picks: pickDrag,
  stage: 'title',
  tool: 'oil',
  pan: showcase(),
  pointer,
  slice: -1,
  reduce: preference.matches,
}
pickDrag.lookup = ({ x, z }) => {
  const q = view.project(x, 0, z)
  return view.pickAt(q.x, q.y, frame.pan, frame.reduce)
}
let last = performance.now(),
  boost = false,
  keyboard = false,
  cell = 0
let urgent = false,
  message = '',
  until = 0
let buttons: HTMLButtonElement[] = []
let powerControls: HTMLButtonElement[] = []
let binButtons: HTMLButtonElement[] = []
let dragId = -1,
  supportId = -1
let lastLook = 0
const arrows = new Set<string>()
const drizzle = new Drizzle()
const stroke = {
  x: 0,
  y: 0,
  started: 0,
  when: 0,
  particles: 0,
  sound: 0,
}
const allTools = (): readonly Tool[] => (frame.stage === 'cook' ? cookingTools : toppings)
const plating = () => frame.stage === 'finish' || frame.stage === 'result'
const clock = (s: number) =>
  [Math.floor(s / 60), Math.floor(s % 60)].map((x) => String(x).padStart(2, '0')).join(':')
const setText = (node: Element, s: string) => {
  if (node.textContent !== s) node.textContent = s
}
const setIcon = (id: string, name: Parameters<typeof icon>[0], label: string) => {
  const b = btn(id)
  b.innerHTML = icon(name)
  b.setAttribute('aria-label', label)
  b.title = label
}
const showTip = (s: string, warning = false, ms = 2050) => {
  urgent = warning
  message = s
  until = performance.now() + ms
  refresh()
}
function guidance() {
  const { tool, pan, stage } = frame
  if (stage === 'finish') {
    if (tool === 'mayo')
      return pan.straight
        ? '縦か横にひと引き。少しずらして、折り返そう'
        : '押しながら往復して、マヨを細く絞ろう'
    if (tool === 'sauce') return '玉をなぞって薄く。手前で多めに絞ると舟皿に垂れます'
    return names[tool] + 'を軽く振りかけよう。ゆっくり動かすほどたっぷり'
  }
  if (pan.carried >= 0)
    return pointer.dock === 1
      ? 'ここで離すと舟皿にのります'
      : tool === 'pick'
        ? '二本で挟みました。右上の舟皿で離そう'
        : '右上の舟皿まで運んで離そう'
  const cooking = pan.items.filter((p) => wet(p) && p.amount > 0.18)
  if (tool === 'oil')
    return pan.padMl < 0.01
      ? '油が切れました。「補充」で油を含ませよう'
      : '穴をひと回りして縁まで薄く。強く押すほど油が出ます'
  if (tool === 'wipe') return 'こぼれた生地や具を布で拭こう。焦げは何度かこすると落ちます'
  if (tool === 'batter') return '押している間だけ注ぎます。満ちたら次の穴へ動かそう'
  if (tool === 'pick') {
    if (pickDrag.pinned && !pointer.down) return '支点を固定しました。同じ玉の反対側から内側へ引こう'
    if (pickDrag.sweeping) {
      if (pan.picked >= 0) {
        const d = pan.items[pan.picked].dough
        if (!d.engaged && d.travel > 0.08 && d.adhesion > 0.48)
          return '縁が引っかかっています。少し深く押そう'
      }
      if (pickDrag.canHold(pan)) return '軽く弾くと返せます。そのまま押し続けると持ち上がります'
      return '押したまま次の縁へ。ゆっくりなら小さく転がります'
    }
    if (pan.picked >= 0) {
      const d = pan.items[pan.picked].dough
      if (pickDrag.pinned && !d.support && !d.torn) return '同じ玉の反対側にもう一本を添えよう'
      if (d.support && !d.engaged && !d.peeling) return '反対の縁を支えています。白い輪を中心へ少し引こう'
      if (d.peeling && !d.engaged && !d.torn) return '皮が伸びています。そのまま、ゆっくり内側へ'
      if (d.engaged)
        return canLift(pan.items[pan.picked])
          ? '転がして、白いところを下にしよう'
          : '皮がはがれました。起こしたところで離して、穴に落ち着かせよう'
    }
    if (!cooking.length) return '縁をすくって返します。まずは生地を流そう'
    if (cooking.every((p) => p.heat < 82)) return '皮が固まるまで待とう。Space 長押しで4倍速'
    if (cooking.some(canLift))
      return pickDrag.paired
        ? '縁を弾いて返す　中央をつかんで右上の舟皿へ'
        : '二重の輪で軽く弾こう。押したまま隣の玉へ'
    if (pickDrag.paired) return 'もう一本が反対側を支えます。縁を少し内側へ引こう'
    return '金色の輪が出た縁で押して、内側に寄せながら弧を描こう'
  }
  if (tool === 'serve') return '丸めた玉をつかんで、右上の舟皿までドラッグしよう'
  if (tool === 'tako') return 'たこは離した位置に落ちます。中火なら30秒〜1分が目安'
  return '押しながら' + names[tool] + 'を散らそう。穴の間に落ちた具もピックで寄せられます'
}
function refresh() {
  const { stage, pan, tool } = frame
  tuning()
  if (stage === 'title') return
  if (stage === 'result') return
  setText(document.querySelector('time')!, clock(pan.time))
  const note = el('hint'),
    transient = performance.now() < until
  note.classList.toggle('caution', transient && urgent)
  setText(note, transient ? message : guidance())
  for (const b of buttons.concat(binButtons)) {
    const id = b.dataset.tool as Tool
    b.classList.toggle('on', id === tool)
    b.setAttribute('aria-pressed', String(id === tool))
    if (stage === 'finish')
      b.classList.toggle(
        'used',
        pan.served.some((p) => p.topping[id as Topping])
      )
  }
  for (const [i, b] of powerControls.entries()) {
    b.classList.toggle('on', i === pan.power)
    b.setAttribute('aria-pressed', String(i === pan.power))
  }
  btn('speed').classList.toggle('on', boost)
  if (stage === 'cook') {
    const n = pan.served.length + pan.waiting.length
    btn('finish').hidden = !n || pan.carried >= 0
    setText(btn('finish'), '仕上げへ　' + n + '個')
    const boat = el('boat')
    boat.classList.toggle('ready', pan.carried >= 0)
    boat.classList.toggle('over', pan.carried >= 0 && pointer.dock === 1)
    const visible =
      n > 0 || tool === 'serve' || (tool === 'pick' && pickDrag.paired && pan.items.some(canLift))
    boat.classList.toggle('dish', visible)
    if (visible && !view.dish.root.visible) view.positionDish(boat.getBoundingClientRect())
    view.dish.root.visible = visible
    setText(el('boat').querySelector('span')!, n ? '舟皿 ' + n + '個' : '舟皿')
    setText(el('baked'), pan.finished ? '提供済み ' + pan.finished + '個' : '')
  }
}
function changeSpeed(on: boolean) {
  boost = on && frame.stage === 'cook' && !modal.open && !pointer.down
  btn('speed').classList.toggle('on', boost)
}
function cancel(keepPin = false) {
  if (supportId >= 0 && canvas.hasPointerCapture(supportId)) canvas.releasePointerCapture(supportId)
  supportId = -1
  if (!keepPin) pickDrag.pinned = undefined
  if (dragId >= 0 && canvas.hasPointerCapture(dragId)) canvas.releasePointerCapture(dragId)
  dragId = -1
  frame.pan.flow.stopPour()
  frame.pan.release(true)
  frame.pan.putDown(false)
  pickDrag.reset()
  pointer.dock = 0
  pointer.down = false
  arrows.clear()
  el('boat').classList.remove('ready', 'over')
  changeSpeed(false)
}
function choose(id: Tool) {
  if (modal.open) return
  cancel()
  until = 0
  if (id !== 'pick') frame.pan.flow.dropTool('pick')
  if (id !== 'batter') frame.pan.flow.dropTool('spout')
  frame.tool = id
  audio.choose()
  if (!keyboard) canvas.focus({ preventScroll: true })
  hover()
  refresh()
}
function power(value: number) {
  frame.pan.power = value
  audio.choose()
  changeSpeed(false)
  showTip(heatNames[value] + 'に調節しました', false, 990)
}
function buildControls() {
  const tools = el('tools'),
    bins = el('supplies')
  tools.replaceChildren()
  bins.replaceChildren()
  buttons = []
  binButtons = []
  for (const [i, id] of allTools().entries()) {
    const b = document.createElement('button')
    b.dataset.tool = id
    b.innerHTML =
      '<kbd aria-hidden="true">' +
      (i + 1) +
      '</kbd><span class="pic ' +
      id +
      '"></span><span class="caption">' +
      names[id] +
      '</span>'
    b.setAttribute('aria-keyshortcuts', String(i + 1))
    b.title = names[id] + '（' + (i + 1) + '）'
    b.onclick = () => choose(id)
    tools.append(b)
    buttons.push(b)
  }
  if (frame.stage === 'finish') return
  function supply(id: Tool, x: number, y: number, w?: number, h?: number) {
    const b = document.createElement('button')
    b.tabIndex = -1
    b.dataset.tool = id
    b.className = w ? 'side' : 'bin'
    b.style.left = x + '%'
    b.style.top = y + '%'
    if (w) b.style.width = w + '%'
    if (h) b.style.height = h + '%'
    b.innerHTML = '<span>' + names[id] + '</span>'
    b.setAttribute('aria-label', names[id] + 'を手に取る')
    b.onclick = () => {
      choose(id)
      if (id === 'oil') refill()
    }
    bins.append(b)
    binButtons.push(b)
  }
  ingredients.forEach((id, i) => supply(id, [16.15, 34.65, 52.93, 71.26][i], 0))
  supply('oil', 7.9, 9, 7, 12)
  supply('batter', 0, 23, 9.1, 31)
  supply('pick', 92.4, 43, 7.6, 33)
}
function setStage(stage: Stage, keep = false) {
  cancel()
  frame.pan.flow.dropTool('pick')
  frame.pan.flow.dropTool('spout')
  frame.stage = stage
  frame.slice = -1
  pointer.show = false
  cell = 0
  keyboard = false
  until = 0
  document.body.dataset.stage = stage
  el('titlebar').hidden = stage !== 'title'
  el('help').hidden = el('pause').hidden = stage === 'title'
  el('station').hidden = stage === 'title'
  el('dock').hidden = el('supplies').hidden = stage === 'result'
  el('clock').hidden = el('heat').hidden = stage !== 'cook'
  el('serve').hidden = stage !== 'finish'
  el('boat').hidden = el('baked').hidden = stage !== 'cook'
  view.dish.root.visible = false
  el('finish').hidden = true
  el('score').hidden = stage !== 'result'
  el('look').hidden = el('target').hidden = true
  if (!keep && (stage === 'cook' || stage === 'title')) frame.pan = stage === 'title' ? showcase() : new Pan()
  frame.tool = stage === 'finish' ? 'sauce' : 'oil'
  if (stage === 'cook' || stage === 'finish') buildControls()
  if (stage === 'finish') {
    btn('serve').innerHTML = 'できあがり' + icon('check')
    btn('serve').className = 'primary'
  }
  if (stage === 'result') showResults()
  if (stage === 'cook' && keep) showTip('同じ鉄板で続けられます。こびりつきは「掃除」で拭こう', false, 3100)
  if (stage !== 'title') canvas.focus({ preventScroll: true })
  else btn('play').focus({ preventScroll: true })
  last = performance.now()
  refresh()
}
function showResults() {
  const list = frame.pan.served
  const { total, points, tip } = report(list)
  const score = el('score')
  const divided = frame.slice !== -1
  const p = list[frame.slice]
  const sub = divided
    ? (!p.filling.tako
        ? 'たこなし'
        : depth(p) < 0.39
          ? 'たこは底の近く'
          : depth(p) > 0.78
            ? 'たこは表面の近く'
            : 'たこは中央') +
      ' ・ ' +
      (p.heat < 260 ? '中はまだ生焼け' : p.heat > 480 ? '中までしっかり' : '中はとろとろ')
    : tip
  const detail = divided
    ? '<b>' +
      (frame.slice + 1) +
      '個目の断面</b>　焼き時間 ' +
      clock(p.age) +
      '　' +
      (p.takoAt >= 0 ? '具入れ ' + clock(p.dropTime) : '')
    : '<div class="metrics">' +
      labels.map((l, i) => '<span>' + l + ' <b>' + points[i] + '</b><small> / 25</small></span>').join('') +
      '</div>'
  score.innerHTML =
    '<div class="total"><small>一舟の評価</small><br><strong>' +
    total +
    '</strong> 点</div><div class="details">' +
    detail +
    '<p>' +
    sub +
    '</p><small>' +
    (divided ? '左右キーで別の玉へ' : '玉を選んで断面を見る') +
    '</small></div><div class="actions"><button class="secondary" id="cut">' +
    (divided ? icon('back') + '舟皿に戻る' : '一玉割る') +
    '</button><button id="again" class="primary">' +
    icon('restart') +
    (frame.pan.waiting.length ? '次の舟へ' : '続けて焼く') +
    '</button></div>'
  btn('again').onclick = () => {
    frame.pan.nextBoat()
    setStage(frame.pan.served.length ? 'finish' : 'cook', true)
  }
  btn('cut').onclick = () => {
    frame.slice = divided ? -1 : cell
    audio.drop()
    showResults()
    canvas.focus()
  }
}
function dialog(kind: 'help' | 'pause' | 'restart' | 'home') {
  cancel()
  const help = kind === 'help',
    pause = kind === 'pause'
  const heading = help
    ? '遊び方'
    : pause
      ? '一時停止'
      : kind === 'restart'
        ? '焼き直しますか？'
        : 'タイトルに戻りますか？'
  const back = help ? (frame.stage === 'title' ? 'わかった' : 'ゲームに戻る') : '再開する'
  const info =
    '<ol><li><b>24穴の鉄板に油と生地を広げる</b>押す強さを調整して穴の縁まで薄く塗ります。残りが少なくなったら「補充」。生地は押しながら注ぎ、こぼしたら「掃除」で拭けます。</li>' +
    '<li><b>具を入れる</b>中火で30秒〜1分がたこの入れどき。落とす場所で離し、天かすや薬味は押したまま散らします。</li>' +
    '<li><b>両手のピックで返す</b>中火で2分半〜3分半。穴の間を切り、金色の輪が出た縁からゆっくり内側へ。もう一本が反対側を支えます。一度離して同じ側からもう一度。半焼けの皮は破れやすいので注意。</li>' +
    '<li><b>支える場所を決める</b>右クリックか Shift＋クリックで片方を縁に置き、反対側をドラッグ。タッチでは2本目の指で支えます。上の「片手」で一本に戻せます。</li>' +
    '<li><b>丸い玉を転がす</b>二重の輪が出た縁を短く弾くと、速さに応じて転がります。押したまま列をなぞると、触れた玉を順に返せます。白い面を下にして焼きましょう。</li>' +
    '<li><b>舟皿へ運ぶ</b>両手で丸い玉の中央を押し、そのまま右上の舟皿まで運んで離します。縁を少し長押しするか、二本指で両側に触れても挟めます。舟皿の外で離すと元の穴に戻ります。「仕上げへ」で鉄板を一時停止し、8個ずつ順に味付けします。</li><li><b>仕上げる</b>ソースをなぞって広げ、マヨは3本口で往復。直線をオンにすると縦か横に揃います。青のりとかつお節は手早く振りかけます。「戻す」でひと手前に戻れます。</li></ol>' +
    '<p class="keyguide">1〜9で道具を選択。矢印で移動、Enterを押しながら操作。Space長押しで4倍速、Escで一時停止。</p>'
  modal.innerHTML =
    '<button class="x" aria-label="閉じる">' +
    icon('close') +
    '</button><h2 id="modalTitle">' +
    heading +
    '</h2>' +
    (help ? info : pause ? '' : '<p>今の一舟は保存されません。</p>') +
    (help || pause
      ? '<button class="primary" id="resume" autofocus>' + back + '</button>'
      : '<button class="primary" id="confirm">' +
        (kind === 'home' ? 'タイトルに戻る' : '焼き直す') +
        '</button><button class="secondary" id="resume" autofocus>キャンセル</button>') +
    (pause
      ? '<button class="secondary" id="manual">遊び方</button><button class="secondary" id="restart">最初から焼き直す</button><button class="secondary" id="home">タイトルに戻る</button>'
      : '') +
    '<div class="fine">描画方式　' +
    view.backend +
    '</div>'
  const dismiss = modal.querySelector<HTMLButtonElement>('.x')!
  // On a narrow screen focusing the bottom button skips all the instructions.
  if (help) {
    btn('resume').autofocus = false
    dismiss.autofocus = true
  }
  if (!modal.open) modal.showModal()
  else if (help) dismiss.focus()
  if (help) modal.scrollTop = 0
  audio.silence(true)
  const close = () => modal.close()
  dismiss.onclick = close
  btn('resume').onclick = close
  if (pause) {
    btn('restart').onclick = () => dialog('restart')
    btn('manual').onclick = () => dialog('help')
    btn('home').onclick = () => dialog('home')
  } else if (!help) {
    btn('confirm').onclick = () => {
      close()
      setStage(kind === 'home' ? 'title' : 'cook')
    }
  }
}
modal.onclose = () => {
  last = performance.now()
  audio.silence(false)
}
modal.onclick = (e) => {
  if (e.target === modal) {
    const rect = modal.getBoundingClientRect()
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)
      modal.close()
  }
}
function slice(i: number) {
  frame.slice = cell = i
  audio.drop()
  showResults()
  el('target').hidden = true
}
function startLift() {
  const i = frame.pan.carried
  const c = view.project(holeX(i), 0, holeZ(i))
  pointer.dx = c.x - pointer.x
  pointer.dy = c.y - pointer.y
  pointer.liftTime = pointer.dock = 0
  audio.touch()
  hover()
  refresh()
}

function aimAtBoat() {
  const r = el('boat').getBoundingClientRect()
  const dx = pointer.x - clamp(pointer.x, r.left, r.right)
  const dy = pointer.y - clamp(pointer.y, r.top, r.bottom)
  // Pull the tips toward the free space in the boat as the hand approaches.
  const wasOver = pointer.dock === 1
  pointer.dock = 1 - smooth(7, Math.min(45, r.width * 0.44), Math.hypot(dx, dy))
  if (wasOver !== (pointer.dock === 1)) refresh()
}
function hover() {
  const target = el('target'),
    look = el('look')
  const { stage, pan } = frame
  const brace = el('brace')
  target.hidden = look.hidden = brace.hidden = true
  pickDrag.preview = undefined
  if (pan.carried >= 0 || !pointer.show || stage === 'title' || frame.slice >= 0) return
  const usingPick = frame.tool === 'pick'
  const pick = usingPick && !pointer.down ? view.pickAt(pointer.x, pointer.y, pan, frame.reduce) : undefined
  const id = usingPick ? (pick?.id ?? pan.picked) : view.hit(pointer.x, pointer.y, pan, plating()).id
  const grip =
    usingPick && (pointer.down ? pan.picked >= 0 && !pan.items[pan.picked].dough.torn : !!pick?.rim)
  if (pick) pickDrag.preview = pickDrag.center(pan, pick)
  if (usingPick && pickDrag.paired && !pickDrag.preview) {
    const other = pickDrag.otherTip(pan, pick)
    const supported = pointer.down ? grip && pan.items[id].dough.support > 0 : pick && opposition(pick, other)
    if (other && (supported || pickDrag.pinned)) {
      const { x, y, z } = other.point
      const pos = view.project(x, y, z)
      brace.hidden = false
      brace.style.left = pos.x + 'px'
      brace.style.top = pos.y + 'px'
      brace.classList.toggle('held', !!supported && pointer.down)
      brace.classList.toggle('pinned', !!pickDrag.pinned && supportId < 0)
    }
  }
  target.classList.toggle('contact', grip)
  target.classList.toggle('held', grip && pointer.down)
  target.classList.toggle('round', grip && (pointer.down ? pickDrag.sweeping : canLift(pan.items[id])))
  target.classList.toggle('pinch', !!pickDrag.preview)
  if (keyboard || grip || pickDrag.preview) {
    target.hidden = false
    target.style.left = pointer.x + 'px'
    target.style.top = pointer.y + 'px'
  }
  if (plating() || (pointer.down && frame.tool !== 'oil') || id < 0) return
  const p = pan.items[id]
  if (p.amount < 0.001 && !keyboard && !(frame.tool === 'oil' && p.oilMl > 0.001)) return
  if (pan.flow.pin || p.dough.engaged || p.dough.lift > 0.005 || p.dough.stretch > 0.02) return
  look.hidden = false
  setText(
    look,
    frame.tool === 'oil'
      ? p.oilMl.toFixed(2) +
          ' mL　' +
          (p.oilMl > 0.92 ? '油が多めです' : '塗った面積 ' + Math.round(100 * p.coverage) + '%')
      : (p.amount ? clock(p.age) + '　' : '') + readiness(p)
  )
  look.style.left = clamp(pointer.x, 120, innerWidth - 120) + 'px'
  const top =
    frame.tool === 'batter'
      ? view.project(holeX(id), 2.68, holeZ(id) - 0.96)
      : view.project(holeX(id), p.turns ? 1.12 : 0.38, holeZ(id) - 0.94)
  // On a phone this label is wider than several wells. Keep the entire
  // row visible while lining up a swipe.
  const ceiling =
    usingPick && innerWidth <= 610 && innerHeight > innerWidth
      ? view.project(0, 1, holeZ(0) - 1).y - 24
      : top.y - 22
  look.style.top = Math.max(36, Math.min(pointer.y - 50, ceiling)) + 'px'
}
function begin() {
  const { stage, pan, tool } = frame
  if (stage === 'result') {
    if (frame.slice >= 0) {
      frame.slice = -1
      showResults()
    } else {
      const id = view.trayPoint(pointer.x, pointer.y, pan)?.id ?? -1
      if (id >= 0) slice(id)
    }
    return
  }
  changeSpeed(false)
  const { p, id } = view.hit(pointer.x, pointer.y, pan, plating())
  if (
    stage === 'cook' &&
    Math.abs(p.x) < 0.31 &&
    p.z > halfDepth + 0.43 &&
    p.z < halfDepth + 1.04 &&
    tool !== 'wipe' &&
    tool !== 'batter'
  ) {
    power((pan.power + 1) % 3)
    return
  }
  until = 0
  pointer.down = true
  const now = performance.now()
  Object.assign(stroke, {
    x: pointer.x,
    y: pointer.y,
    started: now,
    when: now,
    particles: 0,
    sound: now,
  })
  if (stage === 'finish') {
    const aim = view.onPlane(pointer.x, pointer.y, aimHeight)
    drizzle.begin(pan, aim.x, aim.z)
  }
  if (tool === 'pick') {
    const caught = pickDrag.start(pan, view.pickAt(pointer.x, pointer.y, pan, frame.reduce))
    if (pan.carried >= 0) return startLift()
    if (caught) audio.touch()
    else audio.clink()
  } else if (tool === 'serve') {
    if (pan.lift(view.liftAt(pointer.x, pointer.y, pan))) return startLift()
    if (id >= 0) showTip('ピックで縁をすくい、丸くしてから運ぼう', true)
    audio.clink()
  } else if (tool === 'batter') audio.pour()
  else if (tool !== 'tako') audio.brush()
  hover()
  refresh()
}
function pick(x: number, z: number, dx: number, dz: number, dt: number) {
  const event = pickDrag.move(frame.pan, { x, z }, dx, dz, dt, () => {
    const pos = view.project(x, 0, z)
    return view.pickAt(pos.x, pos.y, frame.pan, frame.reduce)
  })
  if (event === 'hook') {
    if (!pickDrag.sweeping) audio.touch()
    return
  }
  if (event === 'wet' || event === 'rip') {
    audio.tear()
    showTip(
      event === 'wet'
        ? 'まだ生地がゆるくて、ピックが抜けました'
        : '皮が破れました。周りを切って、ゆっくり起こそう',
      true,
      1750
    )
  } else if (event === 'peel') audio.peel()
  else if (event === 'roll') audio.roll()
}
// Integrate elapsed time at rest as well as the full path between samples.
// A short press never receives an extra dose on release.
function sample(x: number, y: number) {
  const now = performance.now()
  const { tool, pan } = frame
  const dt = clamp((now - stroke.when) * 0.001, 0, 0.25)
  const sx = stroke.x,
    sy = stroke.y
  pointer.x = stroke.x = x
  pointer.y = stroke.y = y
  if (tool !== 'pick' || x !== sx || y !== sy) stroke.when = now
  if (tool === 'pick' && pickDrag.hold(pan, now - stroke.started)) startLift()
  if (pan.carried >= 0) {
    // A fast drag must clear the neighbouring balls even if only one
    // pointer event arrives between the well and the tray.
    const distance = Math.hypot(x - sx, y - sy)
    if (pointer.liftTime < 0.3)
      pointer.liftTime = Math.min(
        0.3,
        pointer.liftTime + (0.21 * distance) / Math.max(18, Math.min(innerWidth / 19, innerHeight / 14))
      )
    return aimAtBoat()
  }
  if (tool === 'serve' || tool === 'tako') return
  if (frame.stage === 'finish') {
    const aim = view.onPlane(x, y, aimHeight)
    drizzle.apply(pan, tool as Topping, aim.x, aim.z, dt, (u, v) => view.pourPoint(u, v, pan), frame.reduce)
    if (now - stroke.sound > 500 && (tool === 'aonori' || tool === 'bonito')) {
      audio.brush()
      stroke.sound = now
    }
    return
  }
  // Keep the entire swept segment on the pick's reference plane, even
  // when entering the griddle from below the raised edge.
  const old = tool === 'pick' ? view.onPlane(sx, sy) : view.hit(sx, sy, pan).p
  const next = tool === 'pick' ? view.onPlane(x, y) : view.hit(x, y, pan).p
  const len = Math.hypot(next.x - old.x, next.z - old.z)
  if (tool === 'pick' && !len) return
  const steps = clamp(Math.ceil(len / 0.065), 1, 600)
  const dx = (next.x - old.x) / steps,
    dz = (next.z - old.z) / steps
  for (let j = 1; j <= steps; j++) {
    const u = old.x + dx * j,
      v = old.z + dz * j
    const delta = dt / steps,
      ds = len / steps
    if (tool === 'pick') pick(u, v, dx, dz, delta)
    else if (tool === 'batter') pan.flow.dispense(u, v, delta)
    else if (tool === 'oil') pan.coat(u, v, delta, ds)
    else if (tool === 'wipe' && ds > 0) pan.wipe(u, v, ds * 5.2)
    else if (tool === 'tenkasu' || tool === 'negi' || tool === 'beni') {
      stroke.particles += delta * (tool === 'beni' ? 26 : 42) + ds * (tool === 'beni' ? 2.7 : 5.4)
      while (stroke.particles >= 1) {
        const a = Math.random() * Math.PI * 2
        const r = Math.sqrt(Math.random()) * 0.7
        pan.add(u + Math.cos(a) * r, v + Math.sin(a) * r, tool)
        stroke.particles--
      }
    }
  }
  if (now - stroke.sound > 560 && (tool === 'batter' || len > 0.03)) {
    if (tool === 'batter') audio.pour()
    else if (tool === 'pick') {
      if (pan.picked < 0 && !pickDrag.sweeping) audio.touch()
    } else audio.brush()
    stroke.sound = now
  }
}
function release(x: number, y: number) {
  if (!pointer.down) return
  sample(x, y)
  const { pan, tool } = frame
  if (tool === 'tako') {
    const { p } = view.hit(x, y, pan)
    const caught = pan.add(p.x, p.z, 'tako')
    audio.drop()
    if (!caught) showTip('たこが穴の外に残りました。ピックで寄せられます', true)
    else if (!wet(caught)) showTip('たこが穴の底に入りました', false, 1300)
  }
  if (pan.carried >= 0) {
    const i = pan.carried
    if (pan.putDown(pointer.dock === 1)) {
      view.dish.land(view.food[i], pan, frame.reduce)
      audio.drop()
      showTip('舟皿にのせました。次の玉も運べます', false, 1100)
    } else showTip('元の穴に戻しました。右上の舟皿で離そう', false, 1200)
  } else if (tool === 'pick' && pan.picked >= 0) {
    const d = pan.items[pan.picked].dough
    if (!d.torn && !d.engaged) {
      if (d.rolling)
        showTip(d.travel > 0.08 ? '引っかかるときは、もう少し深く押そう' : '縁を内側へ軽く弾こう')
      else
        showTip(
          d.travel > 0.075
            ? '縁がくっついています。周りを切るか、少しずつ内側へ'
            : '縁に差し、中心へ寄せながら弧を描こう'
        )
    }
    const hit = view.pickAt(x, y, pan, frame.reduce)
    pan.release(false, hit.id === pan.picked ? hit.point : undefined)
  } else if (tool === 'pick' && !pickDrag.sweeping && !pan.flow.pin) {
    const { id, point } = view.pickAt(x, y, pan, frame.reduce)
    pan.flow.lift(pan, id, point.x, point.z, point.y)
  }
  cancel()
  hover()
  refresh()
}
function pairedPick() {
  return frame.stage === 'cook' && frame.tool === 'pick' && pickDrag.paired && !modal.open
}
function placeSupport(x: number, y: number, touch = false) {
  if (frame.pan.carried >= 0) return
  if (touch) {
    pickDrag.pinned = view.onPlane(x, y)
    pickDrag.brace(frame.pan)
    if (pickDrag.hold(frame.pan, performance.now() - stroke.started, true)) return startLift()
  } else {
    const hit = view.pickAt(x, y, frame.pan, frame.reduce)
    pickDrag.pinned = hit.rim ? view.onPlane(x, y) : undefined
    // Leave the moving tip free for the next stroke.
    pointer.show = true
    if (hit.rim) {
      const other = pickDrag.opposite(hit)
      if (other) Object.assign(pointer, view.project(other.point.x, other.point.y, other.point.z))
      audio.touch()
    }
    until = 0
  }
  hover()
  refresh()
}
canvas.oncontextmenu = (e) => {
  if (pairedPick()) e.preventDefault()
}
canvas.onpointerdown = (e) => {
  if (frame.stage === 'title' || modal.open) return
  if (pairedPick()) {
    if (!pointer.down && e.isPrimary && (e.button === 2 || (e.button === 0 && e.shiftKey))) {
      e.preventDefault()
      placeSupport(e.clientX, e.clientY)
      return
    }
    if (e.pointerType === 'touch' && !e.isPrimary && dragId >= 0 && supportId < 0) {
      supportId = e.pointerId
      canvas.setPointerCapture(supportId)
      placeSupport(e.clientX, e.clientY, true)
      return
    }
  }
  if (e.button !== 0 || !e.isPrimary || pointer.down) return
  cancel(true)
  pointer.x = e.clientX
  pointer.y = e.clientY
  pointer.show = true
  keyboard = false
  begin()
  if (pointer.down) {
    dragId = e.pointerId
    canvas.setPointerCapture(dragId)
  }
}
canvas.onpointermove = (e) => {
  if (e.pointerId === supportId) {
    placeSupport(e.clientX, e.clientY, true)
    return
  }
  if (frame.stage === 'title' || modal.open || !e.isPrimary) return
  if (pointer.down) {
    if (dragId === e.pointerId) {
      sample(e.clientX, e.clientY)
      if (frame.tool === 'pick') hover()
    }
    return
  }
  keyboard = false
  arrows.clear()
  pointer.x = e.clientX
  pointer.y = e.clientY
  pointer.show = true
  hover()
}
function releaseSupport(id: number) {
  if (id !== supportId) return
  supportId = -1
  pickDrag.pinned = undefined
  pickDrag.brace(frame.pan)
  hover()
  refresh()
}
canvas.onpointerup = (e) => {
  if (e.pointerId === dragId) release(e.clientX, e.clientY)
  else releaseSupport(e.pointerId)
}
canvas.onlostpointercapture = canvas.onpointercancel = (e: PointerEvent) => {
  if (e.pointerId === dragId) {
    cancel()
    hover()
    refresh()
  } else releaseSupport(e.pointerId)
}
canvas.onpointerleave = () => {
  if (!pointer.down && !keyboard) {
    pointer.show = false
    hover()
  }
}
function moveKeys(dt: number) {
  if (!keyboard || !arrows.size || frame.stage === 'result') return
  const fine = frame.pan.carried < 0 && pointer.down && frame.tool === 'pick' && !pickDrag.sweeping
  const speed = dt * clamp(innerHeight * 0.48, 160, 550) * (fine ? 0.35 : 1)
  const x = clamp(
    pointer.x + speed * (Number(arrows.has('ArrowRight')) - Number(arrows.has('ArrowLeft'))),
    0,
    innerWidth
  )
  const y = clamp(
    pointer.y + speed * (Number(arrows.has('ArrowDown')) - Number(arrows.has('ArrowUp'))),
    0,
    innerHeight
  )
  if (pointer.down) sample(x, y)
  else {
    pointer.x = x
    pointer.y = y
  }
  hover()
}

const force = el('force') as HTMLInputElement
function tuning() {
  const { tool, stage, pan } = frame
  const oil = stage === 'cook' && tool === 'oil',
    mayo = tool === 'mayo'
  const finish = stage === 'finish'
  const picking = stage === 'cook' && tool === 'pick'
  el('tune').hidden = !(oil || finish || picking)
  if (!oil && !finish && !picking) return
  el('tune').classList.toggle('picks', picking)
  btn('solo').hidden = btn('paired').hidden = !picking
  btn('unpin').hidden = !picking || !pickDrag.pinned || pointer.down
  force.hidden = el('force-label').hidden = el('value').hidden = picking
  el('remaining').hidden = btn('refill').hidden = !oil
  btn('tips').hidden = btn('straight').hidden = !mayo
  btn('undo').hidden = !finish
  if (picking) {
    btn('paired').setAttribute('aria-pressed', String(pickDrag.paired))
    btn('solo').setAttribute('aria-pressed', String(!pickDrag.paired))
    return
  }
  const value = oil ? pan.pressure : pan.amounts[tool as Topping]
  const pct = Math.round(value * 100)
  const label = oil ? '押す強さ' : mayo ? '線の太さ' : tool === 'sauce' ? 'ソース量' : '振る量'
  if (force.valueAsNumber !== pct) force.valueAsNumber = pct
  setText(el('force-label'), label)
  setText(el('value'), pct + '%')
  force.setAttribute('aria-valuetext', pct + '%')
  setText(el('remaining'), '残り ' + pan.padMl.toFixed(1) + ' mL')
  btn('undo').disabled = !pan.paint.length
  setText(btn('tips'), pan.triple ? '3本口' : '1本口')
  btn('tips').setAttribute('aria-label', pan.triple ? '3本口から1本口に変更' : '1本口から3本口に変更')
  btn('straight').setAttribute('aria-pressed', String(pan.straight))
}
function refill() {
  frame.pan.refill()
  showTip('油引きに油を含ませました', false, 1100)
  audio.drop()
}
function undo() {
  cancel()
  frame.pan.undo()
  refresh()
}
function initControls() {
  for (const id of ['paired', 'solo', 'unpin']) {
    btn(id).onclick = () => {
      cancel()
      pickDrag.paired = id !== 'solo'
      until = 0
      canvas.focus({ preventScroll: true })
      hover()
      refresh()
    }
  }
  force.oninput = () => {
    const { pan, tool } = frame
    if (tool === 'oil') pan.pressure = force.valueAsNumber / 100
    else if (frame.stage === 'finish') pan.amounts[tool as Topping] = force.valueAsNumber / 100
    tuning()
  }
  btn('refill').onclick = refill
  btn('undo').onclick = undo
  btn('tips').onclick = () => {
    cancel()
    frame.pan.triple = !frame.pan.triple
    refresh()
  }
  btn('straight').onclick = () => {
    cancel()
    frame.pan.straight = !frame.pan.straight
    refresh()
  }
  setIcon('sound', 'sound', '消音にする')
  setIcon('screen', 'expand', '全画面にする')
  setIcon('pause', 'pause', '一時停止（Esc）')
  setIcon('help', 'help', '遊び方')
  el('heat').innerHTML = icon('fire')
  powerControls = heatNames.map((s, i) => {
    const b = document.createElement('button')
    b.textContent = s[0]
    b.title = s
    b.setAttribute('aria-label', s)
    b.onclick = () => {
      power(i)
      canvas.focus()
    }
    el('heat').append(b)
    return b
  })
  el('clock').insertAdjacentHTML('afterbegin', icon('clock'))
  btn('speed').innerHTML = icon('fast') + '×4'
  btn('speed').onpointerdown = (e) => {
    if (e.button !== 0) return
    e.preventDefault()
    btn('speed').setPointerCapture(e.pointerId)
    changeSpeed(true)
  }
  btn('speed').onlostpointercapture = () => changeSpeed(false)
  btn('speed').onpointerup = () => changeSpeed(false)
  btn('speed').onpointercancel = () => changeSpeed(false)
  btn('speed').onkeydown = (e) => {
    if (['Enter', ' '].includes(e.key)) changeSpeed(true)
  }
  btn('speed').onkeyup = () => changeSpeed(false)
  btn('speed').onblur = () => changeSpeed(false)
  btn('play').onclick = () => {
    audio.start()
    audio.choose()
    setStage('cook')
  }
  btn('help').onclick = btn('how').onclick = () => dialog('help')
  btn('pause').onclick = () => dialog('pause')
  btn('boat').onclick = () => choose('serve')
  btn('finish').onclick = () => {
    if (frame.pan.served.length) setStage('finish')
  }
  btn('serve').onclick = () => {
    audio.chime()
    setStage('result')
  }
  btn('sound').onclick = () => {
    audio.toggle()
    if (audio.muted) setIcon('sound', 'mute', '音を出す')
    else setIcon('sound', 'sound', '消音にする')
    if (frame.stage !== 'title') canvas.focus({ preventScroll: true })
  }
  btn('screen').hidden = !document.fullscreenEnabled
  btn('screen').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      btn('screen').hidden = true
    }
    if (frame.stage !== 'title') canvas.focus()
  }
  document.onfullscreenchange = () => {
    if (document.fullscreenElement) setIcon('screen', 'shrink', '全画面を終了')
    else setIcon('screen', 'expand', '全画面にする')
  }
}

window.addEventListener('keydown', (e) => {
  if (
    !modal.open &&
    frame.stage === 'finish' &&
    (e.metaKey || e.ctrlKey) &&
    e.key.toLowerCase() === 'z' &&
    !e.shiftKey
  ) {
    e.preventDefault()
    undo()
    return
  }
  if (e.target === force && e.key.startsWith('Arrow')) return
  if (modal.open || e.metaKey || e.altKey || e.ctrlKey || frame.stage === 'title') return
  if (e.key === 'Escape') {
    e.preventDefault()
    if (frame.slice >= 0) {
      frame.slice = -1
      showResults()
    } else dialog('pause')
    return
  }
  if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) {
    e.preventDefault()
    if (!e.repeat) changeSpeed(true)
    return
  }
  if (e.repeat) return
  const d = Number(e.key)
  if (d > 0 && d <= allTools().length && frame.stage !== 'result') {
    choose(allTools()[d - 1])
    canvas.focus()
    return
  }
  const moving = e.key.startsWith('Arrow')
  if (!moving && (e.key !== 'Enter' || e.target instanceof HTMLButtonElement)) return
  e.preventDefault()
  if (dragId >= 0) return
  canvas.focus()
  if (frame.stage === 'result') {
    const n = frame.pan.served.length
    if (moving) slice((cell + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1) + n) % n)
    else if (frame.slice < 0) slice(cell)
    else {
      frame.slice = -1
      showResults()
    }
    return
  }
  if (!pointer.show) {
    const c = view.cell(0, frame.pan, plating())
    Object.assign(pointer, view.project(c.x, c.y + (plating() ? 0.69 : 0), c.z))
  }
  keyboard = pointer.show = true
  if (moving) {
    arrows.add(e.key)
    moveKeys(0.019)
  } else if (!pointer.down && e.shiftKey && pairedPick()) placeSupport(pointer.x, pointer.y)
  else if (!pointer.down) begin()
  hover()
})
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') changeSpeed(false)
  if (e.key === 'Enter' && keyboard && pointer.down && !modal.open) release(pointer.x, pointer.y)
  arrows.delete(e.key)
})

window.addEventListener('blur', () => cancel())
document.addEventListener('visibilitychange', () => {
  last = performance.now()
  if (document.hidden) {
    cancel()
    if (!modal.open && ['cook', 'finish'].includes(frame.stage)) dialog('pause')
  }
  audio.silence(document.hidden || modal.open)
})
preference.addEventListener('change', () => {
  frame.reduce = preference.matches
})
function update(now: number) {
  if (!Number.isFinite(now)) return
  const dt = clamp((now - last) / 1000, 0, 0.25)
  last = now
  if (document.hidden || modal.open) return
  if (plating()) frame.pan.finishTime += dt
  moveKeys(dt)
  if (pointer.down) sample(pointer.x, pointer.y)
  if (frame.stage === 'cook') {
    const flow = frame.pan.flow
    if (pointer.show && (flow.pin || flow.threads.length)) {
      const { p } = view.hit(pointer.x, pointer.y, frame.pan)
      flow.track(p.x, p.z)
    }
    frame.pan.advance(dt * (boost ? 4 : 1))
  }
  if (now - lastLook > 120) {
    lastLook = now
    refresh()
    hover()
  }
  audio.update(frame.stage === 'cook' ? frame.pan : undefined, dt)
  view.draw(frame, dt)
}
async function boot() {
  initControls()
  await view.init()
  document.body.dataset.renderer = view.backend
  view.draw(frame, 0)
  btn('play').disabled = false
  el('play').querySelector('span')!.textContent = '焼き始める'
  window.addEventListener('resize', () => {
    view.resize()
    if (frame.stage === 'cook') view.positionDish(el('boat').getBoundingClientRect())
    view.draw(frame, 0)
    hover()
  })
  await view.renderer.setAnimationLoop(update)
}
boot().catch((error) => {
  console.error(error)
  const msg = el('alert')
  msg.hidden = false
  msg.textContent =
    '3D描画を開始できませんでした。ブラウザのハードウェアアクセラレーションを有効にし、ページを再読み込みしてください。'
})
