'use strict';
// Onde está a turma. Fica toda neste arquivo, que só carrega quando alguém toca no sol da capa:
// se der errado aqui, os lançamentos e a sincronização seguem iguais.
// Ninguém aparece sem escolher ponto fixo ou tempo real e por quantas horas. O banco guarda só a última posição e apaga no fim do tempo.
// Com K.ponto (link de uma pessoa), mostra só a seta e o mapa daquele ponto, sem nada da viagem.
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
let partilha = null, ativa = false;                              // o que este celular mandou para o mapa; ativa = tempo real mandando agora
let esperandoGps = false, espera0 = 0, melhor = null, mandou = 0, ultima = null, tentativa = 0;
let quer = { fixo: true, horas: 4 }, ponto;                      // escolha na tela; ponto = quem está no link (undefined: ainda não veio, null: acabou)
let pararDe = [];                                                // paradas que o banco ainda não confirmou
let tela = 'mapa', alvo = '', recado = '', desfaz = null, recadoAte = 0;
const aberta = () => F.open && !!$('o-raiz');
const segundos = (g) => g.s + Math.max(0, (Date.now() - chegou) / 1000);
const meu = () => gente.find((g) => g.p === K.souEu());
const outros = () => (K.ponto ? (ponto ? [ponto] : []) : gente.filter((g) => g.p !== K.souEu() && K.tem(g.p)));
const nome = (p) => (p === 'link' ? ponto?.nome || 'Alguém' : K.nome(p)), rosto = (p) => (p === 'link' ? K.rostoDe({ nome: ponto?.nome || '?' }) : K.rosto(p));
const hora = (g) => new Date(chegou + g.falta * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) + (new Date(chegou + g.falta * 1000).getDate() !== new Date().getDate() ? ' de amanhã' : '');
const novaChave = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => 'abcdefghijklmnopqrstuvwxyz234567'[b % 32]).join('');
function lembrar() { disco((l) => (partilha || pararDe.length ? l.setItem(MEMO, JSON.stringify({ partilha, pararDe })) : l.removeItem(MEMO))); }
function diz(t, volta) { recado = t; desfaz = volta || null; recadoAte = Date.now() + (volta ? 20000 : 7000); pinta(); }

// ---------- banco ----------
let fila = Promise.resolve(), ocupado = 0;
async function chama(funcao, corpo) {
  const ab = new AbortController(), t = setTimeout(() => ab.abort(), 12000);
  try { const r = await fetch(K.servidor.url.replace(/sincronizar$/, funcao), { method: 'POST', cache: 'no-store', signal: ab.signal, headers: { apikey: K.servidor.chave, 'content-type': 'application/json' }, body: JSON.stringify(corpo) }); return [r, await r.json().catch(() => undefined)]; } finally { clearTimeout(t); }
}
async function buscaPonto() { // só no link: a posição de uma pessoa, ou null quando acabou
  ocupado++; try { const [r, j] = await chama('ponto', { chave: K.ponto }); if (!r.ok || (j !== null && !Number.isFinite(j?.lat))) falha = 'servidor'; else { ponto = j && { ...j, p: 'link' }; chegou = Date.now(); falha = ''; } } catch { falha = 'rede'; }
  ocupado--; tentou = Date.now();
}
let tentou = 0;
function pede(acao, dados = {}, codigo = K.codigo()) {
  ocupado++;
  const vez = fila.then(async () => {
    try {
      const [r, j] = await chama('onde', { codigo, acao, dados });
      if (!r.ok || !Array.isArray(j?.gente)) return { erro: r.status === 400 && j?.message ? j.message : 'servidor' };
      if (codigo === K.codigo()) { casa = j.casa; gente = j.gente; chegou = Date.now(); falha = ''; if (casa) disco((l) => l.setItem(CASA(), JSON.stringify(casa))); }
      return { ok: true };
    } catch { return { erro: 'rede' }; }
  }).then((r) => { ocupado--; if (r.erro === 'rede' || r.erro === 'servidor') falha = r.erro; return r; });
  fila = vez; return vez;
}
const carga = (e) => ({ p: K.souEu(), lat: e.lat, lon: e.lon, m: Math.round(e.m), s: Math.round((Date.now() - e.t) / 1000) });
function caiu() {
  if (!partilha || partilha.c !== K.codigo()) return; const m = gente.find((g) => g.p === partilha.p); if (m) { partilha.fim = chegou + m.falta * 1000; partilha.fixo = !!m.fixo; if (m.fixo) ativa = false; return lembrar(); }
  partilha = null; ativa = false; lembrar(); K.desenhar(); diz('Sua localização saiu do mapa: o tempo acabou ou ela foi desligada em outro aparelho.');
}
async function mandar(acao) {
  const quem = K.souEu(), comeca = acao === 'comecar', foi = comeca && quer.fixo && melhor ? melhor : eu, vez = tentativa, k = partilha?.k || novaChave(), fixo = quer.fixo; mandou = Date.now();
  const r = await pede(acao, comeca ? { ...carga(foi), horas: quer.horas, fixo, chave: k } : carga(foi)); if (vez !== tentativa) return pinta(); // desistiu no meio
  if (r.ok) {
    ultima = foi;
    if (comeca) { partilha = { c: K.codigo(), p: quem, fixo, k }; ativa = !fixo; esperandoGps = false; caiu(); K.desenhar(); diz(fixo && foi.m > 100 ? `Ponto marcado, mas o GPS só acertou em cerca de ${metros(foi.m)}. Do lado de fora, toque em Mudar e marque de novo.` : fixo ? 'Ponto marcado. Pode fechar o app.' : 'Você está no mapa em tempo real.'); ajustaGps(); }
    else caiu();
  } else if (comeca) { esperandoGps = false; diz(r.erro === 'pessoa_invalida' ? 'Seu nome ainda não chegou ao banco. Espere uns segundos e tente de novo.' : 'Não consegui te colocar no mapa. Confira a internet e tente de novo.'); }
  pinta();
}
async function parar() {
  tentativa++; esperandoGps = false; recado = ''; const alvoP = partilha || { c: K.codigo(), p: K.souEu() }; partilha = null; ativa = false; pararDe = [...pararDe.filter((x) => x.c !== alvoP.c || x.p !== alvoP.p), alvoP];
  if (alvoP.c === K.codigo()) gente = gente.filter((g) => g.p !== alvoP.p); lembrar(); K.desenhar(); pinta();
  await confirmaParadas(); if (!pararDe.length) diz('Pronto, sua localização foi desligada.'); ajustaGps();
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
  if (esperandoGps) { if (!melhor || eu.m <= melhor.m) melhor = eu; iniciar(); } pinta();
}
let ocupadoComecar = false;
// O primeiro palpite do GPS costuma ser ruim. O ponto fixo fica lá por horas, então espera até 12 segundos por um melhor.
function iniciar() { if (!esperandoGps || ocupadoComecar || !eu || (quer.fixo && (!melhor || (melhor.m > 25 && Date.now() - espera0 < 12000)))) return; ocupadoComecar = true; mandar('comecar').finally(() => { ocupadoComecar = false; }); }
function naoAchou(e) {
  if (e.code === 1) { erroGps = 'negado'; esperandoGps = false; ativa = false; desligaGps(); querGps = false; } else if (!eu || Date.now() - eu.t > 60000) erroGps = e.code === 2 ? 'fora' : 'demora'; pinta();
}
function desligaGps() { if (vigia !== null) navigator.geolocation.clearWatch(vigia); vigia = null; }
// Liga só enquanto serve: aparecendo para a turma, ou com esta tela aberta depois de um toque da pessoa.
function ajustaGps() {
  if (!aberta()) querGps = false; const precisa = !document.hidden && (ativa || esperandoGps || (querGps && aberta()));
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
const mantemGps = () => { if (vigia !== null && eu && Date.now() - eu.t > 40000) navigator.geolocation.getCurrentPosition(achou, () => {}, { enableHighAccuracy: true, maximumAge: 20000, timeout: 15000 }); }; // celular parado não avisa sozinho
// Tela apagada para o tempo real e a seta. Com o mapa aberto, pede ao celular para não apagar; onde não der, segue sem.
let luz = null, pedindoLuz = false;
function telaAcesa() {
  const precisa = aberta() && !document.hidden && (ativa || tela === 'seta'); if (!precisa) { luz?.release?.().catch(() => {}); luz = null; return; }
  if ((luz && !luz.released) || pedindoLuz || !navigator.wakeLock) return; pedindoLuz = true; navigator.wakeLock.request('screen').then((l) => { luz = l; pedindoLuz = false; telaAcesa(); }).catch(() => { pedindoLuz = false; });
}
function acorda() { if (!relogio) relogio = setInterval(bate, 3000); bate(); }
async function bate() {
  try {
    telaAcesa(); if (!aberta() && !ativa && !pararDe.length && !esperandoGps) { clearInterval(relogio); relogio = null; desligaGps(); largaBussola(); return; }
    ajustaGps(); if (document.hidden || ocupado) return;
    if (K.ponto) { if (Date.now() - tentou > (falha ? 4000 : ponto === null ? 60000 : ponto?.fixo ? 20000 : 6000)) await buscaPonto(); mantemGps(); return pinta(); }
    if (partilha && (partilha.p !== K.souEu() || partilha.c !== K.codigo())) return void (await parar()); // trocou de pessoa neste celular
    const agora = Date.now();
    mantemGps(); iniciar();
    if (pararDe.length) await confirmaParadas();
    else if (ativa && eu && agora - eu.t < 60000 && agora - mandou > 8000 && (agora - mandou > 30000 || !ultima || dist(ultima, eu) > 8)) await mandar('aqui');
    else if (aberta() && agora - chegou > 9000) { const r = await pede('ver'); if (r.ok) caiu(); pinta(); } else if (aberta()) pinta();
  } catch (e) { console.warn('onde', e); }
}

// ---------- bússola ----------
let pedeToque = false, ouvindo = '', agulha = null, desde = 0, andando = null;
function gira(e) {
  let h = null; if (Number.isFinite(e.webkitCompassHeading)) { if (e.webkitCompassAccuracy < 0) return; h = e.webkitCompassHeading; } else if ((e.absolute || e.type === 'deviceorientationabsolute') && Number.isFinite(e.alpha)) h = 360 - e.alpha;
  if (h === null) return; h += (screen.orientation?.angle ?? self.orientation ?? 0) + ((K.ponto ? ponto : casa)?.desvio || 0); // a bússola aponta para o norte magnético; desvio leva ao norte do mapa
  agulha = { h: agulha ? agulha.h + norm(h - agulha.h) * 0.25 : h, t: Date.now() }; if (tela === 'seta' && aberta()) seta();
}
function pegaBussola() { // no iPhone a permissão só pode ser pedida no toque
  desde = Date.now(); if (ouvindo) return; const liga = () => { ouvindo = 'ondeviceorientationabsolute' in self ? 'deviceorientationabsolute' : 'deviceorientation'; addEventListener(ouvindo, gira); };
  const O = self.DeviceOrientationEvent; if (!O) return; if (typeof O.requestPermission === 'function') { try { O.requestPermission().then((r) => { desde = Date.now(); pedeToque = false; if (r === 'granted') liga(); pinta(); }).catch(() => { pedeToque = true; pinta(); }); } catch { pedeToque = true; } } else liga();
}
function largaBussola() { if (ouvindo) removeEventListener(ouvindo, gira); ouvindo = ''; agulha = null; }
const direcao = () => (agulha && Date.now() - agulha.t < 4000 ? agulha.h : andando && Date.now() - andando.t < 6000 ? andando.h : null);

// ---------- mapa ----------
let v = null, mexeu = false, azulejos = new Map(), ruas = 0, semRuas = 0;
const caixa = () => { const m = $('o-mapa'); return { w: m?.clientWidth || 360, h: m?.clientHeight || 320 }; };
const pontos = () => [...(casa ? [{ ...casa, k: 'casa' }] : []), ...outros().map((g) => ({ ...g, k: g.p })), ...(meu()?.fixo ? [{ ...meu(), k: 'meu' }] : []), ...(eu ? [{ ...eu, k: 'eu' }] : meu() ? [{ ...meu(), k: 'eu' }] : [])];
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
  const grupos = []; for (const g of [...outros(), ...(meu()?.fixo ? [{ ...meu(), eu: true }] : [])]) { const q = naTela(g), j = grupos.find((a) => Math.hypot(a.x - q.x, a.y - q.y) < 40); if (j) j.l.push(g); else grupos.push({ ...q, l: [g] }); }
  let s = ''; const at = (q) => `style="left:${q.x.toFixed(1)}px;top:${q.y.toFixed(1)}px"`, c = casa && naTela(casa);
  const bola = eu || (meu()?.fixo ? null : meu()); if (bola) { const e = bola, q = naTela(e), raio = Math.min(400, e.m / (40075016 * Math.cos(e.lat * R) / (256 * n))); if (raio > 14) s += `<i class="o-raio" ${at(q).slice(0, -1)};width:${(raio * 2).toFixed(0)}px;height:${(raio * 2).toFixed(0)}px"></i>`; s += `<i class="o-eu" ${at(q)} role="img" aria-label="Você"></i>`; }
  if (c) s += `<button class="o-casa" ${at(c)} data-o="ir" data-p="casa" aria-label="Casa">${svg(D_CASA)}</button>`;
  for (const g of grupos) { const perto = c && Math.hypot(c.x - g.x, c.y - g.y) < 44, q = perto ? { x: c.x, y: c.y - 44 } : g, um = g.l.length === 1; s += `<button class="o-gente${segundos(g.l[0]) > 900 && um && !g.l[0].fixo ? ' velho' : ''}${perto ? ' cima' : ''}" ${at(q)} data-o="${um ? 'ir' : 'perto'}" data-p="${esc(g.l[0].p)}" aria-label="${esc(g.l.map((a) => (a.eu ? 'Seu ponto' : nome(a.p))).join(', '))}">${g.l.slice(0, 4).map((a) => rosto(a.p)).join('')}${g.l.length > 4 ? `<b>+${g.l.length - 4}</b>` : ''}${um ? `<span>${g.l[0].eu ? 'Seu ponto' : esc(nome(g.l[0].p))}</span>` : ''}</button>`; }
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
    <div id="o-recado" role="status" data-nova="1"></div><div id="o-acao" data-nova="1"></div><div id="o-lista" data-nova="1"></div>${K.ponto ? '' : '<button class="tx o-marca" data-o="marcar">Marcar a casa onde eu estou agora</button>'}`,
  enviar: '<div id="o-env" data-nova="1"></div>',
  seta: `<div id="o-seta"><p id="o-alvo"></p><h2 id="o-ordem"></h2><div class="o-roda"><svg viewBox="-112 -112 224 224" aria-hidden="true"><circle r="104" fill="none" stroke="currentColor" stroke-width="3" opacity=".35"/><g id="o-ponta"><path d="M0-84L60 64L0 36L-60 64Z" fill="#fff" stroke="#20123a" stroke-width="8" stroke-linejoin="round"/></g></svg><div id="o-perto" data-nova="1" hidden></div></div><p id="o-quanto"></p><p id="o-dica"></p><div id="o-toque" data-nova="1"></div></div><button class="bt b2" data-o="mapa">${K.ponto ? 'Ver no mapa' : 'Voltar ao mapa'}</button><p class="s" id="o-so" style="margin-top:10px;text-align:center">Para usar a seta, sua posição fica só neste celular.</p>`,
  casa: '<div id="o-conf" data-nova="1"></div>',
};
function vai(t) { tela = t; feito = {}; for (const i of azulejos.values()) i.remove(); azulejos.clear(); ruas = semRuas = 0; K.folha('onde', t === 'casa' ? 'Marcar a casa' : t === 'enviar' ? 'Mostrar onde estou' : K.ponto ? `Onde está ${ponto?.nome || 'a pessoa do link'}` : 'Onde está a turma', `<div id="o-raiz">${CORPO[t]}</div>`, '', true); F.scrollTop = 0; if (t === 'mapa') dedos($('o-mapa')); if (t !== 'seta') largaBussola(); telaAcesa(); pinta(); }
function pinta() {
  if (!aberta()) return; if (K.ponto) { if (ponto && chegou + ponto.falta * 1000 < Date.now()) ponto = null; if (!ponto) return semPonto(); if ($('o-fim')) return vai(tela); }
  try { if (tela === 'mapa') { mapa(); lista(); } else if (tela === 'seta') seta(); else if (tela === 'enviar') escolher(); else conferir(); } catch (e) { console.warn('onde', e); }
}
function escolher() {
  const modo = (f, t, s) => `<button class="opc o-modo" data-o="modo" data-v="${f ? 1 : ''}" aria-pressed="${quer.fixo === f}"><i></i><span><b>${t}</b><small>${s}</small></span></button>`;
  poe('o-env', modo(true, 'Ponto fixo', 'Marca onde você está agora e fica lá, mesmo com o app fechado.') + modo(false, 'Tempo real', 'Anda com você enquanto o app estiver aberto, com a tela acesa. Se você fechar, fica no último lugar até abrir de novo.')
    + `<h2>Por quanto tempo</h2><div class="chips o-horas">${[1, 2, 4, 8, 12, 24].map((h) => `<button data-o="horas" data-v="${h}" aria-pressed="${quer.horas === h}">${h} h</button>`).join('')}</div>`
    + '<button class="bt" data-o="mostrar" style="margin-top:22px">Mostrar para a turma</button><p class="s" style="margin-top:8px">Quem tem o link da turma vê você no mapa. Some sozinho no fim do tempo, ou quando você desligar.</p>');
}
const endereco = () => location.origin + location.pathname.replace(/index\.html$/, '') + '#p=' + partilha.k;
function acao() {
  const m = meu(); if (esperandoGps) return `<button class="bt b2" data-o="parar">Procurando você no GPS${melhor ? `, acerto de ${metros(melhor.m)}` : ''}… Cancelar</button>`;
  if (!m) return '<button class="bt" data-o="enviar">Mostrar onde estou</button><p class="s">Ponto fixo ou em tempo real, pelo tempo que você escolher.</p>';
  const parado = !m.fixo && !ativa, txt = m.fixo ? `Seu ponto fixo fica no mapa até ${hora(m)}, mesmo com o app fechado.` : `Você está em tempo real até ${hora(m)}. ${parado ? `Parou de atualizar ${idade(segundos(m))}.` : 'Só anda com o app aberto e a tela acesa.'}`;
  return `<p class="o-dito">${txt}</p>${parado && partilha ? '<button class="bt" data-o="continuar">Continuar em tempo real</button>' : ''}`
    + (partilha?.k ? `<button class="bt${parado ? ' b2' : ''}" data-o="link">Gerar link da minha localização</button>` : '')
    + `<div class="dois"><button class="bt b2" data-o="enviar">Mudar</button><button class="bt b2" data-o="parar">Desligar</button></div>${partilha?.k ? '<p class="s">Quem abre o link vê só você, com a seta. Não vê as contas nem a turma.</p>' : ''}`;
}
function lista() {
  if (recado && Date.now() > recadoAte) { recado = ''; desfaz = null; }
  const av = recado || textoGps() || (pararDe.length ? 'Desliguei aqui. Sua última posição some do mapa assim que a internet voltar.' : falha ? (falha === 'rede' ? 'Sem internet.' : 'O servidor não respondeu.') + ' Você vê a última posição que chegou aqui.' : '');
  poe('o-recado', av ? `<p>${esc(av)}</p>${recado && desfaz ? '<button data-o="desfazer">Desfazer</button>' : ''}` : '');
  poe('o-acao', K.ponto ? `<button class="bt" data-o="ir" data-p="link">Voltar para a seta</button>` : acao());
  const l = outros().map((g) => ({ ...g, na: casa && dist(casa, g) < Math.max(40, Math.min(80, g.m)), d: eu ? dist(eu, g) : null })).sort((a, b) => (a.d ?? 0) - (b.d ?? 0) || nome(a.p).localeCompare(nome(b.p), 'pt-BR'));
  const linha = (p, ic, b, s, d) => `<button class="lin" data-o="ir" data-p="${esc(p)}">${ic}<span class="c"><b>${esc(b)}</b><small>${esc(s)}</small></span><span class="d">${d == null ? '<span class="tx">Seta</span>' : `<b>${d < 15 ? 'aqui' : metros(d)}</b>`}</span></button>`;
  poe('o-lista', (casa ? linha('casa', `<span class="o-icasa">${svg(D_CASA)}</span>`, 'Casa', 'Toque para seguir a seta até lá', eu && dist(eu, casa)) : '')
    + l.map((g) => linha(g.p, rosto(g.p), nome(g.p), `${g.na ? 'na casa, ' : ''}${g.fixo ? `ponto fixo, marcado ${idade(segundos(g))}` : `em tempo real, visto ${idade(segundos(g))}`}${g.m > 150 ? `, posição aproximada em ${metros(g.m)}` : ''}`, g.d)).join('')
    + (l.length ? '' : `<p class="s" style="padding:14px 0">${chegou ? 'Ninguém mais está no mapa agora. Cada um aparece só se tocar em Mostrar onde estou.' : falha ? '' : 'Procurando a turma…'}</p>`));
}
function seta() {
  const g = alvo === 'casa' ? casa : K.ponto ? ponto : gente.find((x) => x.p === alvo), meuPonto = !K.ponto && alvo === K.souEu(); if (!g) { vai('mapa'); return diz(alvo === 'casa' ? 'A casa ainda não foi marcada.' : `${nome(alvo)} saiu do mapa.`); }
  const quem = alvo === 'casa' ? 'Casa' : meuPonto ? 'Seu ponto' : nome(alvo), txt = (i, t) => { if ($(i).textContent !== t) $(i).textContent = t; }, S = $('o-seta'); $('o-so').hidden = ativa;
  txt('o-alvo', alvo === 'casa' ? 'Casa' : (g.fixo ? `${quem}, ponto fixo marcado ${idade(segundos(g))}` : segundos(g) < 90 ? `${quem}, em tempo real` : `${quem}, em tempo real, parado ${idade(segundos(g))}`) + (K.ponto ? `. Vale até ${hora(g)}` : ''));
  poe('o-toque', pedeToque ? '<button class="bt" data-o="bussola">Ligar a bússola</button>' : erroGps === 'negado' ? '<button class="bt" data-o="gps">Tentar de novo</button>' : '');
  if (!eu) { S.className = ''; $('o-ponta').style.display = 'none'; $('o-perto').hidden = true; txt('o-ordem', erroGps ? 'Preciso do GPS para a seta' : 'Procurando você no GPS…'); txt('o-quanto', ''); return txt('o-dica', textoGps() || 'Se o celular perguntar, deixe usar a localização.'); }
  const d = dist(eu, g), perto = d < Math.max(15, Math.min(30, eu.m)), b = rumo(eu, g), h = direcao(), a = h === null ? b : norm(b - h), m = Math.abs(a);
  S.className = perto || (h !== null && m < 20) ? 'certo' : ''; $('o-ponta').style.display = perto ? 'none' : ''; $('o-perto').hidden = !perto; $('o-ponta').setAttribute('transform', `rotate(${a.toFixed(1)})`);
  if (perto) poe('o-perto', alvo === 'casa' ? svg(D_CASA) : rosto(alvo));
  const lado = a > 0 ? 'direita' : 'esquerda', esperando = h === null && Date.now() - desde < 2500;
  txt('o-ordem', perto ? (segundos(g) > 600 && alvo !== 'casa' && !g.fixo ? `${quem} passou por aqui` : 'É por aqui, olhe em volta') : h === null ? `Fica para o ${PONTOS[Math.round(b / 45) % 8]}` : m < 20 ? 'Em frente' : m < 60 ? `Um pouco à ${lado}` : m < 135 ? `Vire à ${lado}` : 'Está atrás de você');
  txt('o-quanto', perto ? '' : metros(d)); const min = Math.ceil(d / 72);
  txt('o-dica', perto ? 'O GPS não acerta melhor que alguns metros.' : (min <= 60 ? `Uns ${min} min a pé, em linha reta. ` : 'Distância em linha reta. ') + (h === null ? (esperando || pedeToque ? '' : 'Este celular não informou a bússola: a seta vale com o alto da tela virado para o norte. Andando, ela se acerta sozinha.') : 'Segure o celular deitado na palma da mão.') + (eu.m > 60 ? ` Sua posição está imprecisa, em cerca de ${metros(eu.m)}.` : '') + (erroGps && erroGps !== 'demora' ? ' O GPS parou de responder.' : ''));
}
function semPonto() { // link ainda sem resposta, ou que já acabou
  const e = $('o-raiz'), fim = ponto === null, t = fim ? 'Esta localização não está mais no ar. O tempo acabou ou a pessoa desligou. Peça um link novo.' : falha ? `${falha === 'rede' ? 'Sem internet.' : 'O servidor não respondeu.'} Continuo tentando.` : 'Abrindo a localização…';
  if (fim) { querGps = false; ajustaGps(); largaBussola(); } if (!$('o-fim')) e.innerHTML = '<p id="o-fim" role="status"></p>'; if ($('o-fim').textContent !== t) $('o-fim').textContent = t;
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
  enviar() { if (partilha) quer.fixo = !!partilha.fixo; erroGps = ''; vai('enviar'); }, modo(d) { quer.fixo = !!d.v; pinta(); }, horas(d) { quer.horas = +d.v; pinta(); },
  mostrar() { if (esperandoGps) return; tentativa++; erroGps = ''; recado = ''; espera0 = Date.now(); melhor = eu && Date.now() - eu.t < 15000 && vigia !== null ? eu : null; esperandoGps = true; ligaGps(); if (tela !== 'mapa') vai('mapa'); if (melhor) iniciar(); pinta(); acorda(); },
  continuar() { if (!partilha) return; ativa = true; erroGps = ''; recado = ''; ligaGps(); pinta(); acorda(); },
  async link() {
    const u = endereco(), t = `Link pronto. Vale até ${meu() ? hora(meu()) : 'o fim do tempo'} ou até você desligar.`;
    if (navigator.share) { try { await navigator.share({ title: 'Onde estou', url: u }); return diz(t); } catch (e) { if (e?.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(u); diz('Link copiado. ' + t.slice(13)); } catch { diz(t + ' Segure no link abaixo para copiar.'); const a = $('o-acao'), i = document.createElement('p'); i.className = 'o-url'; i.textContent = u; if (a && !a.parentNode.querySelector('.o-url')) a.after(i); }
  },
  bussola() { pegaBussola(); }, gps() { erroGps = ''; ligaGps(); },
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
.o-gente span{position:absolute;top:100%;left:50%;transform:translateX(-50%);background:#fff;border-radius:8px;padding:0 6px;font-size:12px;line-height:17px;font-weight:500;box-shadow:0 1px 3px #20123a66;max-width:110px;overflow:hidden;text-overflow:ellipsis}.o-gente.velho{opacity:.65}.o-gente.cima span{top:auto;bottom:100%}
#o-pinos i.o-eu{width:20px;height:20px;border-radius:50%;background:#1668c7;border:3px solid #fff;box-shadow:0 1px 6px #20123a88}.o-raio{border-radius:50%;background:#1668c722;border:1px solid #1668c766}
.o-zoom{position:absolute;right:10px;top:10px;display:grid;gap:6px}.o-zoom button{width:44px;height:44px;border-radius:12px;background:#fff;color:#20123a;font-size:24px;line-height:1;box-shadow:0 1px 5px #20123a66;display:grid;place-items:center}.o-zoom svg{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}
#o-mapa .o-osm{position:absolute;right:0;bottom:0;background:#ffffffd9;color:#333;font-size:11px;padding:1px 6px}.o-osm a{color:inherit}#o-semrua{position:absolute;left:10px;right:64px;top:10px;background:#fff;color:#20123a;border-radius:10px;padding:6px 10px;font-size:13px}
#o-recado:empty{display:none}#o-recado{display:flex;gap:12px;align-items:center;background:#ffd166;color:#20123a;margin:0 -16px;padding:8px 16px;font-size:15px}#o-recado p{flex:1}#o-recado button{font-weight:700;text-decoration:underline;flex:none}
#o-acao{margin:2px 0 6px}#o-acao p{margin-top:8px}.o-marca{display:block;margin:12px auto 0;color:var(--suave);font-size:14px}#o-raiz .bt[disabled]{opacity:.45}
#o-seta{background:#17b3b0;color:#20123a;margin:-12px -16px 14px;padding:16px;text-align:center;transition:background-color .3s}#o-seta.certo{background:#ffc921}#o-alvo{font-weight:500}#o-ordem{font-size:28px;margin:6px 0 0;min-height:34px}
.o-modo{width:100%;text-align:left;align-items:center}.o-modo i{flex:none;width:24px;height:24px;border-radius:50%;border:2px solid var(--suave)}.o-modo[aria-pressed=true] i{border:7px solid light-dark(#20123a,#ff6f52)}.o-modo small{display:block;margin-top:2px}.o-horas button{min-width:56px}.o-dito{font-weight:500}.o-url{overflow-wrap:anywhere;user-select:all;-webkit-user-select:all;background:var(--campo);border-radius:12px;padding:12px;margin-top:10px}#o-fim{font-size:18px;padding:24px 0}#o-toque:not(:empty){margin-top:10px}
.o-roda{position:relative;width:min(66vw,34vh,280px);aspect-ratio:1;margin:14px auto}.o-roda>svg{width:100%;height:100%;display:block}#o-perto{position:absolute;inset:0;display:grid;place-items:center}#o-perto svg{width:50%;height:50%;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}#o-perto .rosto{width:50%;height:50%;font-size:52px}
#o-quanto{font-size:56px;font-weight:700;line-height:1}#o-dica{font-size:15px;margin-top:8px;min-height:44px}`; document.head.append(css);

// ---------- começo ----------
casa = disco((l) => JSON.parse(l.getItem(CASA()) || 'null'));
async function retomar() { // reabriu o app: o tempo real só volta sozinho se o celular já tinha deixado, para nenhuma pergunta aparecer no meio de um lançamento
  const m = disco((l) => JSON.parse(l.getItem(MEMO) || 'null')); if (!m) return; pararDe = Array.isArray(m.pararDe) ? m.pararDe : []; const p = m.partilha;
  if (p) {
    if (p.c !== K.codigo() || p.p !== K.souEu()) { pararDe.push(p); lembrar(); }
    else {
      partilha = p; let livre = false; if (!p.fixo) try { livre = (await navigator.permissions.query({ name: 'geolocation' })).state === 'granted'; } catch { /* navegador não informa */ }
      const r = await pede('ver'); if (r.ok) caiu(); if (livre && partilha === p && !p.fixo) ativa = true; K.desenhar(); pinta();
    }
  }
  acorda();
}
async function abrirLink() { // só a bússola do iPhone precisa de um toque; o resto começa sozinho
  alvo = 'link'; tela = 'seta'; vai('seta'); ligaGps(); pegaBussola(); acorda(); if (ponto === undefined || ponto === null) await buscaPonto(); desde = Date.now(); if (aberta()) vai('seta');
}
self.Onde = { ligado: () => !!partilha && !(partilha.fim < Date.now()), abrir() { if (K.ponto) return void abrirLink(); mexeu = false; v = null; recado = ''; if (erroGps !== 'sem') erroGps = ''; vai('mapa'); acorda(); navigator.permissions?.query({ name: 'geolocation' }).then((p) => { if (p.state === 'granted' && aberta()) ligaGps(); }).catch(() => {}); }, contas: { dist, rumo, norm, mundo, metros, idade } };
if (!K.ponto) retomar();
}
