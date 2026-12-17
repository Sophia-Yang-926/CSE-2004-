const body = document.body
const preferStill = matchMedia('(prefers-reduced-motion: reduce)')
let phase, sound, flashTimer, dawnTimer, glazeTimer, swimFrame
const action = (text,run,primary=false) => ({text,run,primary})

// The wind over the pond comes from the St. Louis airport, never the player's location.
let wind = null
async function readWind() {
  const controller = new AbortController()
  const timer = setTimeout(()=>controller.abort(),6000)
  try {
    const response = await fetch('https://api.weather.gov/stations/KSTL/observations/latest', {
      signal:controller.signal, referrerPolicy:'no-referrer', credentials:'omit'
    })
    if (!response.ok) return
    const {windSpeed,windDirection,timestamp} = (await response.json()).properties
    const age = Date.now()-Date.parse(timestamp)
    if (!Number.isFinite(age) || age>10800000 || age < -600000) return
    const speed = windSpeed?.value
    if (!Number.isFinite(speed) || speed<0 || windSpeed.unitCode!=='wmoUnit:km_h-1') return
    const mph = Math.round(speed/1.609344)
    const degrees = windDirection?.value
    const known = Number.isFinite(degrees) && degrees>=0 && degrees<=360
    const compass = ['north','northeast','east','southeast','south','southwest','west','northwest']
    const from = known ? compass[Math.round(degrees/45)%8] : ''
    const force = Math.min(mph/18,1)
    const radians = degrees*Math.PI/180
    // A southerly wind carries petals north. Screen coordinates increase downwards.
    const x = known ? -force*Math.sin(radians) : 0
    const y = known ? force*Math.cos(radians) : 0
    wind = {mph,from,x,y}
    body.style.setProperty('--petal-x',(-50+230*x)+'%')
    body.style.setProperty('--petal-y',(-155+165*y)+'%')
    body.style.setProperty('--sway-x',(x*7)+'%')
    body.style.setProperty('--sway-y',(-4+y*4)+'%')
  } catch {
    // The pond still works without a recent observation.
  } finally {
    clearTimeout(timer)
  }
}

function windLine() {
  if (!wind) return 'A gust swept me off my branch. Can you lift me onto Fish?'
  if (!wind.mph) return 'It’s still now. Quick, lift me onto Fish before the wind comes back!'
  const direction = wind.from ? ' from the '+wind.from : ''
  return wind.mph<7
    ? 'Just '+wind.mph+' mph'+direction+'. I’m lighter than I look! Can you give me a lift?'
    : 'It’s blowing at '+wind.mph+' mph'+direction+'! Can you lift me onto Fish before I spin away?'
}
readWind()

// A short trail of ink lines follows the pointer across the painted water.
function setUpPond() {
  const pond = $('#pondLines')
  const ctx = pond.getContext('2d')
  const cover = $('main')
  let drops = []
  let last = null
  let frame = 0
  let width = 0
  let height = 0

  function size() {
    const dpr = Math.min(devicePixelRatio, 2)
    width = pond.clientWidth
    height = pond.clientHeight
    pond.width = Math.round(width * dpr)
    pond.height = Math.round(height * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
  }

  // Break the oval into arcs. Small changes in radius keep the line loose.
  function ink(radius, start, end, seed, thickness, opacity) {
    ctx.beginPath()
    const steps = Math.ceil((end-start)*Math.max(7, radius/6))
    for (let j=0; j<=steps; j++) {
      const a = start + j*(end-start)/steps
      const r = radius*(1 + .036*Math.sin(3*a+seed) + .015*Math.sin(7*a-seed))
      ctx.lineTo(r*Math.cos(a), r*.44*Math.sin(a))
    }
    ctx.globalAlpha = opacity
    ctx.lineWidth = thickness
    ctx.stroke()
  }

  function draw(time) {
    frame = 0
    ctx.clearRect(0, 0, width, height)
    if (!onWater() || preferStill.matches || document.hidden || $('dialog[open]')) {
      drops.length = 0
      last = null
      return
    }
    drops = drops.filter(d => time-d.born < d.life)
    for (const drop of drops) {
      const {x,y,born,life,reach,seed,press} = drop
      const age = Math.max(0, (time-born)/life)
      ctx.save()
      ctx.translate(x + age*drop.dx, y + age*drop.dy)
      ctx.rotate(.095 * Math.sin(seed))
      ctx.strokeStyle = press ? '#fff0c6' : '#fff8dd'
      ctx.shadowColor = '#183831a8'
      ctx.shadowBlur = 2
      for (let n=0; n<(press?3:2); n++) {
        const t = (age - n*.135) / (1 - n*.135)
        if (t<0) continue
        const fade = Math.min(1, (1-t)*1.7) * (1-t)**.64
        const r = 2 + reach*(1-(1-t)**2.35)*(1-.24*n)
        const a = seed + n*1.11 + t*.3
        ink(r, a, a+4.45, seed, (press?1.9:1.48)-t*.65, fade*.92)
        ink(r, a+4.66, a+6.03, seed, 1, fade*.73)
        if (n===0) ink(r+4, a+.44, a+1.95, seed, .85, fade*.76)
      }
      ctx.restore()
    }
    if (drops.length) frame = requestAnimationFrame(draw)
  }

  function disturb(event) {
    if (!onWater() || event.target.closest("nav,header,.story") || !event.isPrimary || preferStill.matches || $('dialog[open]')) return
    const rect = pond.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    const now = performance.now()
    const press = event.type==='pointerdown'
    if (!press && last && now-last.born < 380) {
      const travel = Math.hypot(x-last.x,y-last.y)
      if (travel<34 || now-last.born<95) return
    }
    if (width!==pond.clientWidth || height!==pond.clientHeight) size()
    if (press && last && !last.press && now-last.born<120 && Math.hypot(x-last.x,y-last.y)<16) drops.pop()
    const reach = Math.min(105, Math.max(62, width*.075)) * (press?1.48:.84)
    last = {x,y,press,reach,born:now,life:press?1850:1320,seed:Math.random()*Math.PI*2}
    last.dx = (wind?.x || 0)*reach*.56
    last.dy = (wind?.y || 0)*reach*.25
    drops.push(last)
    if (drops.length>10) drops.shift()
    if (!frame) frame = requestAnimationFrame(draw)
  }

  cover.addEventListener('pointermove', disturb, {passive:true})
  cover.addEventListener('pointerdown', disturb, {passive:true})
  cover.addEventListener('pointerleave', () => { last = null })
}

setUpPond()

function chime(frequency) {
  if (!sound || $('#sound').getAttribute('aria-pressed')!=='true') return
  for (const [ratio,gain] of [[1,.06],[2.01,.019],[3.96,.006]]) {
    const note = sound.createOscillator()
    const level = sound.createGain()
    const now = sound.currentTime
    note.frequency.value = frequency*ratio
    note.connect(level)
    level.connect(sound.destination)
    level.gain.setValueAtTime(0,now)
    level.gain.linearRampToValueAtTime(gain,now+.018)
    level.gain.exponentialRampToValueAtTime(.00001,now+1.7)
    note.start()
    note.stop(now+1.8)
  }
}
$('#sound').onclick = async () => {
  const enabled = $('#sound').getAttribute('aria-pressed')!=='true'
  try {
    if (enabled) {
      sound ||= new AudioContext()
      await sound.resume()
    } else if (sound) await sound.suspend()
    $('#sound').setAttribute('aria-pressed',enabled)
    $('#sound').title = enabled ? 'Mute sound' : 'Turn sound on'
    if (enabled) chime(523)
  } catch { flash('Sound is unavailable in this browser.') }
}

function flash(text) {
  clearTimeout(flashTimer)
  $('#flash').textContent = text
  flashTimer = setTimeout(()=>{ $('#flash').textContent='' },3800)
}

const fish = $('#fish')
const map = $('.map')
const friend = $('#friend')
const ripple = $('#reflection')
const wheel = $('.wheel')
const onWater = () => ['cover','pond','blossoms','crossing'].includes(phase)
const motif = name => '<svg aria-hidden="true" viewBox="0 0 100 100"><use href="#'+name+'" width="100" height="100"/></svg>'
const threads = {fish:[],blossom:[]}
const conversation = $('#conversation')
const input = $('#question')
let pending, plan, beat, turn
let pullback = []
let lastCaption = ''

function stage(next) {
  for (const motion of pullback) motion.cancel()
  pullback = []
  cancelAnimationFrame(swimFrame)
  clearTimeout(glazeTimer)
  clearTimeout(dawnTimer)
  closeReply()
  delete body.dataset.dialogue
  $('#you').hidden = playerLine.hidden = advance.hidden = true
  $('#echo').hidden = true
  turn = beat = null
  phase = next
  delete body.dataset.ending
  body.dataset.phase = next
  body.classList.toggle('reading',onWater() && next!=='cover')
  window.scrollTo(0,0)
  $('.bench').hidden = next!=='paint'
  wheel.hidden = !['crossing','reveal','paint','firing','dawn'].includes(next)
  $('#titleMenu').hidden = ['cover','firing'].includes(next)
  $('#references').hidden = !['reveal','paint','dawn'].includes(next)
  $('#clay').disabled = next!=='paint'
  $('#references').disabled = $('#titleMenu').disabled = false
  fish.hidden = !onWater() && next!=='reveal' && next!=='dawn'
  fish.disabled = true
  fish.removeAttribute('style')
  friend.hidden = next!=='pond'
  ripple.hidden = true
  $('#petalTrail').replaceChildren()
  $('#accessory').replaceChildren()
  $('#flash').textContent = ''
  body.classList.remove('drawing')
  body.dataset.beat = ''
  $('#source').textContent = ''
}

function narrate(title,text,...actions) {
  body.dataset.speaker = title.toLowerCase()
  $('#speaker').textContent = title
  $('#line').textContent = text
  $('#echo').hidden = true
  $('#source').textContent = ''
  renderChoices(actions)
}

function renderChoices(actions) {
  const buttons = actions.map(choice=>{
    const btn = document.createElement('button')
    if (phase==='cover') {
      btn.setAttribute('aria-label',choice.text)
      btn.append($('#start-lettering').content.cloneNode(true))
    } else btn.textContent = choice.text
    if (choice.primary) btn.className = 'primary'
    btn.onclick = event=>{
      choice.run()
      if (!event.detail && document.activeElement===document.body) {
        const next = !advance.hidden ? advance : $('#choices button:enabled') || $('#reflection:not([hidden])')
        next?.focus({preventScroll:true})
      }
    }
    return btn
  })
  $('#choices').replaceChildren(...buttons)
}
function hint(text) {
  $('#echo').hidden = false
  $('#echo').textContent = text
}

function opening() {
  stage('cover')
  threads.fish = []
  threads.blossom = []
  plan = body.dataset.plan = 'none'
  Studio.reset()
  narrate('', '', action('Begin', firstRipple, true))
}
$('#titleMenu').onclick = () => $('#leave').showModal()
$('#stay').onclick = () => $('#leave').close()
$('#restart').onclick = () => {
  $('#leave').close()
  opening()
  $('#choices button').focus({preventScroll:true})
}

// The speaker gets the first beat. The player can then pick a line or write one.
const advance = $('#advance')
const playerLine = $('#said')
const replyPrompt = matchMedia('(pointer:coarse)').matches ? 'Tap to reply' : 'Click to reply'

function setTurn(mode, message='') {
  body.dataset.dialogue = mode
  advance.hidden = mode!=='listen'
  $('#you').hidden = mode==='listen'
  playerLine.hidden = !message
  playerLine.textContent = message
  friend.disabled = mode!=='meet' && mode!=='help'
  if (phase==='pond' && mode!=='help') $('#echo').hidden = true
}

function exchange(moment,person,line,answers) {
  beat = body.dataset.beat = moment
  turn = {person,line,answers}
  advance.textContent = replyPrompt
  narrate(person,line)
  setTurn('listen')
}

function offerReplies() {
  setTurn('choose')
  renderChoices([...turn.answers,action('Write a reply…',openReply)])
}

function continueStory(event) {
  if (beat==='knock') {
    meetFish()
    if (!event.detail) advance.focus({preventScroll:true})
    return
  }
  offerReplies()
  if (!event.detail) $('#choices button')?.focus({preventScroll:true})
}
advance.onclick = continueStory
$('main').addEventListener('click',event=>{
  if (advance.hidden || event.target.closest('button,header,form,dialog,a') || $('dialog[open]')) return
  if (!window.getSelection()?.toString()) continueStory(event)
})

function openReply() {
  setTurn('write')
  $('#choices').hidden = true
  conversation.hidden = false
  input.placeholder = 'Reply to '+turn.person+'…'
  $('#source').textContent = ''
  input.focus({preventScroll:true})
  if (innerHeight<630) conversation.scrollIntoView({block:'nearest'})
}

function closeReply() {
  pending?.abort()
  pending = null
  $('#send').disabled = false
  $('#send').textContent = 'Send'
  input.readOnly = false
  input.value = ''
  conversation.hidden = true
  $('#choices').hidden = false
  $('#source').textContent = ''
}

function backToChoices() {
  closeReply()
  offerReplies()
  $('#choices button:last-child')?.focus({preventScroll:true})
}

$('#cancelQuestion').onclick = backToChoices
conversation.onkeydown = e=>{ if (e.key==='Escape') backToChoices() }

function answerPlayer(message,answer,intent='talk') {
  const who = turn.person.toLowerCase()
  const history = threads[who]
  history.push({question:message,answer})
  if (history.length>4) history.shift()

  if (beat==='plan' && ['bridge','orchard'].includes(intent)) {
    travel(intent,message,answer)
    return
  }

  turn.line = answer
  if (beat==='hello') {
    setTurn('meet',message)
    friend.hidden = false
    friend.setAttribute('aria-label','Meet Blossom')
    narrate('Fish',answer,action('Meet Blossom',meetBlossom))
  } else if (beat==='petal') {
    setTurn('help',message)
    narrate('Blossom',answer,action('Ask another question',offerReplies))
    hint('Drag Blossom onto Fish, or tap her to lift her up.')
  } else if (beat==='gap' && ['guide','draw'].includes(intent)) {
    const guided = intent==='guide'
    setTurn('answer',message)
    narrate('Blossom',answer,
      action(guided?'Follow the guide':'Paint the river',()=>paint(guided?plan:null)),
      action('Ask again',offerReplies))
  } else {
    setTurn('answer',message)
    narrate(turn.person,answer,action('Reply',offerReplies))
  }
}

// A question about a destination is never an instruction to go there.
function choiceFrom(intent,message) {
  if (beat==='plan' && (/^(?:why|where|what|who|when|which|how)\b/i.test(message) ||
      /\b(not|never|don['’]?t|avoid|neither)\b/i.test(message))) return 'talk'
  return intent || 'talk'
}

// On a static host the player's words stay in the browser.
function pondReply(message) {
  const words = message.toLowerCase().replaceAll('’',"'").trim()
  const aboutWind = /\b(wind|windy|breeze|gust|weather|gale)\b/.test(words)
  const bridge = /\b(bridge|arch|red|underneath|upper)\b/.test(words)
  const orchard = /\b(pear|tree|orchard|branches|branch|lower)\b/.test(words)
  const undecided = /\b(no|not|never|neither|either|both|or|maybe|perhaps|unsure|if|wait|stop|cancel|avoid)\b|n't\b/.test(words)
  const question = /[?？]|^(?:who|what|where|why|how|when|which|do|does|did|will|can|could|should|would|is|are)\b/.test(words)
  const say = (answer,intent='talk')=>({answer,intent})
  if (beat==='hello') {
    if (aboutWind) return say('The wind blew my friend Blossom clear off her tree. See her bobbing over there?')
    if (/\b(who|name|hello|hi|hey|meet)\b/.test(words)) return say('Hello, Painter! I’m Fish. My friend Blossom is floating over there, just beyond my tail.')
    if (/\b(talk|speak|magic|midnight|alive)\b/.test(words)) return say('When the studio clock strikes twelve, even a painted tail can tickle. Come meet Blossom!')
    if (/\b(no|wrong|someone|another)\b/.test(words)) return say('Then I’ll have to keep looking! But first, could you help my friend Blossom?')
    if (/\b(help|blossom|flower|friend)\b/.test(words)) return say('Blossom fell in! She’s too light to sink, but she can’t swim. Will you come meet her?')
    return say('Watch my pink tail make a little wave! It’s carrying my friend Blossom closer.')
  }
  if (beat==='petal') {
    if (aboutWind) return say(windLine())
    if (/\b(swim|float|sink|drown|water)\b/.test(words)) return say('I float beautifully. Steering is the tricky bit! May I ride on Fish?')
    if (bridge || orchard || /\b(where|home|sisters|family)\b/.test(words)) return say('Some sisters are under the bridge, others on our tree. First I need a lift onto Fish.')
    if (/\b(why|happened|fall|fell)\b/.test(words)) return say('One gust shook us loose. My sisters drifted away while I was spinning in circles!')
    if (/\b(name|who|hi|hello)\b/.test(words)) return say('I’m Blossom, the smallest flower on the pear tree. Could you lift me onto Fish?')
    return say('Hold me by a petal and set me on Fish’s back, please. I’ll hold on tight!')
  }
  if (beat==='plan') {
    if (!question && !undecided && bridge!==orchard) {
      return bridge
        ? say('The red bridge! I can see them under the arch. Oh, the river stops here!', 'bridge')
        : say('The pear tree! They’re waving at us. How will Fish cross that patch of dry clay?', 'orchard')
    }
    if (bridge && !orchard) return say('My sisters are spinning in the pool beneath the red bridge. Shall we go there first?')
    if (orchard && !bridge) return say('Look up! My sisters on the pear tree are waving at us. Shall we visit them first?')
    if (/\bboth\b/.test(words)) return say('We’d need a river that curls all the way home! Which bank shall we visit first?')
    return say('My sisters are waiting at the red bridge and the pear tree. Which shall we visit first?')
  }
  const end = plan==='bridge' ? 'bridge at the upper right' : 'flower at the lower right'
  if (/\b(on my own|myself|by myself|no guide|without (?:a |the )?guide)\b/.test(words) && !question)
    return say('I’ll watch your brush. Leave a flower touching the river for me!', 'draw')
  if (!undecided && /\b(show|guide|trace|help|demonstrate|hint|path|dotted)\b/.test(words))
    return say('Follow my dotted line from the blue dot to the '+end+'.', 'guide')
  if (!undecided && !question && /\b(draw|paint|try|brush|ready|start)\b/.test(words))
    return say('Start at the blue dot and finish inside the '+end+'.', 'draw')
  if (/\b(fire|firing|kiln|glaze|tile|clay|why)\b/.test(words))
    return say('We live on your tile. The kiln turns the blue glaze into a river if a flower touches it.')
  return say('Draw water from the blue dot to the '+end+'. Would you like a dotted path?')
}

conversation.onsubmit = async event=>{
  event.preventDefault()
  const message = input.value.trim()
  if (!message || pending) return
  if (location.hostname.endsWith('.github.io') || location.protocol==='file:') {
    const reply = pondReply(message)
    closeReply()
    answerPlayer(message,reply.answer,choiceFrom(reply.intent,message))
    return
  }
  const who = turn.person.toLowerCase()
  const controller = new AbortController()
  pending = controller
  const timer = setTimeout(()=>controller.abort(),14000)
  $('#source').textContent = turn.person+' is listening…'
  $('#send').disabled = true
  input.readOnly = true
  const payload = {
    who,message,history:threads[who],line:turn.line,beat,plan,
    stage:phase==='reveal'?'painting':'intro',route:'none',tested:false
  }
  let result,reply
  try {
    result = await fetch('/api/talk',{
      method:'POST',headers:{'Content-Type':'application/json'},referrerPolicy:'same-origin',
      body:JSON.stringify(payload),signal:controller.signal
    })
    if (!result.ok) throw Error()
    reply = await result.json()
    if (typeof reply.answer!=='string' || !reply.answer.trim()) throw Error()
  } catch {
    if (pending!==controller) return
    if ([404,405,501,503].includes(result?.status)) {
      const local = pondReply(message)
      closeReply()
      answerPlayer(message,local.answer,choiceFrom(local.intent,message))
      return
    }
    pending = null
    input.readOnly = false
    $('#send').disabled = false
    $('#send').textContent = 'Retry'
    $('#source').textContent = result?.status===429
      ? 'Too many messages. Wait a minute or go back to the choices.'
      : 'Couldn’t reach '+turn.person+'. Retry or go back to the choices.'
    return
  } finally {
    clearTimeout(timer)
  }
  if (pending!==controller) return
  closeReply()
  answerPlayer(message,reply.answer,choiceFrom(reply.intent,message))
}

function firstRipple() {
  stage('pond')
  // The first tile is in the document. Warm the other bank before the fork.
  for (const file of ['painted-08.webp','red-bridge.webp']) {
    const image = new Image()
    image.src = 'art/'+file
  }
  beat = body.dataset.beat = 'knock'
  friend.hidden = true
  ripple.hidden = false
  narrate('','It’s past midnight in your studio. As you lift your brush from the clay tile, a pink tail tickles the bristles.')
  advance.textContent = 'Touch the ripple'
  setTurn('listen')
}

function meetFish() {
  ripple.hidden = true
  exchange('hello','Fish','Psst! I’m Fish. I followed your brush across the tile. Are you the painter who gave me this pink tail?',[
    action('I am! Like it?',()=>answerPlayer('I am! Like it?', 'I love it! It tickles when I swim. Could you give my friend Blossom a lift?')),
    action('You can talk?',()=>answerPlayer('You can talk?', 'Only after midnight! I’ve been looking for you. My friend Blossom needs your help.'))
  ])
  chime(523)
}

function meetBlossom() {
  friend.setAttribute('aria-label','Lift Blossom onto Fish')
  exchange('petal','Blossom','I’m Blossom. The wind blew me off the pear tree! Fish can take me to my sisters, if I can climb aboard.',[
    action('Need a lift?',()=>answerPlayer('Need a lift?', 'Yes, please! Could you lift me onto Fish’s back?')),
    wind ? action('How windy is it?',()=>answerPlayer('How windy is it?',windLine()))
      : action('Can you swim?',()=>answerPlayer('Can you swim?', 'I can spin in circles. Does that count? I’d love a ride on Fish.'))
  ])
  chime(659)
}

function askWhere() {
  stage('blossoms')
  plan = body.dataset.plan = 'none'
  $('#accessory').innerHTML = motif('pearBloom')
  exchange('plan','Blossom','Thanks! Some of my sisters drifted under the red bridge. The others are still on the pear tree. Who first?',[
    action('To the red bridge.',()=>travel('bridge','To the red bridge.')),
    action('To the pear tree.',()=>travel('orchard','To the pear tree.'))
  ])
}

function aboard() {
  if (phase!=='pond' || friend.disabled) return
  if (beat==='hello') return meetBlossom()
  chime(784)
  askWhere()
}

let lifting
document.addEventListener('pointerdown',event=>{
  if (lifting?.id===event.pointerId) putDown(event)
},true)
friend.onpointerdown = event=>{
  if (friend.disabled || beat!=='petal' || !event.isPrimary || event.button!==0 || pending) return
  lifting = {x:event.clientX,y:event.clientY,id:event.pointerId}
  friend.setPointerCapture(event.pointerId)
  friend.classList.add('held')
}
friend.onpointermove = event=>{
  if (lifting?.id!==event.pointerId) return
  friend.style.transform = 'translate('+(event.clientX-lifting.x)+'px,'+(event.clientY-lifting.y)+'px)'
}
function putDown(event) {
  if (lifting?.id!==event.pointerId) return
  friend.classList.remove('held')
  friend.removeAttribute('style')
  const moved = Math.hypot(event.clientX-lifting.x,event.clientY-lifting.y)
  lifting = null
  if (event.type!=='pointerup' || event.buttons) return
  const r = fish.getBoundingClientRect()
  if (moved<10 || (event.clientX>=r.left-16 && event.clientX<=r.right+16 &&
    event.clientY>=r.top-16 && event.clientY<=r.bottom+16)) aboard()
  else hint('A bit closer! Drop her on Fish, or tap her once.')
}
document.addEventListener('pointerup',putDown,true)
document.addEventListener('pointercancel',putDown,true)
friend.onclick = event=>{ if ((beat==='hello' || event.detail===0) && !pending) aboard() }

function travel(where,message,answer) {
  plan = body.dataset.plan = where
  Studio.reset(plan)
  stage('crossing')
  $('#accessory').innerHTML = motif('pearBloom')
  chime(392)
  setTurn('cross',message)
  narrate(answer?'Blossom':'Fish',answer || (plan==='bridge'
    ? 'There’s the red bridge! Oh… your last brushstroke ends here. So does my river.'
    : 'I see the pear tree! But there’s bare clay where the river should be. Did you run out of blue?'),
    action('Change course',()=>{ askWhere(); offerReplies() }))
  hint('Touch the last ripple.')
  ripple.hidden = false
}

// Keep the same piece of clay and its passengers in view as the banks come into focus.
function pullBack(node, before) {
  const after = node.getBoundingClientRect()
  const dx = before.left + before.width/2 - after.left - after.width/2
  const dy = before.top + before.height/2 - after.top - after.height/2
  const scale = before.width/after.width
  const start = {translate:dx+'px '+dy+'px', scale}
  if (node===fish) {
    start.translate = 'calc(-50% + '+dx+'px) calc(-50% + '+dy+'px)'
  }
  pullback.push(node.animate([start, {translate:node===fish?'-50% -50%':'0 0', scale:1}],
    {duration:1350, easing:'cubic-bezier(.22,.7,.3,1)'}))
}

ripple.onclick = event=>{
  if (beat==='knock') return continueStory(event)
  const clayView = wheel.getBoundingClientRect()
  const friendsView = fish.getBoundingClientRect()
  stage('reveal')
  $('#accessory').innerHTML = motif('pearBloom')
  chime(587)
  exchange('gap','Blossom','Paint a river to my sisters, then let a flower dip its petals in. That’s how the blue glaze turns to water!',[
    action('I’ll draw it.',()=>paint(null)),
    action('Show me a path.',()=>paint(plan))
  ])
  if (!preferStill.matches && wheel.animate) {
    pullBack(wheel,clayView)
    pullBack(fish,friendsView)
  }
  if (!event.detail) advance.focus({preventScroll:true})
}

function paint(guide) {
  stage('paint')
  lastCaption = ''
  chime(494)
  Studio.start(guide,progress,plan)
}

function drawTile(print) {
  const image = $('#tile')
  print.width = print.height = 1200
  const ctx = print.getContext('2d')
  ctx.scale(3,3)
  ctx.beginPath()
  ctx.arc(200,200,200,0,Math.PI*2)
  ctx.clip()
  ctx.save()
  ctx.translate(200,200)
  ctx.rotate(Studio.angle()*Math.PI/180)
  const fit = registration[Studio.tile().number]
  ctx.scale(fit.zoom, fit.zoom)
  if (image.dataset.fileName.includes('painted-')) {
    ctx.translate(fit.dx*4, fit.dy*4)
    ctx.rotate(fit.angle*Math.PI/180)
    ctx.scale(fit.scale, fit.scale)
  }
  ctx.drawImage(image,-200,-200,400,400)
  ctx.restore()
  Studio.paintForeground(ctx)
  return print
}

const endings = {
  orchard: {
    title:'Back to the Pear Tree',
    text:'Blossom called up to the branches. Her sisters leaned so low that Fish could kiss their noses.'
  },
  bridge: {
    title:'Under the Red Bridge',
    text:'Fish ferried Blossom under the bridge. Her sisters were there, spinning in the water like little boats.'
  },
  loop: {
    title:'A Pond Full of Sisters',
    text:'They picked everyone up, first on one bank, then the other. By the time Fish got home, the whole pond was in bloom.'
  }
}

function progress(state) {
  const {route,tested,testing,bridge,orchard,begun,planted,connected} = state
  const id = [route,tested,testing,bridge,orchard,begun,planted,connected].join('-')
  if (id===lastCaption || phase!=='paint') return
  lastCaption = id
  $('#references').disabled = $('#titleMenu').disabled = testing
  body.classList.toggle('drawing',begun)
  if (testing) {
    narrate('Follow the drop…','')
    return
  }
  const place = plan==='bridge'?'red bridge':'pear tree'
  let title
  if (!connected) {
    if (bridge && orchard) title = 'Both banks! Come back to the spring.'
    else if (tested || route) title = 'The river still misses the '+place+'.'
    else title = 'Paint a river to the '+place+'.'
  } else if (planted) title = 'A petal touches water. We’re ready!'
  else if (tested) title = 'Let one blossom touch the water.'
  else title = route==='loop'?'A round trip past both banks!':'The river reaches the '+place+'.'
  const actions = []
  if (!tested) actions.push(action('Add blossoms',Studio.test,!planted))
  actions.push(action('Fire the tile',lightKiln,connected && planted))
  narrate(title,'',...actions)
  for (const button of $$('#choices button')) button.setAttribute('aria-describedby','hint')
}

let result
function lightKiln() {
  if (phase!=='paint' || !Studio.canFire()) return
  result = Studio.outcome()
  const raw = $('#rawTile')
  drawTile(raw)
  stage('firing')
  chime(164)
  narrate('Midnight','The kiln glows. The clay holds every mark you made.')
  if (preferStill.matches) return dawn()
  // Keep the player's original painting on top until the glaze comes through.
  glazeTimer = setTimeout(()=>{
    Studio.fire()
    chime(247)
  },850)
  dawnTimer = setTimeout(dawn,4250)
}

function dawn() {
  Studio.fire()
  stage('dawn')
  const story = endings[result]
  $('#accessory').innerHTML = motif('pearBloom')
  if (!story) {
    body.dataset.ending = 'stranded'
    body.dataset.bank = 'none'
    chime(220)
    const place = plan==='bridge'?'red bridge':'pear tree'
    const why = {
      missed:'The river never ended at the '+place+'. Fish and Blossom spent the night at the spring.',
      openLoop:'Fish saw both banks, but the way back to the spring was missing. The two friends had to stay behind.',
      dry:'No painted blossom touched the river. The blue stayed glaze, and Fish couldn’t swim through it.'
    }
    narrate('Stranded at the Spring',why[result],action('Mend the tile',mend,true),action('Before & after',inspect))
    return
  }
  body.dataset.ending = result
  chime(784)
  narrate(story.title,story.text,action('Before & after',inspect,true),action('Play again',opening))
  swim()
}

function mend() {
  stage('paint')
  lastCaption = ''
  Studio.repair()
}

// A petal drifts away when Fish reaches a bloom. Leave the player's marks intact.
function swim() {
  const line = $('#wake path')
  line.setAttribute('d',$('#channel').getAttribute('d'))
  const length = line.getTotalLength()
  const start = performance.now()
  const trail = $('#petalTrail')
  const samples = Array.from({length:121},(_,i)=>line.getPointAtLength(i*length/120))
  const flowers = Studio.marks().map(({x,y},i)=>{
    let near = 0, best = Infinity
    samples.forEach((p,k)=>{
      const gap = Math.hypot(x-p.x,y-p.y)
      if (gap<best) { best = gap; near = k }
    })
    const plant = document.createElement('span')
    plant.innerHTML = motif('pearPetal')
    plant.style.left = x/4+'%'
    plant.style.top = y/4+'%'
    plant.style.setProperty('--turn',(i*137.5+15)+'deg')
    trail.append(plant)
    return {plant,arrival:near/120}
  }).sort((a,b)=>a.arrival-b.arrival)
  let grown = 0, heading = -90
  function place(time) {
    const t = preferStill.matches?1:Math.max(0,Math.min(1,(time-start)/Math.min(9700,4300+length*2.5)))
    const pos = line.getPointAtLength(t*length)
    const from = line.getPointAtLength(Math.max(0,t*length-8))
    const to = line.getPointAtLength(Math.min(length,t*length+8))
    const angle = Math.atan2(to.y-from.y,to.x-from.x)*180/Math.PI-90
    const direction = t===1 ? {loop:68,bridge:-125,orchard:-52}[result] : angle
    heading = direction + 360 * Math.round((heading-direction)/360)
    fish.style.left = pos.x/4+'%'
    fish.style.top = pos.y/4+'%'
    fish.style.setProperty('--angle',heading+'deg')
    while (grown<flowers.length && flowers[grown].arrival<=t) flowers[grown++].plant.classList.add('open')
    if (t<1) swimFrame = requestAnimationFrame(place)
  }
  place(start)
}

let printURL

async function inspect() {
  const tile = Studio.tile()
  const dialog = $('#proof')
  const link = $('#saveTile')
  $('#saveStatus').textContent = ''
  compareTile('#inspect','painted-'+tile.number,'fired-'+tile.number,Studio.angle(),true)
  dialog.showModal()
  dialog.scrollTop = 0
  const frame = $('#inspect .compare')
  try {
    await $('#tile').decode()
    const print = drawTile(document.createElement('canvas'))
    const png = await new Promise(resolve=>print.toBlob(resolve))
    if (!dialog.open || !frame.isConnected) return
    printURL = URL.createObjectURL(png)
    link.download = 'Midnight-'+(endings[result]?result:'spring')+'.png'
    link.href = printURL
    link.removeAttribute('aria-disabled')
  } catch {
    if (frame.isConnected) $('#saveStatus').textContent = 'This browser couldn’t save the tile. Try taking a screenshot.'
  }
}

$('#proof').addEventListener('close',()=>{
  if (printURL) URL.revokeObjectURL(printURL)
  printURL = null
  $('#saveTile').removeAttribute('href')
  $('#saveTile').setAttribute('aria-disabled','true')
  $('#inspect').replaceChildren()
})

for (const btn of $$('.close')) btn.onclick = ()=>btn.closest('dialog').close()
for (const dlg of $$('dialog')) {
  dlg.addEventListener('click',event=>{
    if (event.target===dlg) dlg.close()
  })
}
compareTile('#lily-compare','lily-before','lily')

function firingNotes() {
  $('#drawer').showModal()
  $('#drawer').scrollTop = 0
}
$('#references').onclick = firingNotes
$('#drawer').addEventListener('close', () => {
  if (location.hash==='#firing-notes') history.replaceState(null, '', location.pathname+location.search)
})
function showFiringNotes() {
  if (location.hash==='#firing-notes' && !$('dialog[open]')) firingNotes()
}
opening()
window.addEventListener('hashchange', showFiringNotes)
showFiringNotes()
