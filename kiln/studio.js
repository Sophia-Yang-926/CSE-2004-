const $ = selector => document.querySelector(selector)
const $$ = selector => document.querySelectorAll(selector)

const designs = {
  bridge: {
    number: '04', tileName: 'Hillside',
    curve: 'M0 210Q83 213 123 166L172 111Q214 84 253 93L322 78',
    end: [342,58]
  },
  orchard: {
    number: '08', tileName: 'Orchard Wall',
    curve: 'M0 210C86 192 93 267 163 287S279 260 322 322',
    end: [342,342]
  }
}

// Align the painted motifs to the glazed photographs, independently of the brush layer.
// Offsets are percentages of the tile diameter, measured from its center.
const registration = {
  lily: {zoom:1.065, dx:-1.4, dy:-.12, angle:-19.1, scale:.9797},
  '04': {zoom:1.024, dx:-1.4, dy:-2.12, angle:-.06, scale:1.041},
  '08': {zoom:1.016, dx:-.92, dy:-1.39, angle:.13, scale:1.047}
}

function alignPhoto(img, key, painted, turn=0) {
  const fit = registration[key]
  const correction = painted
    ? ' translate('+fit.dx+'%, '+fit.dy+'%) rotate('+fit.angle+'deg) scale('+fit.scale+')'
    : ''
  img.style.transform = 'rotate('+turn+'deg) scale('+fit.zoom+')'+correction
}

const Studio = (() => {
  const canvas = $('#paint')
  const ctx = canvas.getContext('2d')
  ctx.scale(canvas.width / 400, canvas.height / 400)
  const surface = $('#clay')
  const cursor = $('#cursor')
  const hints = {
    brush: 'Draw freely. Use Blossoms to plant a flower in the water.',
    flower: 'Tap the river to plant a blossom. Drag to plant a row.',
    erase: 'Rub out a blossom or a brushstroke.'
  }

  let tool = 'river'
  let color = '#fff3cf'
  let bank = 'bridge'
  let strokes = []
  let fired = false
  let beforeInk = null
  const glazes = {
    '#fff3cf': {raw:'#ded9c4', body:'#f4efdb'},
    '#f9754c': {raw:'#ba7663', body:'#a53e25'},
    '#143a83': {raw:'#7489a8', body:'#12386c'},
    '#ffca45': {raw:'#ddc589', body:'#e4b336'}
  }
  const glaze = color => glazes[color] || glazes['#fff3cf']
  let history = []
  let pen = null
  let aim = [200,200]
  let rotation = 0
  let dragging = null
  const spin = $('#spin')
  const wash = $('.wash')
  const angle = () => rotation
  const radians = () => angle()*Math.PI/180
  const distance = (a,b) => Math.hypot(a[0]-b[0], a[1]-b[1])

  // Keep the flowing paint separate from the turning tile and the touch targets.
  const stream = document.createElement('canvas')
  stream.width = stream.height = 1200
  stream.className = 'river-paint'
  stream.setAttribute('aria-hidden','true')
  const water = stream.getContext('2d')
  canvas.before(stream)
  $('#channel').style.opacity = '0'
  $('.current').style.opacity = '0'

  function paintRiver(target) {
    target.drawImage(stream,0,0,400,400)
  }

  // The two swatches come from the same piece of clay. Read them once, never
  // during a pointer move. On a file:// preview, the canvas may be read-protected.
  const materials = {}
  const clayGrain = {}
  const brushes = new Map()
  const stripLength = 3072
  const radius = 48
  function loadGlaze(stage) {
    const photo = new Image()
    photo.onload = () => {
      const sample = document.createElement('canvas')
      sample.width = sample.height = 1200
      const c = sample.getContext('2d')
      c.drawImage(photo,0,0,1200,1200)
      let pixels
      try {
        pixels = c.getImageData(0,0,1200,1200).data
      } catch { return }
      materials[stage] = brushStrip(stage==='fired',pixels)
      clayGrain[stage] = c.getImageData(92,330,80,80).data
      brushes.clear()
      if (stage===document.body.dataset.glaze && ['paint','firing','dawn'].includes(document.body.dataset.phase)) {
        renderWater(waterPath())
        redraw()
        if (!fired) announce()
      }
    }
    photo.src = stage==='raw' ? 'art/painted-04.webp' : 'art/fired-04.webp'
  }

  // Unroll one long brushful of glaze. A column is the pigment across the
  // bristles at a particular distance along the river, in 3x canvas pixels.
  function brushStrip(hot,pixels) {
    const strip = new Uint8ClampedArray(stripLength*(radius*2+1)*4)
    const clamp = n => Math.min(1,Math.max(0,n))
    const fold = (n,span) => Math.abs(n%(span*2)-span)
    const at = (x,y) => 4*(Math.round(y)*1200+Math.round(x))
    let seed = 417
    const grain = () => (seed = (Math.imul(seed,1664525)+1013904223) >>> 0)/4294967296-.5
    const {sin,cos} = Math
    const pale = hot ? [17,53,103] : [123,182,210]
    const deep = hot ? [14,71,80] : [31,81,93]
    const cobalt = [4,36,83]
    const blueTint = [0,7,19]
    for (let s=0; s<stripLength; s++) {
      const width = 24 + 5*sin(s/67) + 3*cos(s/39) + 1.4*sin(s/12) + (hot ? 4 : 0)
      const drift = 2.3*sin(s/48) + 1.7*cos(s/21)
      const pressure = .5 + .25*cos(s/79) + .19*sin(s/33)
      const sky = 307+fold(s,268)
      const cobaltRun = s*1.1+11*sin(s/29)+24*cos(s/72)
      const tilt = .38*sin(s/90)
      const cracks = clamp(.4+.41*sin(s/62)+.29*cos(s/32))
      const spot = Math.max(0,sin(s/53+.4)*cos(s/76))
      for (let d=-radius; d<=radius; d++) {
        const hair = d-drift + .7*sin(s/15+d/6)
        const edge = Math.abs(hair)-width + sin(s/7+d/5)*1.1 + cos(s/3.4-d/7)*.65
        const fleck = grain()
        const dry = sin(hair*1.8+s/37)*.48 + cos(hair*3.1-s/55)*.31 + fleck*.75
        const alpha = hot ? clamp(.57-edge/10+fleck*.24) : clamp(.6-edge/7+dry*.62)
        if (!alpha) continue

        // Powder-blue slip at the left of Hillside, and the darker brushwork
        // up the middle. In the fired photograph follow the tilted cobalt line.
        const blue = 391+fold(cobaltRun+d*tilt,95)
        const a = hot ? at(478-.38*(blue-391)+d*.65+4*sin(s/40),blue) : at(143+d,sky)
        const b = hot ? at(111+d*.82,329+fold(s+71,185)) : at(681+d*.72,282+fold(s+45,157))
        const pool = sin(hair/6+s/47)*.08 + cos(hair/13-s/69)*.13
        const bristle = sin(hair*1.02+.9*cos(s/41))*.5 + cos(hair*.44-s/69)*.5
        const mix = clamp(.13+pressure*.31+pool+(hot ? .04 : bristle*.085+dry*.09))
        const rim = clamp(1-Math.abs(edge+3)/6)
        const i = ((d+radius)*stripLength+s)*4
        // Only the glassy surface picks up the broken studio-window reflection.
        let shine = 0
        if (hot) {
          const highlight = at(407+fold(s+31,117),964+d*.58)
          const light = pixels ? pixels[highlight+2] : 152+fleck*150
          const falloff = (hair+width*.46+sin(s/16)*4)/7
          shine = spot*clamp((light-92)/138)/(1+falloff*falloff)
        }
        for (let k=0;k<3;k++) {
          let base = pixels ? pixels[a+k] : pale[k]
          if (hot) base = cobalt[k]+(base-cobalt[k])*(.09+.91*cracks)
          const pigment = pixels ? pixels[b+k] : deep[k]
          let v = base+(pigment-base)*mix
          if (hot) {
            v += blueTint[k] + fleck*19 - rim*12
            v += (252-v)*shine
          } else {
            v += 12+fleck*20-rim*4
          }
          strip[i+k] = v
        }
        strip[i+3] = alpha*(hot ? 244 : 223+dry*24)
      }
    }
    return new Uint32Array(strip.buffer)
  }
  // Wrap the swatch around the player's line. The nearest part of the stroke
  // owns each pixel, so tight turns can overlap without leaving wedge-shaped gaps.
  const size = stream.width
  const density = size/400
  const print = water.createImageData(size,size)
  const closest = new Uint16Array(size*size)
  const rgba = print && new Uint32Array(print.data.buffer)
  let previousPath = []
  let previousBrush

  // On a long drag only the last bend usually moves. Include its old position
  // too, so picking up the tip again, closing a loop and undo all erase cleanly.
  function changedArea(path,brush) {
    const old = previousPath
    let i = 0
    if (brush===previousBrush) {
      while (i<path.length && i<old.length && path[i][0]===old[i][0] && path[i][1]===old[i][1]) i++
      if (i===path.length && i===old.length) return
    }
    previousBrush = brush
    previousPath = path
    let x0=size, y0=size, x1=0, y1=0
    for (const points of [old,path]) {
      for (let j=Math.max(0,i-1); j<points.length; j++) {
        const [x,y] = points[j]
        x0 = Math.min(x0,x-radius)
        y0 = Math.min(y0,y-radius)
        x1 = Math.max(x1,x+radius)
        y1 = Math.max(y1,y+radius)
      }
    }
    return {
      x0:Math.max(0,Math.floor(x0)), y0:Math.max(0,Math.floor(y0)),
      x1:Math.min(size,Math.ceil(x1)), y1:Math.min(size,Math.ceil(y1))
    }
  }

  function renderWater(points) {
    if (!print || points.length<2) return
    const stage = fired ? 'fired' : 'raw'
    const brush = materials[stage] ??= brushStrip(fired)
    const knots = [points[0]]
    for (const p of points) {
      if (distance(p,knots.at(-1))>=5) knots.push(p)
    }
    if (knots.at(-1)!==points.at(-1)) knots.push(points.at(-1))
    const path = knots.map(([x,y],i)=>{
      const a = knots[i-1], b = knots[i+1]
      if (!a || !b) return [x*density,y*density]
      return [(a[0]+4*x+b[0])*density/6,(a[1]+4*y+b[1])*density/6]
    })
    const area = changedArea(path,brush)
    if (!area) return
    const {x0,y0,x1,y1} = area
    for (let row=y0; row<y1; row++) {
      closest.fill(65535,row*size+x0,row*size+x1)
      rgba.fill(0,row*size+x0,row*size+x1)
    }
    let run = 0
    for (let i=1; i<path.length; i++) {
      const [x,y] = path[i-1], [u,v] = path[i]
      const len = Math.hypot(u-x,v-y)
      if (!len) continue
      const dx = (u-x)/len, dy = (v-y)/len
      const left = Math.max(x0,Math.floor(Math.min(x,u)-radius))
      const top = Math.max(y0,Math.floor(Math.min(y,v)-radius))
      const right = Math.min(x1,Math.max(x,u)+radius)
      const bottom = Math.min(y1,Math.max(y,v)+radius)
      if (left>=right || top>=bottom) {
        run += len
        continue
      }
      for (let row=top;row<bottom;row++) {
        for (let col=left;col<right;col++) {
          const px = col-x, py = row-y
          const projection = px*dx+py*dy
          const along = Math.min(len,Math.max(0,projection))
          const gap = (px-dx*along)**2+(py-dy*along)**2
          const id = row*size+col
          if (gap>=radius*radius || gap>=closest[id]) continue
          // Dapple a sharp turn instead of stretching a single row into rings.
          const cap = projection===along ? 0 : Math.min(1,Math.abs(projection-along)/7)
          const offset = cap * (Math.imul(id^(id>>>8),1597334677)/2147483648)
          const normal = Math.round(Math.sqrt(gap)+offset*1.8)*(py*dx<px*dy?-1:1)
          if (Math.abs(normal)>radius) continue
          const s = Math.floor(stripLength+run+along+offset*6)%stripLength
          const ink = brush[(normal+radius)*stripLength+s]
          if (!ink) continue
          closest[id] = gap
          rgba[id] = ink
        }
      }
      run += len
    }
    water.putImageData(print,0,0,x0,y0,x1-x0,y1-y0)
  }

  // Pick up the grain of the same clay as the water. The brush and petals
  // share one footprint, with a little more bleed after the kiln.
  function brushTip(color,petal=false) {
    const key = color+'-'+petal+'-'+fired
    if (brushes.has(key)) return brushes.get(key)
    const stamp = document.createElement('canvas')
    stamp.width = stamp.height = 80
    const surface = stamp.getContext('2d')
    const image = surface.createImageData(80,80)
    if (!image) return
    const tone = glaze(color)[fired?'body':'raw']
    const rgb = tone.slice(1).match(/../g).map(hex=>parseInt(hex,16))
    const sample = clayGrain[fired?'fired':'raw']
    const {sin,cos,hypot} = Math
    for (let i=0;i<6400;i++) {
      const x = (i%80-40)/40, y = (Math.floor(i/80)-40)/40
      const grain = sample ? (sample[i*4+1]-sample[((i+411)%6400)*4+1])*.85 : sin(i*36)*7
      const hair = sin(89*y+2*x)+cos(37*y-1.7*x)+.6*sin(142*y+x)
      const wash = sin(8*y+3*x)*6+cos(9*x-4*y)*4
      const edge = hypot(x,y*(petal?1-.34*x:1))+.05*sin(y*7+x*4)+.023*cos(14*x-12*y)
      const fade = (.84-edge)*(fired?4.9:7.5)+hair*(fired ? .05 : .13)+grain*.006
      const density = Math.min(1,Math.max(0,fade))
      for (let k=0;k<3;k++) {
        image.data[4*i+k] = rgb[k]+grain+wash+hair*(fired?2:4)
      }
      image.data[4*i+3] = density*((petal?228:146)+hair*13+grain)
    }
    surface.putImageData(image,0,0)
    brushes.set(key,stamp)
    return stamp
  }

  function blossom(target,x,y,color) {
    const pigment = brushTip(color,true)
    if (!pigment) return
    const heart = brushTip(color==='#ffca45'?'#f9754c':'#ffca45',true)
    const size = (fired?1.08:1)*(.96+.1*Math.sin(x/17-y/31))
    target.save()
    target.translate(x,y)
    target.scale(size,size)
    target.rotate((x+y)*.036)
    for (let n=0;n<5;n++) {
      target.rotate(1.255+.14*Math.sin(x+n*7))
      const length = 25+3*Math.cos(y+n*12.8)
      const width = 17+3*Math.sin(n*3.6+x)
      target.drawImage(pigment,-3,-width/2,length,width)
    }
    target.drawImage(heart,-5,-4,11,10)
    target.drawImage(heart,-6,2,5,4)
    target.restore()
  }

  // A separate mask holds only the player's petals. An eraser or a brush
  // painted over them cuts the same shape out of this mask.
  const petals = document.createElement('canvas')
  petals.width = petals.height = 400
  const mask = petals.getContext('2d',{willReadFrequently:true})

  function drawSegment(stroke,i) {
    const [x,y] = stroke.points[i]
    if (stroke.tool==='flower') {
      blossom(ctx,x,y,stroke.color)
      if (!fired) blossom(mask,x,y,stroke.color)
      return
    }
    const [a,b] = stroke.points[i-1] || [x-.01,y]
    const erase = stroke.tool==='erase'
    const ink = erase ? null : brushTip(stroke.color)
    const length = Math.hypot(x-a,y-b)
    const steps = Math.ceil(length/2)
    for (const target of fired?[ctx]:[ctx,mask]) {
      target.save()
      if (erase || target===mask) target.globalCompositeOperation = 'destination-out'
      if (erase) {
        target.lineCap = 'round'
        target.lineWidth = 44
        target.beginPath()
        target.moveTo(a,b)
        target.lineTo(x,y)
        target.stroke()
      } else if (ink) {
        target.translate(a,b)
        target.rotate(Math.atan2(y-b,x-a))
        for (let j=1;j<=steps;j++) {
          const t = j/steps
          const width = (fired?12:10)+1.7*Math.sin((a+(x-a)*t)/9)+Math.cos((b+(y-b)*t)/7)
          target.drawImage(ink,length*t-4,-width/2,8,width)
        }
      }
      target.restore()
    }
  }

  function redraw() {
    ctx.clearRect(0,0,400,400)
    if (!fired) mask.clearRect(0,0,400,400)
    for (const stroke of strokes) stroke.points.forEach((_,i)=>drawSegment(stroke,i))
  }

  let river = []
  let route = null
  let tested = false
  let bridge = false
  let orchard = false
  let guide = null
  let updateStory = null
  let testing = false
  let pourFrame
  let keyDrawing = false
  const head = [22,210]
  const redBridge = [322,78]
  const pearTree = [322,322]
  // Match the three ellipses in #waypoints, in tile coordinates.
  const inside = ([x,y],[cx,cy],rx,ry) => ((x-cx)/rx)**2 + ((y-cy)/ry)**2 <= 1
  const atBridge = p => inside(p,redBridge,28,23)
  const atTree = p => inside(p,pearTree,26,24)
  const atSpring = p => inside(p,head,14,10)
  const onCourse = () => route===bank || route==='loop'

  function localPoint([x,y]) {
    const c = Math.cos(radians()), s = Math.sin(radians())
    return [200+(x-200)*c+(y-200)*s, 200-(x-200)*s+(y-200)*c]
  }

  const contact = document.createElement('canvas')
  contact.width = contact.height = 400
  const probe = contact.getContext('2d',{willReadFrequently:true})
  let wetPetals = []

  function paintMarks(target,layer) {
    target.save()
    target.translate(200,200)
    target.rotate(radians())
    target.drawImage(layer,-200,-200,400,400)
    target.restore()
  }

  // Judge the unfired painting. A stray translucent grain is not a petal.
  function checkPetals() {
    wetPetals = []
    if (!print || river.length<2 || !strokes.some(s=>s.tool==='flower')) return
    probe.clearRect(0,0,400,400)
    paintMarks(probe,petals)
    const pixels = probe.getImageData(0,0,400,400).data
    let overlap = 0
    const spots = []
    for (let i=0;i<160000;i++) {
      if (pixels[4*i+3]<90) continue
      const x = i%400, y = Math.floor(i/400)
      if ((x-200)**2+(y-200)**2>40000) continue
      const waterIndex = (density*y+1)*size + density*x+1
      if (print.data[4*waterIndex+3]<90) continue
      overlap++
      if (spots.length<4 && spots.every(p=>(x-p.x)**2+(y-p.y)**2>60**2)) spots.push({x,y})
    }
    if (overlap>=4) wetPetals = spots
  }

  function outcome() {
    checkPetals()
    if (!onCourse()) return bridge && orchard ? 'openLoop' : 'missed'
    return wetPetals.length ? route : 'dry'
  }

  function repair() {
    fired = false
    beforeInk = null
    document.body.dataset.glaze = 'raw'
    installTile(bank)
    redraw()
    tested = onCourse()
    selectTool(tested?'flower':'river')
    sync()
  }

  function installTile(next, fired=false) {
    bank = next
    const design = designs[next]
    const file = 'art/'+(fired?'fired-':'painted-')+design.number+'.webp'
    const tile = $('#tile')
    if (tile.dataset.fileName!==file) {
      // Never leave the previous bank's photo visible while the next one loads.
      tile.onload = () => { tile.hidden = false }
      tile.src = file
      tile.hidden = !fired && !tile.complete
      tile.dataset.fileName = file
    }
    alignPhoto(tile, design.number, !fired)
    tile.alt = design.tileName+(fired?' · glazed ceramic':' · painted clay before firing')
    orient()
  }

  function status() {
    return {route, tested, testing, begun:river.length>1, bridge, orchard,
      connected:onCourse(), planted:wetPetals.length>0}
  }

  function riverHint() {
    if (testing) return 'Follow the little drop.'
    if (route==='loop') return 'Now you can plant both banks.'
    if (bridge && orchard) return 'Join the white tip to the blue spring on the left.'
    if (onCourse()) return 'Add a blossom where its petals will touch the water.'
    const goal = bank==='bridge'?'upper bridge':'lower flower'
    if (river.length>1) return 'Leave the white tip inside the '+goal+' to reach it.'
    return 'Drag from the blue spring on the left into the '+goal+'.'
  }

  function announce() {
    const state = status()
    if (updateStory) updateStory(state)
    $('#turn').textContent = tested?'Edit river':'Redraw'
    $('#turn').disabled = (!state.begun && !tested) || testing
    $('#undo').disabled = !history.length || testing
    $('#undo').title = 'Undo the last drawing change'
    let hint = tool==='river' ? riverHint() : hints[tool]
    if (tested && !state.connected) hint = 'Choose Edit river to move the tip. Your blossoms will stay in place.'
    else if (state.planted && tool==='flower') hint = 'Add more blossoms if you like, or fire the tile.'
    if ($('#hint').textContent!==hint) $('#hint').textContent = hint
    surface.setAttribute('aria-label', hint+' Arrow keys move. Space starts or stops a line.')
  }

  function waterPath() {
    const points = route==='loop' ? [...river,head] : [[0,210],...river]
    if (route==='bridge' || route==='orchard') points.push(designs[route].end)
    return points
  }

  function sync() {
    const tip = river.at(-1) || head
    const points = waterPath()
    const d = 'M'+points.map(([x,y])=>Math.round(x)+' '+Math.round(y)).join('L')
    renderWater(points)
    $('#channel').setAttribute('d',d)
    $('.current').setAttribute('d',d)
    $('#tip').setAttribute('cx',tip[0])
    $('#tip').setAttribute('cy',tip[1])
    $('#guide').setAttribute('d',guide && !bridge && !orchard ? designs[bank].curve : '')
    if (tested || (onCourse() && pen===null && !keyDrawing)) checkPetals()
    else wetPetals = []
    document.body.dataset.bank = onCourse() ? route : 'none'
    document.body.dataset.water = testing?'pour':tested?'wet':onCourse()?'linked':'dry'
    for (const node of $$('.pin.upper')) node.classList.toggle('hit',(onCourse() && route==='bridge') || (bridge && orchard))
    for (const node of $$('.pin.lower')) node.classList.toggle('hit',(onCourse() && route==='orchard') || (bridge && orchard))
    announce()
  }

  function selectTool(name) {
    if (testing || pen!==null || dragging) return
    keyDrawing = false
    tool = name
    document.body.dataset.tool = name
    $$('button[data-tool]').forEach(btn=>btn.setAttribute('aria-pressed',btn.dataset.tool===name))
    cursor.hidden = true
    if (name==='river') aim = river.at(-1) || head
    announce()
  }

  function selectColor(swatch) {
    if (testing || pen!==null || dragging) return
    color = swatch.dataset.color
    $$('[data-color]').forEach(btn=>btn.setAttribute('aria-pressed',btn===swatch))
    if (tool!=='flower' && tool!=='brush') selectTool('brush')
  }

  function save() {
    history.push({bank,rotation,river:river.slice(),bridge,orchard,route,tested,count:strokes.length})
    if (history.length>48) history.shift()
    $('#undo').disabled = false
  }

  function undo() {
    if (!history.length || pen!==null || dragging || testing) return
    const before = history.pop()
    keyDrawing = false
    strokes.length = before.count
    river = before.river
    bridge = before.bridge
    orchard = before.orchard
    rotation = before.rotation
    route = before.route
    tested = before.tested
    redraw()
    installTile(before.bank)
    if (!tested) selectTool('river')
    else if (tool==='river') selectTool('brush')
    sync()
  }

  function clearRiver() {
    if (testing || pen!==null) return
    save()
    river = [head]
    aim = head
    bridge = orchard = false
    route = null
    tested = false
    selectTool('river')
    sync()
  }

  function extend(point) {
    const from = river.at(-1)
    const dx = point[0]-200, dy = point[1]-200
    const scale = Math.max(1,Math.hypot(dx,dy)/190)
    const to = [200+dx/scale,200+dy/scale]
    const length = distance(from,to)
    if (length<.01 || tested) return
    // Sample between pointer events so a quick stroke still hits a small sign.
    const steps = Math.ceil(length/4)
    for (let i=1;i<=steps;i++) {
      const p = from.map((v,k)=>v+(to[k]-v)*i/steps)
      if (!bridge && atBridge(p)) {
        bridge = true
        chime(659)
      }
      if (!orchard && atTree(p)) {
        orchard = true
        chime(392)
      }
      river.push(p)
    }
    // Passing a sign counts toward the hidden trip. A normal trip needs
    // the actual endpoint inside its sign, even if we passed it earlier.
    if (bridge && orchard) {
      if (atSpring(to) && route!=='loop') chime(784)
      route = atSpring(to)?'loop':null
    } else route = atBridge(to)?'bridge':atTree(to)?'orchard':null
    if (river.length>1400) river = river.filter((_,i)=>i%2===0 || i===river.length-1)
    sync()
  }

  function test() {
    if (tested || testing || pen!==null || dragging) return
    if (!onCourse()) {
      tested = true
      selectTool('flower')
      sync()
      return
    }
    keyDrawing = false
    testing = true
    sync()
    const path = $('#channel')
    const length = path.getTotalLength()
    const start = performance.now()
    chime(330)
    function pour(ms) {
      const fraction = preferStill.matches?1:Math.min(1,Math.max(0,(ms-start)/1800))
      const pos = path.getPointAtLength(fraction*length)
      $('#drop').setAttribute('cx',pos.x)
      $('#drop').setAttribute('cy',pos.y)
      if (fraction<1) {
        pourFrame = requestAnimationFrame(pour)
        return
      }
      pourFrame = undefined
      testing = false
      tested = true
      selectTool('flower')
      sync()
      chime(523)
    }
    pour(start)
  }

  function applyPoint(point) {
    if (tool==='river') return extend(point)
    point = localPoint(point)
    const stroke = strokes.at(-1)
    const last = stroke.points.at(-1)
    if (last && distance(point,last)<(tool==='flower'?42:1.7)) return
    stroke.points.push(point)
    drawSegment(stroke,stroke.points.length-1)
  }

  function position(e) {
    const rect = surface.getBoundingClientRect()
    return [400*(e.clientX-rect.left)/rect.width,400*(e.clientY-rect.top)/rect.height]
  }

  function orient() {
    canvas.style.transform = wash.style.transform = 'rotate('+angle()+'deg)'
  }

  function direction(event) {
    const [x,y] = position(event)
    return Math.atan2(x-200,200-y)*180/Math.PI
  }

  spin.onpointerdown = event => {
    if (testing || dragging || pen!==null || event.button!==0) return
    save()
    spin.setPointerCapture(event.pointerId)
    dragging = { id:event.pointerId, last:direction(event), moved:false }
    wash.classList.add('spinning')
  }
  spin.onpointermove = event => {
    if (dragging?.id!==event.pointerId) return
    const current = direction(event)
    const delta = (current-dragging.last+540)%360-180
    if (!dragging.moved && Math.abs(delta)<2) return
    dragging.last = current
    dragging.moved = true
    rotation += delta
    orient()
  }
  document.addEventListener('pointerup',endTurn,true)
  document.addEventListener('pointercancel',endTurn,true)
  function endTurn(event) {
    if (!dragging || dragging.id!==event.pointerId) return
    if (event.type==='pointerup') spin.onpointermove(event)
    if (event.type==='pointerup' && !dragging.moved) {
      rotation += 15
      orient()
    }
    dragging = null
    wash.classList.remove('spinning')
    sync()
  }
  function nudge(step) {
    if (pen!==null || dragging || testing) return
    save()
    rotation += step
    orient()
    sync()
  }
  spin.onclick = e => { if (e.detail===0) nudge(15) }
  spin.onkeydown = e => {
    if (!['ArrowLeft','ArrowRight'].includes(e.key)) return
    e.preventDefault()
    nudge(e.key==='ArrowLeft'?-5:5)
  }

  function begin(point) {
    if (tool==='river') {
      if (tested) {
        flash('Choose Edit river to continue your line.')
        return false
      }
      if (distance(point,river.at(-1))>44) {
        flash(river.length>1?'Pick up the white tip of your line.':'Start at the spring on the left.')
        return false
      }
    }
    $('#flash').textContent = ''
    save()
    if (tool!=='river') {
      strokes.push({tool,color,points:[]})
      applyPoint(point)
    }
    return true
  }

  function finish() {
    if (tool==='river' && history.at(-1)?.river.length===river.length) history.pop()
    if (tool==='river') aim = river.at(-1)
    pen = null
    origin = null
    keyDrawing = false
    sync()
  }

  let origin
  // Retire a gesture released outside the window before the next press.
  document.addEventListener('pointerdown',e=>{
    if (pen===e.pointerId) finish()
    if (dragging?.id===e.pointerId) endTurn(e)
  },true)
  surface.addEventListener('pointerdown',e=>{
    if (document.body.dataset.phase!=='paint' || pen!==null || dragging || testing || keyDrawing || e.button!==0) return
    cursor.hidden = true
    origin = position(e)
    if (!begin(origin)) return
    pen = e.pointerId
    surface.setPointerCapture(pen)
  })
  function continueStroke(e) {
    if (pen!==e.pointerId) return
    if (e.type==='pointermove' && e.buttons===0) return
    const at = position(e)
    // Reject an initial tap, but do accept a returning stroke at its origin.
    if (tool==='river' && origin && distance(origin,at)<=4) return
    origin = null
    applyPoint(at)
  }
  surface.addEventListener('pointermove',continueStroke)
  // Chrome can release capture at the previous location before reporting the real endpoint.
  function endStroke(e) {
    if (pen!==e.pointerId) return
    if (e.type==='pointerup') continueStroke(e)
    finish()
  }
  document.addEventListener('pointerup',endStroke,true)
  document.addEventListener('pointercancel',endStroke,true)
  surface.addEventListener('keydown',e=>{
    if (document.body.dataset.phase!=='paint' || testing || pen!==null) return
    if (e.key===' ' || e.key==='Enter') {
      e.preventDefault()
      if (e.repeat) return
      if (keyDrawing) finish()
      else if (begin(aim)) {
        keyDrawing = true
        if (tool==='flower') finish()
      }
      return
    }
    const step = e.shiftKey?16:8
    const move = {ArrowUp:[0,-step],ArrowDown:[0,step],ArrowLeft:[-step,0],ArrowRight:[step,0]}[e.key]
    if (!move) return
    e.preventDefault()
    const next = [aim[0]+move[0],aim[1]+move[1]]
    if (distance(next,[200,200])<193) aim = next
    if (keyDrawing) applyPoint(aim)
    cursor.style.left = aim[0]/4+'%'
    cursor.style.top = aim[1]/4+'%'
    cursor.hidden = false
  })
  surface.addEventListener('blur',()=>{
    if (keyDrawing || pen!==null) finish()
    cursor.hidden = true
  })

  $$('button[data-tool]').forEach(btn=>btn.onclick=()=>selectTool(btn.dataset.tool))
  $$('button[data-color]').forEach(btn=>{
    btn.style.setProperty('--paint',glaze(btn.dataset.color).raw)
    btn.onclick=()=>selectColor(btn)
  })
  $('#undo').onclick = undo
  $('#turn').onclick = () => {
    if (!tested) return clearRiver()
    if (testing || pen!==null || dragging) return
    tested = false
    selectTool('river')
    sync()
  }
  document.addEventListener('keydown',e=>{
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==='z' && document.body.dataset.phase==='paint' && !$('dialog[open]')) {
      e.preventDefault()
      undo()
    }
  })

  function start(template,handler,base) {
    reset(base)
    guide = template
    updateStory = handler
    selectTool('river')
    sync()
  }

  function reset(base='bridge') {
    if (pourFrame!==undefined) cancelAnimationFrame(pourFrame)
    pourFrame = undefined
    updateStory = null
    history = []
    strokes = []
    wetPetals = []
    fired = false
    beforeInk = null
    river = [head]
    bridge = orchard = false
    route = null
    guide = null
    pen = dragging = null
    rotation = 0
    keyDrawing = tested = testing = false
    aim = head
    selectColor($('[data-color]'))
    redraw()
    preview(base)
    surface.setAttribute('aria-label','A painted tile on the wheel')
  }

  function preview(next) {
    water.clearRect(0,0,size,size)
    rgba?.fill(0)
    previousPath = []
    document.body.dataset.glaze = 'raw'
    document.body.dataset.bank = next
    document.body.dataset.water = 'dry'
    installTile(next,false)
    for (const line of $$('#channel,.current')) line.setAttribute('d',designs[next].curve)
  }

  // Only the pigment turns with the plate. Its water stays aligned with the two banks.
  function paintForeground(target) {
    paintRiver(target)
    paintMarks(target,canvas)
  }

  function impression() {
    const layer = document.createElement('canvas')
    layer.width = layer.height = 1200
    layer.setAttribute('aria-hidden','true')
    const ink = layer.getContext('2d')
    ink.scale(3,3)
    paintForeground(ink)
    return layer
  }

  function fire() {
    if (fired) return
    beforeInk = impression()
    fired = true
    installTile(bank,true)
    redraw()
    renderWater(waterPath())
    document.body.dataset.glaze = 'fired'
  }

  function proofInk(side) {
    return side==='before' && beforeInk ? beforeInk : impression()
  }

  loadGlaze('raw')
  loadGlaze('fired')
  return {start,reset,clearRiver,test,status,angle,paintForeground,fire,marks:()=>wetPetals,proofInk,repair,outcome,
    tile:()=>designs[bank], route:()=>route, canFire:()=>!fired && !testing && pen===null && !dragging && !keyDrawing}
})()

function compareTile(target, before, after, angle=0, includeMarks=false) {
  const panel = document.createElement('div')
  panel.className = 'compare'
  for (const [url,side] of [[after,'after'],[before,'before']]) {
    const img = new Image()
    img.alt = side==='before'?'Underglaze before firing':'Glazed tile after firing'
    img.src = 'art/'+url+'.webp'
    const layer = document.createElement('div')
    layer.className = side
    alignPhoto(img, after==='lily'?'lily':after.slice(-2), side==='before', angle)
    layer.append(img)
    if (includeMarks) layer.append(Studio.proofInk(side))
    panel.append(layer)
  }
  const handle = document.createElement('div')
  handle.className = 'slider-line'
  const slider = document.createElement('input')
  slider.type = 'range'
  slider.value = 50
  slider.setAttribute('aria-label','Compare before and after firing')
  slider.oninput = () => {
    panel.style.setProperty('--split',slider.value+'%')
    if (includeMarks) handle.hidden = slider.value==='0' || slider.value==='100'
    slider.setAttribute('aria-valuetext',slider.value+'% before firing')
  }
  slider.oninput()
  const legend = document.createElement('div')
  legend.className = 'legend'
  for (const [label,position] of [['Before firing',100],['After firing',0]]) {
    const item = document.createElement(includeMarks?'button':'span')
    item.textContent = label
    if (includeMarks) {
      item.type = 'button'
      item.onclick = () => {
        slider.value = Number(slider.value)===position ? 50 : position
        slider.oninput()
      }
    }
    legend.append(item)
  }
  panel.append(handle,slider)
  $(target).replaceChildren(panel,legend)
}
