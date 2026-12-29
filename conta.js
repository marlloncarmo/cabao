// Contas do app: tudo em centavos inteiros. Sem tela e sem rede, para dar para testar sozinho.
(function (raiz) {
  const soma = (o) => Object.values(o).reduce((a, b) => a + b, 0);

  // "1.234,56", "1234.56", "12,5", "1.234" -> centavos (ou null)
  function lerValor(txt) {
    let s = String(txt ?? '').replace(/[^\d.,]/g, '');
    if (!/\d/.test(s)) return null;
    const v = s.lastIndexOf(','), p = s.lastIndexOf('.');
    let dec = Math.max(v, p);
    if (dec >= 0) {
      const sep = s[dec], casas = s.length - dec - 1, vezes = s.split(sep).length - 1;
      const milhar = casas === 3 && !(v >= 0 && p >= 0) && sep === '.';
      if (milhar || vezes > 1) dec = -1;
    }
    const int = (dec < 0 ? s : s.slice(0, dec)).replace(/\D/g, '') || '0';
    const fr = dec < 0 ? '' : s.slice(dec + 1).replace(/\D/g, '');
    const c = Number(int) * 100 + Math.round(Number('0.' + (fr || '0')) * 100);
    return Number.isSafeInteger(c) && c <= 1e11 ? c : null;
  }
  const brl = (c, moeda = 'BRL') => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: moeda });
  const numero = (c) => (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const semente = (s) => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

  // Reparte `total` conforme os pesos. O centavo que sobra vai para quem ficou com a maior fração;
  // no empate, a vez roda conforme o gasto, para não cair sempre na mesma pessoa.
  function repartir(total, pesos, chave = '') {
    const ids = Object.keys(pesos).filter((i) => pesos[i] > 0).sort();
    const W = ids.reduce((a, i) => a + pesos[i], 0);
    if (!ids.length || !(W > 0)) return {};
    const sinal = total < 0 ? -1 : 1, T = BigInt(Math.abs(total)), bw = BigInt(W), r = {};
    let resta = Math.abs(total);
    const giro = semente(chave) % ids.length;
    const fr = ids.map((i, k) => {
      const n = T * BigInt(pesos[i]), q = Number(n / bw);
      r[i] = q; resta -= q;
      return { i, f: n % bw, k: (k + giro) % ids.length };
    }).sort((a, b) => (a.f < b.f ? 1 : a.f > b.f ? -1 : a.k - b.k));
    for (let k = 0; k < resta; k++) r[fr[k].i]++;
    for (const i of ids) r[i] *= sinal;
    return r;
  }

  // Quanto cabe a cada um, na moeda do gasto. Devolve {partes} ou {erro, falta}
  function dividir(g) {
    const d = g.div || {}, T = g.total;
    if (!(T > 0)) return { erro: 'Digite o valor do gasto.' };
    if (g.modo === 'igual') {
      if (!d.quem?.length) return { erro: 'Marque quem entra na divisão.' };
      return { partes: repartir(T, Object.fromEntries(d.quem.map((p) => [p, 1])), g.id) };
    }
    if (g.modo === 'itens') {
      const its = (d.itens || []).filter((i) => i.v > 0);
      if (!its.length) return { erro: 'Coloque pelo menos um item com valor.' };
      if (its.some((i) => !i.quem.length)) return { erro: 'Marque quem consumiu cada item.' };
      const sub = {};
      its.forEach((it, n) => {
        const r = repartir(it.v, Object.fromEntries(it.quem.map((p) => [p, 1])), g.id + n);
        for (const p in r) sub[p] = (sub[p] || 0) + r[p];
      });
      // Taxa de serviço (ou desconto): a diferença até o total, na proporção do consumo.
      return { partes: repartir(T, sub, g.id), extra: T - soma(sub) };
    }
    const v = Object.fromEntries(Object.entries(d.v || {}).filter(([, x]) => x > 0));
    if (!Object.keys(v).length) return { erro: g.modo === 'partes' ? 'Dê pelo menos uma parte a alguém.' : 'Preencha quanto cabe a cada um.' };
    if (g.modo === 'valor') {
      const falta = T - soma(v);
      return falta ? { erro: 'Os valores não fecham com o total.', falta } : { partes: v };
    }
    if (g.modo === 'pct') {
      const falta = 10000 - soma(v);
      return falta ? { erro: 'As porcentagens não somam 100%.', falta } : { partes: repartir(T, v, g.id) };
    }
    return { partes: repartir(T, v, g.id) };
  }

  // Gasto em reais: quem pagou e quanto coube a cada um, com o mesmo total dos dois lados.
  function fechar(g) {
    const d = dividir(g);
    if (d.erro) return d;
    const pg = Object.fromEntries(Object.entries(g.pagou || {}).filter(([, x]) => x > 0));
    if (!Object.keys(pg).length) return { erro: 'Diga quem pagou.' };
    const falta = g.total - soma(pg);
    if (falta) return { erro: 'O que cada um pagou não fecha com o total.', falta, pagadores: true };
    const estrangeira = g.moeda && g.moeda !== 'BRL';
    if (estrangeira && !(g.cambio > 0)) return { erro: 'Digite a cotação da moeda.' };
    const base = estrangeira ? Math.round(g.total * g.cambio) : g.total;
    if (!(base > 0)) return { erro: 'Esse valor em reais dá zero.' };
    return { base, extra: d.extra, partes: repartir(base, d.partes, g.id), pagou: repartir(base, pg, g.id) };
  }

  function saldos(gastos, acertos, pessoas = []) {
    const s = Object.fromEntries(pessoas.map((p) => [p, 0]));
    const mais = (p, v) => { s[p] = (s[p] || 0) + v; };
    for (const g of gastos) {
      const f = fechar(g);
      if (f.erro) continue;
      for (const p in f.pagou) mais(p, f.pagou[p]);
      for (const p in f.partes) mais(p, -f.partes[p]);
    }
    for (const a of acertos) { mais(a.de, a.v); mais(a.para, -a.v); }
    return s;
  }

  // Menos transferências: primeiro casa valores iguais, depois o maior devedor com o maior credor.
  function simplificar(s) {
    const dev = [], cre = [], t = [];
    for (const p of Object.keys(s).sort()) if (s[p] < 0) dev.push({ p, v: -s[p] }); else if (s[p] > 0) cre.push({ p, v: s[p] });
    for (const d of dev) { const c = cre.find((x) => x.v === d.v && x.v); if (c) { t.push({ de: d.p, para: c.p, v: d.v }); d.v = c.v = 0; } }
    const maior = (l) => l.reduce((a, b) => (b.v > a.v ? b : a), { v: 0 });
    for (;;) {
      const d = maior(dev), c = maior(cre), v = Math.min(d.v, c.v);
      if (!v) break;
      t.push({ de: d.p, para: c.p, v }); d.v -= v; c.v -= v;
    }
    return t;
  }

  // Sem simplificar: cada um deve a quem de fato pagou por ele. Cada dívida diz de quais lançamentos veio.
  function abertas(gastos, acertos) {
    const m = new Map(), ch = (a, b) => (a < b ? a + '|' + b : b + '|' + a), sinal = (a, b) => (a < b ? 1 : -1);
    const quanto = (a, b) => (m.get(ch(a, b))?.v || 0) * sinal(a, b); // positivo: a deve a b
    const deve = (a, b, v, id) => { const k = ch(a, b), d = m.get(k) || { v: 0, itens: [] }, x = v * sinal(a, b); d.v += x; d.itens.push({ id, v: x }); m.set(k, d); };
    for (const g of gastos) if (!fechar(g).erro) for (const x of simplificar(saldos([g], []))) deve(x.de, x.para, x.v, g.id);
    // Um pagamento abate a dívida direta. Se foi pela conta simplificada, para alguém a quem a pessoa não devia direto,
    // abate pelo caminho (A deve a B, que deve a C: A paga C e as duas dívidas somem). O que sobrar vira crédito de quem pagou.
    const ordem = [...acertos].sort((a, b) => ((a.data || '') + '|' + a.id < (b.data || '') + '|' + b.id ? -1 : 1));
    for (const a of ordem) {
      let falta = a.v; const gente = [...new Set([...m.keys()].flatMap((k) => k.split('|')))].sort();
      while (falta > 0) {
        const veio = { [a.de]: '' }, fila = [a.de];
        while (fila.length && !(a.para in veio)) { const p = fila.shift(); for (const q of gente) if (q !== p && !(q in veio) && quanto(p, q) > 0) { veio[q] = p; fila.push(q); } }
        if (!(a.para in veio)) break;
        const passos = []; for (let q = a.para; q !== a.de; q = veio[q]) passos.push([veio[q], q]);
        const v = Math.min(falta, ...passos.map(([p, q]) => quanto(p, q))); for (const [p, q] of passos) deve(p, q, -v, a.id); falta -= v;
      }
      if (falta) deve(a.para, a.de, falta, a.id);
    }
    return [...m].filter(([, d]) => d.v).map(([k, d]) => { const [x, y] = k.split('|'), s = d.v > 0 ? 1 : -1; return { de: s > 0 ? x : y, para: s > 0 ? y : x, v: d.v * s, itens: d.itens.map((i) => ({ id: i.id, v: i.v * s })) }; });
  }
  const diretas = (gastos, acertos) => abertas(gastos, acertos).map(({ de, para, v }) => ({ de, para, v }));

  // ---- registros que viajam entre aparelhos ----
  const ID = /^[A-Za-z0-9_-]{1,40}$/;
  const txt = (x, n) => (typeof x === 'string' ? x.slice(0, n) : '');
  const int = (x) => (Number.isSafeInteger(x) && x >= 0 && x <= 1e11 ? x : 0);
  const mapa = (o) => { const r = {}; if (o && typeof o === 'object') for (const k of Object.keys(o).slice(0, 200)) if (ID.test(k) && k !== '__proto__' && int(o[k])) r[k] = o[k]; return r; };
  const lista = (a) => (Array.isArray(a) ? [...new Set(a.filter((x) => typeof x === 'string' && ID.test(x)))].slice(0, 200) : []);
  const MOEDAS = ['BRL', 'USD', 'EUR', 'ARS', 'CLP', 'UYU', 'PYG', 'PEN', 'COP', 'GBP'];

  // O que vem de fora (código colado, outro celular) só entra no formato certo.
  function limpar(r) {
    if (!r || typeof r !== 'object' || !ID.test(r.id) || !ID.test(r.tid) || !Number.isSafeInteger(r.u) || r.u < 1) return null;
    const b = { id: r.id, tid: r.tid, t: r.t, u: r.u, por: ID.test(r.por) ? r.por : '' };
    if (r.x) b.x = 1;
    const data = /^\d{4}-\d\d-\d\d$/.test(r.data) ? r.data : '2026-01-01';
    if (r.t === 'pessoa') return { ...b, nome: txt(r.nome, 40), pix: txt(r.pix, 80) };
    if (r.t === 'acerto') return ID.test(r.de) && ID.test(r.para) && r.de !== r.para && int(r.v) ? { ...b, de: r.de, para: r.para, v: r.v, data } : null;
    if (r.t !== 'gasto' || !['igual', 'valor', 'pct', 'partes', 'itens'].includes(r.modo)) return null;
    const d = r.div || {}, div = {};
    if (r.modo === 'igual') div.quem = lista(d.quem);
    else if (r.modo === 'itens') div.itens = (Array.isArray(d.itens) ? d.itens : []).slice(0, 100).map((i) => ({ n: txt(i?.n, 60), v: int(i?.v), quem: lista(i?.quem) }));
    else div.v = mapa(d.v);
    const g = { ...b, desc: txt(r.desc, 80), cat: txt(r.cat, 12), data, total: int(r.total), pagou: mapa(r.pagou), modo: r.modo, div };
    if (MOEDAS.includes(r.moeda) && r.moeda !== 'BRL') { g.moeda = r.moeda; g.cambio = Number.isFinite(r.cambio) && r.cambio > 0 && r.cambio < 1e5 ? r.cambio : 0; }
    return g;
  }
  // Recebe do banco. O banco é quem decide, menos no que este aparelho ainda não conseguiu mandar.
  function receber(regs, doBanco, pend) {
    let n = 0;
    for (const bruto of doBanco) {
      const r = limpar(bruto); if (!r || pend.has(r.id)) continue;
      const a = regs.get(r.id); if (!a || JSON.stringify(a) !== JSON.stringify(r)) { regs.set(r.id, r); n++; }
    }
    return n;
  }

  const DICAS = [['bebida', /\b(bar\b|barzinho|cervej|chop|drink|bebida|caipi|vinho|gelo|agua|refri|balada)/], ['mercado', /\b(mercad|supermerc|padaria|hortifruti|carne|churrasc|compras)/], ['hospedagem', /\b(hotel|pousada|airbnb|casa|aluguel|hosped|diaria|chale|hostel)/], ['transporte', /\b(uber|99|taxi|gasolina|combust|pedagio|estaciona|onibus|passagem|aviao|voo|carro|barca|balsa|alcool)/], ['passeio', /\b(passeio|ingresso|entrada|show|parque|trilha|museu|mergulho|barco|tour|festa)/], ['comida', /\b(almoco|janta|jantar|cafe|lanche|pizza|hamburg|restaurante|comida|sorvete|acai|ifood|pastel|marmita|peixe)/]];
  // Comida e bebida na mesma descrição ("almoço e cerveja") já marca as duas juntas.
  const PETISCO = /\b(churrasc|carne|petisc|porcao|porcoes|tira.?gosto)/;
  const categoria = (desc) => { const d = plano(desc), l = DICAS.filter(([, r]) => r.test(d)).map(([k]) => k); return /\bcomes e bebes\b/.test(d) || (l.includes('bebida') && (l.includes('comida') || PETISCO.test(d))) ? 'comebebe' : l[0] || 'outros'; };

  // ---- notificações: o texto do sininho e do aviso no celular é o mesmo ----
  const parteDe = (r, p) => { const f = r && !r.x && r.t === 'gasto' ? fechar(r) : { erro: 1 }; return f.erro ? [0, 0] : [f.partes[p] || 0, f.pagou[p] || 0]; };
  // tipo: 'novo', 'mudou' ou 'apagou'. Devolve null quando não é da conta dessa pessoa, ou quando foi ela mesma que lançou.
  function aviso(r, tipo, eu, nome) {
    if (!r || !eu || r.por === eu) return null; const quem = nome(r.por), oque = !r.desc || r.desc === 'Gasto' ? 'um gasto' : r.desc;
    if (r.t === 'acerto') {
      if (r.de !== eu && r.para !== eu) return null; const v = brl(r.v), linha = r.para === eu ? `${nome(r.de)} para você` : `você para ${nome(r.para)}`;
      if (tipo === 'apagou') return { titulo: `${quem} apagou um pagamento`, corpo: `${v}, ${linha}` };
      if (tipo === 'mudou') return { titulo: `${quem} mudou um pagamento`, corpo: `Agora: ${v}, ${linha}` };
      return r.para === eu ? { titulo: `${nome(r.de)} pagou você`, corpo: `${v} no acerto de contas` } : { titulo: `${quem} anotou seu pagamento`, corpo: `${v} para ${nome(r.para)}` };
    }
    if (r.t !== 'gasto') return null; const [parte, pagou] = parteDe({ ...r, x: 0 }, eu); if (!parte && !pagou) return null;
    if (tipo === 'apagou') return { titulo: `${quem} apagou ${oque}`, corpo: parte ? `Sua parte era ${brl(parte)}` : `Você tinha pago ${brl(pagou)}` };
    const corpo = pagou ? `Você pagou ${brl(pagou)}${parte ? `, sua parte é ${brl(parte)}` : ''}` : `Sua parte: ${brl(parte)}`;
    return { titulo: tipo === 'mudou' ? `${quem} mudou ${oque}` : pagou ? `${quem} lançou ${oque}` : `${quem} dividiu ${oque} com você`, corpo };
  }
  // O que o servidor avisa ao comparar como estava antes e como ficou. Mudança que não mexe com a pessoa não avisa.
  function mudanca(r, antes, eu, nome) {
    if (!r || r.por === eu) return null; if (!antes || antes.x) return r.x ? null : aviso(r, 'novo', eu, nome);
    if (r.x) return aviso({ ...antes, por: r.por }, 'apagou', eu, nome);
    if (r.t === 'acerto') return [r.de, r.para, r.v].join() === [antes.de, antes.para, antes.v].join() ? null : aviso(r, 'mudou', eu, nome);
    if (r.t !== 'gasto') return null; const a = parteDe(antes, eu), b = parteDe(r, eu); if (a.join() === b.join()) return null;
    if (!a[0] && !a[1]) return aviso(r, 'novo', eu, nome); if (!b[0] && !b[1]) return { titulo: `${nome(r.por)} tirou você de ${r.desc || 'um gasto'}`, corpo: 'Você não divide mais este gasto' };
    return aviso(r, 'mudou', eu, nome);
  }
  // O sininho: o que os outros lançaram com essa pessoa, do mais novo para o mais antigo. O número do lançamento guarda a hora em que ele nasceu.
  function sininho(regs, eu, nome, quantos = 40) {
    const l = []; for (const r of regs) {
      if (r.por === eu || (r.t !== 'gasto' && r.t !== 'acerto')) continue; const n = r.id.length > 15 ? parseInt(r.id.slice(9), 36) : 0, velho = n > 1.7e12 && n < 4e12 && r.u - n > 600000;
      if (r.x && !velho) continue; const a = aviso(r, r.x ? 'apagou' : velho ? 'mudou' : 'novo', eu, nome); if (a) l.push({ ...a, id: r.id, u: r.u, x: !!r.x, t: r.t });
    }
    return l.sort((a, b) => b.u - a.u).slice(0, quantos);
  }

  const plano = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const api = { soma, lerValor, brl, numero, repartir, dividir, fechar, saldos, simplificar, abertas, diretas, limpar, receber, categoria, plano, aviso, mudanca, sininho };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else raiz.Conta = api;
})(typeof self !== 'undefined' ? self : this);
