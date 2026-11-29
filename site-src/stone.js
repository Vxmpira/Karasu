/* From the BlackCrown site system (blackcrownvxj.com, assets/stone.js), with two Karasu variants added.
   The ground every BlackCrown page stands on: polished black marble with a
   fine gold inlay, and ink moving slowly across it.

   One small WebGL shader on a fixed canvas. The stone scrolls with the page
   at a fraction of its speed and the ink at a smaller fraction, so the page
   reads as three layers deep. A pulse of light travels along the veins, the
   pointer stirs the ink and leaves a soft reflection on the polish, and each
   section can ask the ink to gather on its left or right.

   Each page picks a variant with <body data-stone="...">:
     home    gold veins, pink ink
     wire    Korvus: silver veins that carry fast pulses, like a newswire
     strata  LodeStone: the veins run level, like session levels in rock
     vault   Crown: gold veins, violet ink, slow and contained
     floor   Eclipse-X: several small blooms of two inks meeting
     quiet   support, proof and legal: the stone, with almost no ink

   If WebGL is missing, the CSS gradients on .stone stay as the backdrop.
   With reduced motion the frame is drawn once and held. */
(function () {
  'use strict';
  var root = document.querySelector('.stone');
  if (!root) return;
  var cv = root.querySelector('canvas');
  /* data-stone-hold draws one frame and keeps it, for pages where the data should be the only thing moving */
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.body.hasAttribute('data-stone-hold');
  /* Karasu: phones and tablets get no canvas at all. A fixed WebGL layer under a scrolling page is where the strips, jumps and
     dropped frames came from on touch browsers. The page's own CSS backdrop stands in (see .stone and the 920px rules). */
  if (window.matchMedia('(max-width: 920px)').matches || window.matchMedia('(pointer: coarse)').matches) return;

  var PINK = [1, 0.176, 0.584], GOLD = [0.91, 0.78, 0.5], CYAN = [0.286, 0.843, 1], VIOLET = [0.545, 0.361, 1];
  var PRESET = {
    home:   { ink: PINK, ink2: [0.62, 0.12, 0.66], vein: GOLD, amt: 1.0, strata: 0, pulse: 1, drops: 0 },
    wire:   { ink: [1, 0.13, 0.4], ink2: [0.85, 0.1, 0.2], vein: [0.86, 0.84, 0.92], amt: 0.85, strata: 0, pulse: 2.4, drops: 0, seed: 1 },
    strata: { ink: CYAN, ink2: [0.16, 0.42, 0.95], vein: GOLD, amt: 0.6, strata: 1, pulse: 0.8, drops: 0, seed: 2 },
    vault:  { ink: VIOLET, ink2: PINK, vein: GOLD, amt: 0.85, strata: 0, pulse: 0.6, drops: 0, seed: 3 },
    floor:  { ink: [1, 0.435, 0.714], ink2: CYAN, vein: GOLD, amt: 0.9, strata: 0, pulse: 1.2, drops: 1, seed: 4 },
    quiet:  { ink: PINK, ink2: VIOLET, vein: GOLD, amt: 0.2, strata: 0, pulse: 0.7, drops: 0, seed: 5 },
    /* Karasu: gold veins like sea lanes, pink ink meeting a deep-water blue */
    tide:   { ink: PINK, ink2: [0.1, 0.42, 0.72], vein: GOLD, amt: 0.62, veins: 0.5, strata: 0, pulse: 1.1, drops: 0, seed: 6 },
    /* Karasu inner pages: forms, account, legal. Almost no line work, so nothing runs through the text. */
    hush:   { ink: PINK, ink2: [0.1, 0.42, 0.72], vein: GOLD, amt: 0.2, veins: 0.22, strata: 0, pulse: 0.6, drops: 0, seed: 6 },
    /* Karasu terminal: the same stone held still and quiet under the data */
    chart:  { ink: [0.1, 0.42, 0.72], ink2: PINK, vein: GOLD, amt: 0.26, veins: 0, strata: 0, pulse: 0.6, drops: 0, seed: 6 }
  };
  var P = PRESET[document.body.getAttribute('data-stone')] || PRESET.home;

  var gl = null;
  try { gl = cv.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power', preserveDrawingBuffer: reduce });   /* a frame drawn once must survive being re-shown */ } catch (e) {}
  if (!gl) return;

  var FRAG = [
    'precision highp float;',
    'uniform vec2 R; uniform vec2 M; uniform float T,S,AMT,STRATA,PULSE,REVEAL,SIDE,DROPS,SEED,VS;',
    'uniform vec3 INK,INK2,VEIN;',
    'float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }',
    'float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1.,0.)),f.x), mix(h21(i+vec2(0.,1.)),h21(i+vec2(1.,1.)),f.x), f.y); }',
    'float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<5;i++){ s+=a*n2(p); p=p*2.03+vec2(17.1,9.2); a*=.5; } return s; }',
    'float fb3(vec2 p){ float a=.5, s=0.; for(int i=0;i<3;i++){ s+=a*n2(p); p=p*2.03+vec2(17.1,9.2); a*=.5; } return s/.875; }',
    'float sm(vec2 p){ return n2(p)*.62+n2(p*2.1+7.3)*.28+n2(p*4.3+3.1)*.10; }',
    'void main(){',
    '  vec2 uv=(gl_FragCoord.xy-.5*R)/R.y; float asp=R.x/R.y; vec2 m=(M-.5)*vec2(asp,1.);',
    /* the stone */
    '  vec2 p=uv*1.15+vec2(3.1+SEED*7.3,1.7+SEED*3.9-S*.42);',
    '  float w=sm(p*.85), w2=sm(p*1.3+vec2(9.,4.));',
    '  float ph=mix((p.x*.9+p.y*.55)*1.6+w*5.6, p.y*9.5+w*.9+.22*sin(p.x*.7), STRATA);',
    '  float v=abs(sin(ph)); float vein=pow(1.-v,70.), halo=pow(1.-v,7.);',
    '  float ph2=mix((p.y*1.25-p.x*.7)*2.2+w2*6.2, p.y*19.+w2*1.2, STRATA);',
    '  float hair=pow(1.-abs(sin(ph2)),150.);',
    '  float faint=pow(1.-abs(sin((p.x*.4-p.y*1.1)*3.1+sm(p*2.2+20.)*7.)),40.)*(1.-STRATA);',
    '  float cloud=fbm(p*2.4+w*1.5);',
    '  float trace=smoothstep(0.,.35,REVEAL*1.5-w);',
    '  vein*=trace*VS; hair*=trace*VS; faint*=VS; halo*=VS;',
    '  vec3 c=vec3(.017,.015,.021)+vec3(.05,.046,.058)*smoothstep(.35,.85,cloud)+vec3(.035,.032,.04)*halo*.6+vec3(.085,.08,.095)*faint*.5;',
    /* the ink, a thinner layer that drifts on its own */
    '  float t=T*.04; vec2 q=uv*1.3+vec2(SEED*4.1,-S*.2);',
    '  float pull=exp(-3.5*dot(uv-m,uv-m)); q+=.8*pull*vec2(-(uv.y-m.y),uv.x-m.x);',
    '  vec2 a=vec2(fb3(q+vec2(0.,t)), fb3(q+vec2(5.2,1.3-t)));',
    '  vec2 b=vec2(fb3(q+3.2*a+vec2(1.7,9.2)+t*1.3), fb3(q+3.2*a+vec2(8.3,2.8)-t));',
    '  float f=fbm(q+3.4*b);',
    '  float xw=uv.x/asp*2.;',
    '  float place=smoothstep(-.85,.8, xw*SIDE*1.15-uv.y*.3+.15)*(1.-.55*(1.-abs(SIDE)));',
    '  if(DROPS>.5){ float d=0.; for(int i=0;i<4;i++){ float fi=float(i); vec2 ctr=vec2(sin(fi*2.4+T*.05+S*.6)*asp*.42, cos(fi*1.7+T*.04-S*.5)*.38); d=max(d, exp(-5.5*dot(uv-ctr,uv-ctr))); } place=mix(place*.35, 1., d); }',
    '  float dens=smoothstep(.36,.86,f)*(.22+.95*place)*AMT*REVEAL;',
    '  float fil=pow(clamp(1.-abs(f-.58)*7.,0.,1.),3.)*place*AMT*REVEAL;',
    '  vec3 ink=mix(INK,INK2,smoothstep(.3,.9,b.x));',
    /* gold inlay: a pulse of light runs along it, and it shines through the ink */
    '  float run=.5+.5*sin(w*11.+p.x*1.2-T*.5*PULSE), run2=.5+.5*sin(w2*9.-T*.38*PULSE+2.);',
    '  float g1=pow(run,5.), g2=pow(run2,6.);',
    '  c+= VEIN*vein*(.24+.2*cloud) + mix(VEIN,ink,.5)*vein*g1*.55 + ink*halo*g1*.035 + VEIN*hair*.18 + mix(VEIN,ink,.6)*hair*g2*.45;',
    '  c=mix(c, ink*.24, dens*.82);',
    '  c+= ink*pow(dens,2.6)*.5 + mix(ink,vec3(1.),.4)*fil*.28 + VEIN*vein*dens*.8;',
    /* the polish catches the pointer */
    '  float sp=exp(-4.5*dot(uv-m,uv-m)); c+= vec3(.075,.068,.085)*sp*(.55+.45*cloud) + VEIN*vein*sp*.4;',
    '  c+= (h21(gl_FragCoord.xy+fract(T)*91.7)-.5)*.03;',
    '  vec2 e=gl_FragCoord.xy/R; c*= .6+.4*pow(16.*e.x*e.y*(1.-e.x)*(1.-e.y), .2);',
    '  gl_FragColor=vec4(max(c,0.),1.);',
    '}'
  ].join('\n');

  function sh(type, src) {
    var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
  }
  var vs = sh(gl.VERTEX_SHADER, 'attribute vec2 a; void main(){ gl_Position=vec4(a,0.,1.); }');
  var fs = sh(gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) return;
  var prog = gl.createProgram(); gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.bindAttribLocation(prog, 0, 'a'); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
  gl.useProgram(prog);
  var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  var U = {};
  ['R', 'M', 'T', 'S', 'AMT', 'STRATA', 'PULSE', 'REVEAL', 'SIDE', 'DROPS', 'SEED', 'VS', 'INK', 'INK2', 'VEIN'].forEach(function (k) { U[k] = gl.getUniformLocation(prog, k); });
  gl.uniform3fv(U.INK, P.ink); gl.uniform3fv(U.INK2, P.ink2); gl.uniform3fv(U.VEIN, P.vein);
  gl.uniform1f(U.STRATA, P.strata); gl.uniform1f(U.PULSE, P.pulse); gl.uniform1f(U.DROPS, P.drops); gl.uniform1f(U.SEED, P.seed || 0); gl.uniform1f(U.VS, P.veins === undefined ? 1 : P.veins);

  /* ---- size: soft by nature, so it renders below screen resolution and steps down if the machine struggles ---- */
  var scale = (window.devicePixelRatio || 1) > 1.25 ? 0.8 : 1, W = 0, H = 0;
  function size() {
    var d = Math.min(window.devicePixelRatio || 1, 1.5) * scale;
    /* sized from its own box (the tallest the window gets), not the window, so a sliding browser bar never leaves a gap */
    var w = Math.max(2, Math.round((root.clientWidth || window.innerWidth) * d)), h = Math.max(2, Math.round((root.clientHeight || window.innerHeight) * d));
    if (w !== W || h !== H) { W = w; H = h; cv.width = w; cv.height = h; gl.viewport(0, 0, w, h); }
  }

  /* ---- what the page tells the stone ---- */
  var mouse = [0.72, 0.6], target = [0.72, 0.6];
  var side = 1, sideTo = 1, amt = P.amt, amtTo = P.amt, reveal = reduce ? 1 : 0;
  var zones = [];
  function readZones() {
    zones = Array.prototype.map.call(document.querySelectorAll('[data-ink]'), function (el) {
      var b = el.getBoundingClientRect();
      return { top: b.top + window.scrollY, bottom: b.bottom + window.scrollY, v: el.getAttribute('data-ink') };
    });
  }
  function zone() {
    var mid = window.scrollY + window.innerHeight * 0.5, z = null;
    for (var i = 0; i < zones.length; i++) if (mid >= zones[i].top && mid < zones[i].bottom) z = zones[i];
    var v = z ? z.v : 'right';
    sideTo = v === 'left' ? -1 : v === 'center' || v === 'calm' ? 0 : 1;
    amtTo = v === 'calm' ? P.amt * 0.35 : P.amt;
  }
  window.addEventListener('pointermove', function (e) {
    target = [e.clientX / window.innerWidth, 1 - e.clientY / window.innerHeight];
  }, { passive: true });
  var lastW = window.innerWidth, lastH = window.innerHeight;
  window.addEventListener('resize', function () {
    /* a phone's browser bar changes the height by a little and often: that is not a new layout */
    if (window.innerWidth === lastW && Math.abs(window.innerHeight - lastH) < 200) return;
    lastW = window.innerWidth; lastH = window.innerHeight; size(); readZones(); if (reduce) draw(0);
  });
  window.addEventListener('load', function () { readZones(); });
  if (window.ResizeObserver) new ResizeObserver(function () { readZones(); }).observe(document.body);

  var t0 = performance.now(), last = 0, slow = 0, shown = !document.hidden;
  document.addEventListener('visibilitychange', function () { shown = !document.hidden; if (shown && !reduce) requestAnimationFrame(loop); });

  function draw(ms) {
    size();
    gl.uniform2f(U.R, W, H);
    gl.uniform2f(U.M, mouse[0], mouse[1]);
    gl.uniform1f(U.T, reduce ? 14 : (ms - t0) / 1000 + 20);
    gl.uniform1f(U.S, 0);                          /* Karasu: the stone stays put while the page scrolls over it */
    gl.uniform1f(U.AMT, amt); gl.uniform1f(U.SIDE, side); gl.uniform1f(U.REVEAL, reveal);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function loop(ms) {
    if (!shown) return;
    requestAnimationFrame(loop);
    if (ms - last < 30) return;                    /* about 30 frames a second is plenty for something this slow */
    var dt = ms - last; last = ms;
    zone();
    mouse[0] += (target[0] - mouse[0]) * 0.05; mouse[1] += (target[1] - mouse[1]) * 0.05;
    side += (sideTo - side) * 0.03; amt += (amtTo - amt) * 0.04;
    if (reveal < 1) reveal = Math.min(1, (ms - t0) / 2600);          /* the veins trace in and the ink arrives over the first few seconds */
    draw(ms);
    if (dt > 60 && dt < 400) { if (++slow > 24 && scale > 0.42) { scale *= 0.8; slow = 0; W = 0; } } else if (slow > 0) slow--;
  }
  root.classList.add('live');
  readZones(); zone(); side = sideTo; amt = amtTo;
  if (reduce) { draw(0); document.addEventListener('visibilitychange', function () { if (!document.hidden) draw(0); }); }
  else requestAnimationFrame(loop);
})();
