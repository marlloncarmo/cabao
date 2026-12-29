'use strict';
// Onde está a turma. Fica toda neste arquivo, que só carrega quando alguém toca no sol da capa:
// se der errado aqui, os lançamentos e a sincronização seguem iguais.
// Ninguém aparece sem tocar em "Mostrar onde estou". O banco guarda só a última posição e apaga em 4 horas.
{
const K = self.Cabao, $ = (i) => document.getElementById(i), F = $('folha'), { esc, svg } = K;
const R = Math.PI / 180, MEMO = 'cabao-onde', CASA = () => 'cabao-casa:' + K.codigo();
const disco = (f) => { try { return f(localStorage); } catch { return null; } };
const D_CASA = '<path d="M3 11.5 12 4l9 7.5M5.5 10v10h13V10M10 20v-6h4v6"/>', D_MIRA = '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z"/>';

// ---------- contas no mapa ----------
const dist = (a, b) => { const p = (b.lat - a.lat) * R, l = (b.lon - a.lon) * R, h = Math.sin(p / 2) ** 2 + Math.cos(a.lat * R) * Math.cos(b.lat * R) * Math.sin(l / 2) ** 2; return 12742000 * Math.asin(Math.min(1, Math.sqrt(h))); };
const rumo = (a, b) => { const l = (b.lon - a.lon) * R, y = Math.sin(l) * Math.cos(b.lat * R), x = Math.cos(a.lat * R) * Math.sin(b.lat * R) - Math.sin(a.lat * R) * Math.cos(b.lat * R) * Math.cos(l); return (Math.atan2(y, x) / R + 360) % 360; };
const norm = (a) => ((((a + 180) % 360) + 360) % 360) - 180;
const mundo = (p) => { const s = Math.sin(Math.max(-85, Math.min(85, p.lat)) * R); return { x: (p.lon + 180) / 360, y: 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI) }; };
const metros = (d) => (d < 30 ? Math.max(1, Math.round(d)) + ' m' : d < 995 ? Math.round(d / 5) * 5 + ' m' : (d / 1000).toLocaleString('pt-BR', { maximumFractionDigits: d < 9950 ? 1 : 0 }) + ' km');
const idade = (s) => (s < 90 ? 'agora' : s < 3600 ? `há ${Math.round(s / 60)} min` : `há ${Math.floor(s / 3600)} h${Math.floor((s % 3600) / 60) ? ' ' + Math.floor((s % 3600) / 60) + ' min' : ''}`);
const PONTOS = ['norte', 'nordeste', 'leste', 'sudeste', 'sul', 'sudoeste', 'oeste', 'noroeste'];

// ---------- estado ----------
let casa = null, gente = [], chegou = 0, falha = '';            // o que veio do banco
let eu = null, vigia = null, erroGps = '', querGps = false;      // a posição deste celular
let partilha = null, esperandoGps = false, mandou = 0, ultima = null, tentativa = 0; // este celular está aparecendo para a turma
let pararDe = [];                                                // paradas que o banco ainda não confirmou
let tela = 'mapa', alvo = '', recado = '', desfaz = null, recadoAte = 0;
const aberta = () => F.open && !!$('o-raiz');
const segundos = (g) => g.s + Math.max(0, (Date.now() - chegou) / 1000);
const meu = () => gente.find((g) => g.p === K.souEu());
const outros = () => gente.filter((g) => g.p !== K.souEu() && K.tem(g.p));
function lembrar() { disco((l) => (partilha || pararDe.length ? l.setItem(MEMO, JSON.stringify({ partilha, pararDe })) : l.removeItem(MEMO))); }
function diz(t, volta) { recado = t; desfaz = volta || null; recadoAte = Date.now() + (volta ? 20000 : 7000); pinta(); }

// ---------- banco ----------
let fila = Promise.resolve(), ocupado = 0;
function pede(acao, dados = {}, codigo = K.codigo()) {
  ocupado++;
  const vez = fila.then(async () => {
    const ab = new AbortController(), t = setTimeout(() => ab.abort(), 12000);
    try {
      const r = await fetch(K.servidor.url.replace(/sincronizar$/, 'onde'), { method: 'POST', cache: 'no-store', signal: ab.signal, headers: { apikey: K.servidor.chave, 'content-type': 'application/json' }, body: JSON.stringify({ codigo, acao, dados }) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !Array.isArray(j?.gente)) return { erro: r.status === 400 && j?.message ? j.message : 'servidor' };
      if (codigo === K.codigo()) { casa = j.casa; gente = j.gente; chegou = Date.now(); falha = ''; if (casa) disco((l) => l.setItem(CASA(), JSON.stringify(casa))); }
      return { ok: true };
    } catch { return { erro: 'rede' }; } finally { clearTimeout(t); }
  }).then((r) => { ocupado--; if (r.erro === 'rede' || r.erro === 'servidor') falha = r.erro; return r; });
  fila = vez; return vez;
}
const carga = () => ({ p: K.souEu(), lat: eu.lat, lon: eu.lon, m: Math.round(eu.m), s: Math.round((Date.now() - eu.t) / 1000) });
function caiu() { if (!partilha || meu()) return; partilha = null; lembrar(); K.desenhar(); diz('Você saiu do mapa: passaram as 4 horas ou alguém parou por outro aparelho.'); }
async function mandar(acao) {
  const quem = K.souEu(), foi = eu, vez = tentativa; mandou = Date.now(); const r = await pede(acao, carga()); if (vez !== tentativa) return pinta(); // desistiu no meio
  if (r.ok) {
    ultima = foi;
    if (acao === 'comecar') { partilha = { c: K.codigo(), p: quem }; esperandoGps = false; lembrar(); K.desenhar(); }
    else caiu();
  } else if (acao === 'comecar') { esperandoGps = false; diz(r.erro === 'pessoa_invalida' ? 'Seu nome ainda não chegou ao banco. Espere uns segundos e tente de novo.' : 'Não consegui te colocar no mapa. Confira a internet e tente de novo.'); }
  pinta();
}
async function parar() {
  tentativa++; esperandoGps = false; const alvoP = partilha || { c: K.codigo(), p: K.souEu() }; partilha = null; pararDe = [...pararDe.filter((x) => x.c !== alvoP.c || x.p !== alvoP.p), alvoP];
  if (alvoP.c === K.codigo()) gente = gente.filter((g) => g.p !== alvoP.p); lembrar(); K.desenhar(); pinta();
  await confirmaParadas(); if (!pararDe.length) diz('Pronto, você saiu do mapa.'); ajustaGps();
}
async function confirmaParadas() { for (const x of [...pararDe]) { const r = await pede('parar', { p: x.p }, x.c); if (r.ok || r.erro === 'codigo_invalido') { pararDe = pararDe.filter((y) => y !== x); lembrar(); } } pinta(); }

// ---------- GPS deste celular ----------
function ligaGps() {
  querGps = true; if (vigia !== null) return; erroGps = '';
  if (!navigator.geolocation) { erroGps = 'sem'; esperandoGps = false; return pinta(); }
  vigia = navigator.geolocation.watchPosition(achou, naoAchou, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }); pinta();
}
function achou(p) {
  const c = p.coords; if (!Number.isFinite(c.latitude) || !Number.isFinite(c.longitude)) return; erroGps = '';
  eu = { lat: c.latitude, lon: c.longitude, m: Number.isFinite(c.accuracy) ? c.accuracy : 0, t: Date.now() };
  if (c.speed > 0.8 && Number.isFinite(c.heading)) andando = { h: c.heading, t: Date.now() };
  if (esperandoGps && !ocupadoComecar) { ocupadoComecar = true; mandar('comecar').finally(() => { ocupadoComecar = false; }); } pinta();
}
let ocupadoComecar = false;
function naoAchou(e) {
  if (e.code === 1) { erroGps = 'negado'; esperandoGps = false; desligaGps(); querGps = false; } else if (!eu || Date.now() - eu.t > 60000) erroGps = e.code === 2 ? 'fora' : 'demora'; pinta();
}
function desligaGps() { if (vigia !== null) navigator.geolocation.clearWatch(vigia); vigia = null; }
// Liga só enquanto serve: aparecendo para a turma, ou com esta tela aberta depois de um toque da pessoa.
function ajustaGps() {
  if (!aberta()) querGps = false; const precisa = !document.hidden && (partilha || esperandoGps || (querGps && aberta()));
  if (!precisa) desligaGps(); else if (vigia === null && erroGps !== 'negado' && erroGps !== 'sem') ligaGps();
}
const iphone = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const textoGps = () => ({
  negado: 'O celular não deixou o app ver onde você está. ' + (iphone ? 'No iPhone, abra Ajustes, Privacidade e Segurança, Serviços de Localização, toque no seu navegador e escolha Durante o Uso.' : 'Toque no ícone ao lado do endereço da página, abra Permissões e libere a Localização. Confira também se a localização do celular está ligada.') + ' Depois volte aqui e tente de novo.',
  sem: 'Este navegador não informa a localização. Abra o link da turma no Chrome ou no Safari.',
  fora: 'O GPS não respondeu. Veja se a localização do celular está ligada. Em lugar fechado, chegue perto de uma janela.',
  demora: 'O GPS está demorando. Continuo tentando. A céu aberto é mais rápido.',
})[erroGps] || '';

// ---------- relógio ----------
let relogio = null;
function acorda() { if (!relogio) relogio = setInterval(bate, 3000); bate(); }
async function bate() {
  try {
    if (!aberta() && !partilha && !pararDe.length && !esperandoGps) { clearInterval(relogio); relogio = null; desligaGps(); largaBussola(); return; }
    ajustaGps(); if (document.hidden || ocupado) return;
    if (partilha && (partilha.p !== K.souEu() || partilha.c !== K.codigo())) return void (await parar()); // trocou de pessoa neste celular
    const agora = Date.now();
    if (vigia !== null && eu && agora - eu.t > 40000) navigator.geolocation.getCurrentPosition(achou, () => {}, { enableHighAccuracy: true, maximumAge: 20000, timeout: 15000 }); // celular parado não avisa sozinho
    if (pararDe.length) await confirmaParadas();
    else if (partilha && eu && agora - eu.t < 60000 && agora - mandou > 8000 && (agora - mandou > 30000 || !ultima || dist(ultima, eu) > 8)) await mandar('aqui');
    else if (aberta() && agora - chegou > 9000) { const r = await pede('ver'); if (r.ok) caiu(); pinta(); } else if (aberta()) pinta();
  } catch (e) { console.warn('onde', e); }
}

// ---------- bússola ----------
let ouvindo = '', agulha = null, desde = 0, andando = null;
function gira(e) {
  let h = null; if (Number.isFinite(e.webkitCompassHeading)) { if (e.webkitCompassAccuracy < 0) return; h = e.webkitCompassHeading; } else if ((e.absolute || e.type === 'deviceorientationabsolute') && Number.isFinite(e.alpha)) h = 360 - e.alpha;
  if (h === null) return; h += (screen.orientation?.angle ?? self.orientation ?? 0) + (casa?.desvio || 0); // a bússola aponta para o norte magnético; desvio leva ao norte do mapa
  agulha = { h: agulha ? agulha.h + norm(h - agulha.h) * 0.25 : h, t: Date.now() }; if (tela === 'seta' && aberta()) seta();
}
function pegaBussola() { // no iPhone a permissão só pode ser pedida no toque
  desde = Date.now(); if (ouvindo) return; const liga = () => { ouvindo = 'ondeviceorientationabsolute' in self ? 'deviceorientationabsolute' : 'deviceorientation'; addEventListener(ouvindo, gira); };
  const O = self.DeviceOrientationEvent; if (!O) return; if (typeof O.requestPermission === 'function') { try { O.requestPermission().then((r) => { desde = Date.now(); if (r === 'granted') liga(); }).catch(() => {}); } catch { /* sem bússola */ } } else liga();
}
function largaBussola() { if (ouvindo) removeEventListener(ouvindo, gira); ouvindo = ''; agulha = null; }
const direcao = () => (agulha && Date.now() - agulha.t < 4000 ? agulha.h : andando && Date.now() - andando.t < 6000 ? andando.h : null);

// ---------- mapa ----------
let v = null, mexeu = false, azulejos = new Map(), ruas = 0, semRuas = 0;
const caixa = () => { const m = $('o-mapa'); return { w: m?.clientWidth || 360, h: m?.clientHeight || 320 }; };
const pontos = () => [...(casa ? [{ ...casa, k: 'casa' }] : []), ...outros().map((g) => ({ ...g, k: g.p })), ...(eu ? [{ ...eu, k: 'eu' }] : meu() ? [{ ...meu(), k: 'eu' }] : [])];
const naTela = (p) => { const { w, h } = caixa(), n = 256 * 2 ** v.z, q = mundo(p); return { x: (q.x - v.x) * n + w / 2, y: (q.y - v.y) * n + h / 2 }; };
function enquadra() {
  const c = casa || eu, P = pontos().filter((p) => !c || dist(c, p) < 60000), { w, h } = caixa(); if (!P.length) return;
  const q = P.map(mundo), x0 = Math.min(...q.map((p) => p.x)), x1 = Math.max(...q.map((p) => p.x)), y0 = Math.min(...q.map((p) => p.y)), y1 = Math.max(...q.map((p) => p.y));
  let z = 17; while (z > 3 && ((x1 - x0) * 256 * 2 ** z > w - 90 || (y1 - y0) * 256 * 2 ** z > h - 110)) z--; v = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z };
}
function mapa() {
  const el = $('o-mapa'); if (!el) return; const { w, h } = caixa();
  if (!v || !mexeu && pontos().some((p) => { const q = naTela(p); return dist(casa || eu || p, p) < 60000 && (q.x < 25 || q.y < 40 || q.x > w - 25 || q.y > h - 20); })) enquadra();
  if (!v) { $('o-pinos').innerHTML = ''; return; }
  const n = 2 ** v.z, ox = v.x * n * 256 - w / 2, oy = v.y * n * 256 - h / 2, usa = new Set(), chao = $('o-chao');
  for (let x = Math.floor(ox / 256); x * 256 < ox + w; x++) for (let y = Math.floor(oy / 256); y * 256 < oy + h; y++) {
    if (y < 0 || y >= n) continue; const k = `${v.z}/${((x % n) + n) % n}/${y}`, id = k + ':' + x; usa.add(id); let i = azulejos.get(id);
    if (!i) { i = new Image(256, 256); i.alt = ''; i.draggable = false; i.referrerPolicy = 'strict-origin-when-cross-origin'; i.onload = () => { ruas++; i.style.opacity = 1; semRua(); }; i.onerror = () => { semRuas++; semRua(); }; i.src = `https://tile.openstreetmap.org/${k}.png`; azulejos.set(id, i); chao.append(i); }
    i.style.transform = `translate(${Math.round(x * 256 - ox)}px,${Math.round(y * 256 - oy)}px)`;
  }
  for (const [id, i] of azulejos) if (!usa.has(id)) { i.remove(); azulejos.delete(id); }
  // Quem está junto vira um grupinho só, para um rosto não tapar o outro.
  const grupos = []; for (const g of outros()) { const q = naTela(g), j = grupos.find((a) => Math.hypot(a.x - q.x, a.y - q.y) < 40); if (j) j.l.push(g); else grupos.push({ ...q, l: [g] }); }
  let s = ''; const at = (q) => `style="left:${q.x.toFixed(1)}px;top:${q.y.toFixed(1)}px"`, c = casa && naTela(casa);
  if (eu || meu()) { const e = eu || meu(), q = naTela(e), raio = Math.min(400, e.m / (40075016 * Math.cos(e.lat * R) / (256 * n))); if (raio > 14) s += `<i class="o-raio" ${at(q).slice(0, -1)};width:${(raio * 2).toFixed(0)}px;height:${(raio * 2).toFixed(0)}px"></i>`; s += `<i class="o-eu" ${at(q)} role="img" aria-label="Você"></i>`; }
  if (c) s += `<button class="o-casa" ${at(c)} data-o="ir" data-p="casa" aria-label="Casa">${svg(D_CASA)}</button>`;
  for (const g of grupos) { const perto = c && Math.hypot(c.x - g.x, c.y - g.y) < 44, q = perto ? { x: c.x, y: c.y - 44 } : g, um = g.l.length === 1; s += `<button class="o-gente${segundos(g.l[0]) > 900 && um ? ' velho' : ''}" ${at(q)} data-o="${um ? 'ir' : 'perto'}" data-p="${esc(g.l[0].p)}" aria-label="${esc(g.l.map((a) => K.nome(a.p)).join(', '))}">${g.l.slice(0, 4).map((a) => K.rosto(a.p)).join('')}${g.l.length > 4 ? `<b>+${g.l.length - 4}</b>` : ''}${um ? `<span>${esc(K.nome(g.l[0].p))}</span>` : ''}</button>`; }
  poe('o-pinos', s);
}
function semRua() { const a = $('o-semrua'); if (a) a.hidden = ruas > 0 || semRuas < 2; }
function aproxima(k, em) { if (!v) return; const z = Math.max(3, Math.min(19, v.z + k)); if (z === v.z) return; mexeu = true; const { w, h } = caixa(), dx = em ? em.x - w / 2 : 0, dy = em ? em.y - h / 2 : 0, a = 256 * 2 ** v.z, b = 256 * 2 ** z; v = { x: v.x + dx / a - dx / b, y: v.y + dy / a - dy / b, z }; mapa(); }
function dedos(el) {
  const P = new Map(); let toque = null, andou = 0, abre = 0; const local = (e) => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const vao = () => { const [a, b] = [...P.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  el.addEventListener('pointerdown', (e) => { if (!P.size) { toque = e.target; andou = 0; } P.set(e.pointerId, local(e)); if (P.size === 2) { abre = vao(); andou = 99; } });
  el.addEventListener('pointermove', (e) => {
    const a = P.get(e.pointerId); if (!a || !v) return; const b = local(e), n = 256 * 2 ** v.z; andou += Math.hypot(b.x - a.x, b.y - a.y); P.set(e.pointerId, b); if (andou < 8) return; mexeu = true; try { el.setPointerCapture(e.pointerId); } catch { /* já soltou */ }
    v.x -= (b.x - a.x) / n / P.size; v.y = Math.max(0, Math.min(1, v.y - (b.y - a.y) / n / P.size));
    if (P.size === 2) { const d = vao(), [p, q] = [...P.values()], k = d > abre * 1.5 ? 1 : d < abre / 1.5 ? -1 : 0; if (k) { abre = d; return aproxima(k, { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }); } } mapa();
  });
  const fim = (e) => { if (!P.delete(e.pointerId) || e.type !== 'pointerup' || P.size || andou >= 8) return; const b = toque?.closest?.('#o-pinos [data-o]'); if (b) faz(b); };
  for (const t of ['pointerup', 'pointercancel']) el.addEventListener(t, fim);
  el.addEventListener('wheel', (e) => { e.preventDefault(); if (Math.abs(e.deltaY) > 3) aproxima(e.deltaY < 0 ? 1 : -1, local(e)); }, { passive: false });
}

// ---------- telas ----------
// Troca só o que mudou: um botão refeito no meio do toque perderia o toque.
function igualar(a, b) {
  if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName || a.childNodes.length !== b.childNodes.length) return a.replaceWith(b);
  if (a.nodeType === 3) { if (a.data !== b.data) a.data = b.data; return; }
  for (const x of [...a.attributes]) if (!b.hasAttribute(x.name)) a.removeAttribute(x.name); for (const x of b.attributes) if (a.getAttribute(x.name) !== x.value) a.setAttribute(x.name, x.value);
  const q = [...b.childNodes]; [...a.childNodes].forEach((n, i) => igualar(n, q[i]));
}
let feito = {}; const poe = (id, h) => { const e = $(id); if (!e || (feito[id] === h && !e.dataset.nova)) return; feito[id] = h; delete e.dataset.nova; const t = document.createElement('template'); t.innerHTML = h; const q = [...t.content.childNodes]; if (q.length !== e.childNodes.length) return e.replaceChildren(...q); [...e.childNodes].forEach((n, i) => igualar(n, q[i])); };
const CORPO = {
  mapa: `<div id="o-mapa" role="group" aria-label="Mapa com a casa e a turma"><div id="o-chao"></div><div id="o-pinos" data-nova="1"></div><p id="o-semrua" hidden>As ruas não carregaram. Os pontos continuam valendo.</p><div class="o-zoom"><button data-o="mais" aria-label="Aproximar">+</button><button data-o="menos" aria-label="Afastar">−</button><button data-o="todos" aria-label="Ver todos">${svg(D_MIRA)}</button></div><small class="o-osm">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></small></div>
    <div id="o-recado" role="status" data-nova="1"></div><div id="o-acao" data-nova="1"></div><div id="o-lista" data-nova="1"></div><button class="tx o-marca" data-o="marcar">Marcar a casa onde eu estou agora</button>`,
  seta: `<div id="o-seta"><p id="o-alvo"></p><h2 id="o-ordem"></h2><div class="o-roda"><svg viewBox="-112 -112 224 224" aria-hidden="true"><circle r="104" fill="none" stroke="currentColor" stroke-width="3" opacity=".35"/><g id="o-ponta"><path d="M0-84L60 64L0 36L-60 64Z" fill="#fff" stroke="#20123a" stroke-width="8" stroke-linejoin="round"/></g></svg><div id="o-perto" data-nova="1" hidden></div></div><p id="o-quanto"></p><p id="o-dica"></p></div><button class="bt b2" data-o="mapa">Voltar ao mapa</button><p class="s" id="o-so" style="margin-top:10px;text-align:center">Para usar a seta, sua posição fica só neste celular.</p>`,
  casa: '<div id="o-conf" data-nova="1"></div>',
};
function vai(t) { tela = t; feito = {}; for (const i of azulejos.values()) i.remove(); azulejos.clear(); ruas = semRuas = 0; K.folha('onde', t === 'casa' ? 'Marcar a casa' : 'Onde está a turma', `<div id="o-raiz">${CORPO[t]}</div>`, '', true); F.scrollTop = 0; if (t === 'mapa') dedos($('o-mapa')); if (t !== 'seta') largaBussola(); pinta(); }
function pinta() {
  if (!aberta()) return; try { if (tela === 'mapa') { mapa(); lista(); } else if (tela === 'seta') seta(); else conferir(); } catch (e) { console.warn('onde', e); }
}
function lista() {
  const aqui = partilha || esperandoGps, m = meu(), ate = m && new Date(chegou + m.falta * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (recado && Date.now() > recadoAte) { recado = ''; desfaz = null; }
  const av = recado || textoGps() || (pararDe.length ? 'Parei de atualizar. Sua última posição some do mapa assim que a internet voltar.' : falha ? (falha === 'rede' ? 'Sem internet.' : 'O servidor não respondeu.') + ' Você vê a última posição que chegou aqui.' : '');
  poe('o-recado', av ? `<p>${esc(av)}</p>${recado && desfaz ? '<button data-o="desfazer">Desfazer</button>' : ''}` : '');
  poe('o-acao', esperandoGps ? '<button class="bt b2" data-o="parar">Procurando você no GPS… Cancelar</button>'
    : partilha ? `<button class="bt b2" data-o="parar">Parar de mostrar onde estou</button><p class="s">Você está no mapa${ate ? ` até ${ate}` : ''}. Só atualiza com este app aberto na tela.</p>`
    : m ? `<p class="s">Você está no mapa, na posição de ${idade(segundos(m))}, até ${ate}.</p><div class="dois"><button class="bt b2" data-o="parar">Sair do mapa</button><button class="bt" data-o="mostrar">Atualizar</button></div>`
    : '<button class="bt" data-o="mostrar">Mostrar onde estou</button><p class="s">Quem tem o link da turma vê você no mapa. Some sozinho em 4 horas, ou quando você parar.</p>');
  const l = outros().map((g) => ({ ...g, na: casa && dist(casa, g) < Math.max(40, Math.min(80, g.m)), d: eu ? dist(eu, g) : null })).sort((a, b) => (a.d ?? 0) - (b.d ?? 0) || K.nome(a.p).localeCompare(K.nome(b.p), 'pt-BR'));
  const linha = (p, ic, b, s, d) => `<button class="lin" data-o="ir" data-p="${esc(p)}">${ic}<span class="c"><b>${esc(b)}</b><small>${esc(s)}</small></span><span class="d">${d == null ? '<span class="tx">Seta</span>' : `<b>${d < 15 ? 'aqui' : metros(d)}</b>`}</span></button>`;
  poe('o-lista', (casa ? linha('casa', `<span class="o-icasa">${svg(D_CASA)}</span>`, 'Casa', 'Toque para seguir a seta até lá', eu && dist(eu, casa)) : '')
    + l.map((g) => linha(g.p, K.rosto(g.p), K.nome(g.p), `${g.na ? 'na casa, ' : ''}visto ${idade(segundos(g))}${g.m > 150 ? `, posição aproximada em ${metros(g.m)}` : ''}`, g.d)).join('')
    + (l.length ? '' : `<p class="s" style="padding:14px 0">${chegou ? 'Ninguém mais está no mapa agora. Cada um aparece só se tocar em Mostrar onde estou.' : falha ? '' : 'Procurando a turma…'}</p>`));
}
function seta() {
  const g = alvo === 'casa' ? casa : outros().find((x) => x.p === alvo); if (!g) { vai('mapa'); return diz(alvo === 'casa' ? 'A casa ainda não foi marcada.' : `${K.nome(alvo)} saiu do mapa.`); }
  const quem = alvo === 'casa' ? 'Casa' : K.nome(alvo), txt = (i, t) => { if ($(i).textContent !== t) $(i).textContent = t; }, S = $('o-seta'); $('o-so').hidden = !!partilha;
  txt('o-alvo', alvo === 'casa' ? 'Casa' : `${quem}, posição de ${idade(segundos(g))}`);
  if (!eu) { S.className = ''; $('o-ponta').style.display = 'none'; $('o-perto').hidden = true; txt('o-ordem', erroGps ? 'Preciso do GPS para a seta' : 'Procurando você no GPS…'); txt('o-quanto', ''); return txt('o-dica', textoGps() || 'Se o celular perguntar, deixe usar a localização.'); }
  const d = dist(eu, g), perto = d < Math.max(15, Math.min(30, eu.m)), b = rumo(eu, g), h = direcao(), a = h === null ? b : norm(b - h), m = Math.abs(a);
  S.className = perto || (h !== null && m < 20) ? 'certo' : ''; $('o-ponta').style.display = perto ? 'none' : ''; $('o-perto').hidden = !perto; $('o-ponta').setAttribute('transform', `rotate(${a.toFixed(1)})`);
  if (perto) poe('o-perto', alvo === 'casa' ? svg(D_CASA) : K.rosto(alvo));
  const lado = a > 0 ? 'direita' : 'esquerda', esperando = h === null && Date.now() - desde < 2500;
  txt('o-ordem', perto ? (segundos(g) > 600 && alvo !== 'casa' ? `${quem} passou por aqui` : 'É por aqui, olhe em volta') : h === null ? `Fica para o ${PONTOS[Math.round(b / 45) % 8]}` : m < 20 ? 'Em frente' : m < 60 ? `Um pouco à ${lado}` : m < 135 ? `Vire à ${lado}` : 'Está atrás de você');
  txt('o-quanto', perto ? '' : metros(d)); const min = Math.ceil(d / 72);
  txt('o-dica', perto ? 'O GPS não acerta melhor que alguns metros.' : (min <= 60 ? `Uns ${min} min a pé, em linha reta. ` : 'Distância em linha reta. ') + (h === null ? (esperando ? '' : 'Este celular não informou a bússola: a seta vale com o alto da tela virado para o norte. Andando, ela se acerta sozinha.') : 'Segure o celular deitado na palma da mão.') + (eu.m > 60 ? ` Sua posição está imprecisa, em cerca de ${metros(eu.m)}.` : '') + (erroGps && erroGps !== 'demora' ? ' O GPS parou de responder.' : ''));
}
function conferir() {
  const bom = eu && eu.m <= 100 && Date.now() - eu.t < 60000;
  poe('o-conf', (!eu ? `<p>${esc(textoGps() || 'Procurando você no GPS… Se o celular perguntar, deixe usar a localização.')}</p>`
    : `<p>A casa passa a ser <b>onde você está agora</b>, no mapa de todo mundo.</p><p class="s" style="margin-top:8px">O GPS está acertando em cerca de ${metros(eu.m)}.${casa ? ` O ponto novo fica a ${metros(dist(casa, eu))} do atual.` : ''}</p>${bom ? '' : '<p class="erro" style="margin-top:8px">Ainda está impreciso para marcar a casa. Espere uns segundos, de preferência perto de uma janela ou do lado de fora.</p>'}`)
    + `<button class="bt" data-o="confirma" ${bom ? '' : 'disabled'}>Mudar a casa para cá</button><button class="bt b2" data-o="mapa">Deixar como está</button>`);
}

// ---------- toques ----------
let trocando = false;
async function trocaCasa(p, volta) {
  if (trocando) return; trocando = true; const r = await pede('casa', { lat: p.lat, lon: p.lon }); trocando = false; if (!aberta()) return; mexeu = false; v = null; if (tela !== 'mapa') vai('mapa');
  diz(r.ok ? (volta ? 'Casa marcada onde você está.' : 'A casa voltou para o ponto de antes.') : 'Não consegui mudar a casa. Confira a internet e tente de novo.', r.ok ? volta : null);
}
const O = {
  mostrar() { if (esperandoGps) return; erroGps = ''; recado = ''; esperandoGps = true; if (eu && Date.now() - eu.t < 15000 && vigia !== null) { ocupadoComecar = true; mandar('comecar').finally(() => { ocupadoComecar = false; }); } else ligaGps(); pinta(); acorda(); },
  parar() { if (esperandoGps && !ocupadoComecar) { esperandoGps = false; ajustaGps(); return pinta(); } parar(); },
  ir(d) { alvo = d.p; erroGps = ''; pegaBussola(); ligaGps(); vai('seta'); }, perto(d) { const g = gente.find((x) => x.p === d.p); if (g && v) aproxima(2, naTela(g)); },
  mapa() { vai('mapa'); }, mais() { aproxima(1); }, menos() { aproxima(-1); }, todos() { mexeu = false; enquadra(); mapa(); },
  marcar() { erroGps = ''; ligaGps(); vai('casa'); }, confirma() { const antes = casa; if (eu) trocaCasa({ ...eu }, antes ? () => trocaCasa(antes) : null); }, desfazer() { const f = desfaz; recado = ''; desfaz = null; f?.(); },
};
function faz(b) { if (b.disabled) return; try { O[b.dataset.o]?.(b.dataset); } catch (e) { console.warn('onde', e); } }
document.addEventListener('click', (e) => { const b = e.target.closest?.('[data-o]'); if (b && !(b.closest('#o-pinos') && e.detail)) faz(b); });
F.addEventListener('close', () => { if (!aberta()) { querGps = false; largaBussola(); ajustaGps(); } });
document.addEventListener('visibilitychange', () => { ajustaGps(); if (!document.hidden && relogio) bate(); });
addEventListener('resize', pinta);

const css = document.createElement('style'); css.textContent = `
#o-mapa{position:relative;height:44vh;height:44dvh;min-height:240px;margin:-12px -16px 0;overflow:hidden;background:light-dark(#e9e4da,#2c2440);touch-action:none;user-select:none;-webkit-user-select:none;cursor:grab}
#o-chao img{position:absolute;left:0;top:0;width:256px;height:256px;max-width:none;opacity:0;transition:opacity .2s;pointer-events:none}
#o-pinos button,#o-pinos i.o-eu,.o-raio{position:absolute;transform:translate(-50%,-50%)}
.o-casa{width:44px;height:44px;border-radius:14px;background:#ff6f52;color:#20123a;display:grid;place-items:center;border:3px solid #fff!important;box-shadow:0 2px 8px #20123a88}.o-casa svg,.o-icasa svg{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}
.o-icasa{flex:none;width:34px;height:34px;border-radius:11px;background:#ff6f52;color:#20123a;display:grid;place-items:center}.o-icasa svg{width:20px;height:20px}
.o-gente{display:flex;align-items:center;white-space:nowrap;color:#20123a;min-height:0!important}.o-gente .rosto{border:3px solid #fff;box-shadow:0 2px 6px #20123a88;width:38px;height:38px;box-sizing:border-box}.o-gente .rosto+.rosto{margin-left:-12px}.o-gente b{background:#fff;border-radius:12px;padding:2px 7px;font-size:13px;margin-left:-8px;box-shadow:0 1px 4px #20123a66}
.o-gente span{position:absolute;top:100%;left:50%;transform:translateX(-50%);background:#fff;border-radius:8px;padding:0 6px;font-size:12px;line-height:17px;font-weight:500;box-shadow:0 1px 3px #20123a66;max-width:110px;overflow:hidden;text-overflow:ellipsis}.o-gente.velho{opacity:.65}
#o-pinos i.o-eu{width:20px;height:20px;border-radius:50%;background:#1668c7;border:3px solid #fff;box-shadow:0 1px 6px #20123a88}.o-raio{border-radius:50%;background:#1668c722;border:1px solid #1668c766}
.o-zoom{position:absolute;right:10px;top:10px;display:grid;gap:6px}.o-zoom button{width:44px;height:44px;border-radius:12px;background:#fff;color:#20123a;font-size:24px;line-height:1;box-shadow:0 1px 5px #20123a66;display:grid;place-items:center}.o-zoom svg{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}
#o-mapa .o-osm{position:absolute;right:0;bottom:0;background:#ffffffd9;color:#333;font-size:11px;padding:1px 6px}.o-osm a{color:inherit}#o-semrua{position:absolute;left:10px;right:64px;top:10px;background:#fff;color:#20123a;border-radius:10px;padding:6px 10px;font-size:13px}
#o-recado:empty{display:none}#o-recado{display:flex;gap:12px;align-items:center;background:#ffd166;color:#20123a;margin:0 -16px;padding:8px 16px;font-size:15px}#o-recado p{flex:1}#o-recado button{font-weight:700;text-decoration:underline;flex:none}
#o-acao{margin:2px 0 6px}#o-acao p{margin-top:8px}.o-marca{display:block;margin:12px auto 0;color:var(--suave);font-size:14px}#o-raiz .bt[disabled]{opacity:.45}
#o-seta{background:#17b3b0;color:#20123a;margin:-12px -16px 14px;padding:16px;text-align:center;transition:background-color .3s}#o-seta.certo{background:#ffc921}#o-alvo{font-weight:500}#o-ordem{font-size:28px;margin:6px 0 0;min-height:34px}
.o-roda{position:relative;width:min(66vw,34vh,280px);aspect-ratio:1;margin:14px auto}.o-roda>svg{width:100%;height:100%;display:block}#o-perto{position:absolute;inset:0;display:grid;place-items:center}#o-perto svg{width:50%;height:50%;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}#o-perto .rosto{width:50%;height:50%;font-size:52px}
#o-quanto{font-size:56px;font-weight:700;line-height:1}#o-dica{font-size:15px;margin-top:8px;min-height:44px}`; document.head.append(css);

// ---------- começo ----------
casa = disco((l) => JSON.parse(l.getItem(CASA()) || 'null'));
async function retomar() { // reabriu o app: só volta a mandar sozinho se o celular já tinha deixado, para nenhuma pergunta aparecer no meio de um lançamento
  const m = disco((l) => JSON.parse(l.getItem(MEMO) || 'null')); if (!m) return; pararDe = Array.isArray(m.pararDe) ? m.pararDe : []; const p = m.partilha;
  if (p) {
    if (p.c !== K.codigo() || p.p !== K.souEu()) { pararDe.push(p); lembrar(); }
    else { let livre = false; try { livre = (await navigator.permissions.query({ name: 'geolocation' })).state === 'granted'; } catch { /* navegador não informa */ } const r = await pede('ver'); if (partilha) { /* já tocou de novo */ } else if (r.ok && !meu()) lembrar(); else if (livre) { partilha = p; K.desenhar(); } }
  }
  acorda();
}
self.Onde = { ligado: () => !!partilha, abrir() { mexeu = false; v = null; recado = ''; if (erroGps !== 'sem') erroGps = ''; vai('mapa'); acorda(); navigator.permissions?.query({ name: 'geolocation' }).then((p) => { if (p.state === 'granted' && aberta()) ligaGps(); }).catch(() => {}); }, contas: { dist, rumo, norm, mundo, metros, idade } };
retomar();
}
