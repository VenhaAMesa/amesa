// À Mesa · ligação do site com o servidor (Apps Script) e com o login (Firebase Authentication, API REST)
window.G = { logado: false, deslogado: true, nome: '', av: '', avCor: '#2EB89E', mod: false, contaHref: 'Perfil.dc.html', contaHrefCel: 'Perfil-cel.dc.html', contaRotulo: 'Meu perfil' };
window.DADOS = {};
const API = (() => {
  const C = window.CONFIG || {};
  const FB = (C.firebaseBase || 'https://identitytoolkit.googleapis.com') + '/v1/';
  const TK = (C.tokenBase || 'https://securetoken.googleapis.com') + '/v1/token';
  const ler = (k, area) => { try { return JSON.parse((area || localStorage).getItem(k) || 'null'); } catch (e) { return null; } };
  const guardar = (k, v, area) => { try { const a = area || localStorage; if (v == null) a.removeItem(k); else a.setItem(k, JSON.stringify(v)); } catch (e) {} };
  let aparelho = ler('amesa-aparelho');
  if (!aparelho) { aparelho = Math.random().toString(36).slice(2) + Date.now().toString(36); guardar('amesa-aparelho', aparelho); }
  let sessao = ler('amesa-sessao');
  // Quem está logado fica guardado no aparelho: o topo do site aparece na hora e é conferido com o servidor por trás
  let eu = ler('amesa-eu');
  if (!sessao || !eu || eu.email !== sessao.email) eu = null;

  // ---------- Dados guardados no aparelho ----------
  // A página abre na hora com o que já foi visto e atualiza por trás. Qualquer gravação limpa tudo.
  const PREF = 'amesa-c:';
  const LEITURAS = { publico: 1, perfil: 1, eu: 1, buscar: 1, quizAbrir: 1, missaoFoto: 1, tabletLista: 1 };
  const ehLeitura = (acao) => !!LEITURAS[acao] || acao.indexOf('painel') === 0;
  const areaDe = (chave) => (chave === 'publico' ? localStorage : sessionStorage);
  const cacheLer = (chave) => { try { return ler(PREF + chave, areaDe(chave)); } catch (e) { return null; } };
  const cacheGuardar = (chave, v) => { try { guardar(PREF + chave, v, areaDe(chave)); } catch (e) {} };
  // manter: depois de uma gravação, os dados públicos continuam (aparecem na hora e se atualizam por trás)
  function cacheLimpar(manter) {
    const fica = manter ? [PREF + 'publico'] : [];
    [localStorage, sessionStorage].forEach((a) => { try { Object.keys(a).filter((k) => k.indexOf(PREF) === 0 && fica.indexOf(k) < 0).forEach((k) => a.removeItem(k)); } catch (e) {} });
  }
  // ---------- Barrinha de carregamento (o Mesaque correndo) ----------
  let pendentes = 0;
  function carga(n) { pendentes = Math.max(0, pendentes + n); try { window.dispatchEvent(new CustomEvent('amesa-carga', { detail: pendentes })); } catch (e) {} }
  async function comBarra(fn) { carga(1); try { return await fn(); } finally { carga(-1); } }
  const semHora = (j) => JSON.stringify(Object.assign({}, j, { agora: 0 }));
  /** Usa o que está guardado (se houver) e busca a versão nova; quando ela chega diferente, redesenha a página. */
  let vezAtual = 0; // a página mudou? então a resposta que chegar atrasada não mexe na página nova
  async function obter(chave, buscar, aplicar, fresco, vale) {
    const velho = fresco ? null : cacheLer(chave);
    const pedido = buscar().then((j) => { cacheGuardar(chave, j); return j; });
    if (!velho) { aplicar(await pedido); return; }
    aplicar(velho);
    pedido.then((j) => { if ((!vale || vale()) && semHora(j) !== semHora(velho)) { aplicar(j); if (window.REDESENHAR) window.REDESENHAR(); } })
      .catch((e) => { if (e && (e.codigo === 'permissao' || e.codigo === 'cadastro')) { cacheLimpar(); if (window.IR) window.IR('Inicio'); } });
  }

  const MSG_FB = {
    EMAIL_EXISTS: 'Este e-mail já tem conta no site. Use “Entrar” ou “Esqueci a senha”.',
    INVALID_LOGIN_CREDENTIALS: 'E-mail ou senha incorretos.', INVALID_PASSWORD: 'E-mail ou senha incorretos.', EMAIL_NOT_FOUND: 'E-mail ou senha incorretos.',
    INVALID_EMAIL: 'Confira o e-mail.', MISSING_PASSWORD: 'Digite a senha.', USER_DISABLED: 'Esta conta foi desativada. Fale com a secretaria.',
    TOO_MANY_ATTEMPTS_TRY_LATER: 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.',
    EXPIRED_OOB_CODE: 'Este link de nova senha já venceu. Peça outro em “Esqueci a senha”.', INVALID_OOB_CODE: 'Este link de nova senha já foi usado ou venceu. Peça outro em “Esqueci a senha”.',
    WEAK_PASSWORD: 'A senha precisa ter pelo menos 8 caracteres.', CREDENTIAL_TOO_OLD_LOGIN_AGAIN: 'Por segurança, saia e entre de novo antes de fazer isso.',
    TOKEN_EXPIRED: 'Sua sessão terminou. Entre de novo.', INVALID_ID_TOKEN: 'Sua sessão terminou. Entre de novo.'
  };
  function erroFb(j) {
    const cod = String((j && j.error && j.error.message) || '').split(' ')[0];
    const e = new Error(MSG_FB[cod] || 'Não consegui falar com o login agora. Tente de novo.');
    e.codigo = cod; return e;
  }
  async function fb(rota, corpo) {
    carga(1);
    try { return await fbSem(rota, corpo); } finally { carga(-1); }
  }
  async function fbSem(rota, corpo) {
    let r;
    try { r = await fetch(FB + rota + '?key=' + encodeURIComponent(C.firebaseApiKey || ''), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }); }
    catch (e) { throw new Error('Sem conexão com a internet. Tente de novo.'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw erroFb(j);
    return j;
  }
  function novaSessao(j) {
    sessao = { idToken: j.idToken || j.id_token, refreshToken: j.refreshToken || j.refresh_token, exp: Date.now() + (Number(j.expiresIn || j.expires_in) || 3600) * 1000, email: j.email || (sessao && sessao.email) || '' };
    guardar('amesa-sessao', sessao);
  }
  async function token() {
    if (!sessao) return '';
    if (sessao.exp - 120000 > Date.now()) return sessao.idToken;
    const r = await fetch(TK + '?key=' + encodeURIComponent(C.firebaseApiKey || ''), { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(sessao.refreshToken) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { sair(); throw new Error('Sua sessão terminou. Entre de novo.'); }
    novaSessao(j);
    return sessao.idToken;
  }
  /** Que dados uma página usa: a ação de leitura, onde guardar e onde pôr. Serve para pedir os dados novos junto com uma gravação. */
  function leituraDe(pagina) {
    const D = window.DADOS;
    const base = String(pagina || '').replace(/-cel$/, '');
    if ((base === 'Perfil' || base === 'Missoes') && sessao) return { acao: 'perfil', dados: {}, chave: 'perfil:' + sessao.email, aplicar: (j) => { D.perfil = j; } };
    if (PAINEL[base] && sessao) {
      const filtro = ler('amesa-painel-filtro', sessionStorage) || {};
      return { acao: PAINEL[base], dados: filtro, chave: 'painel:' + sessao.email + ':' + base + ':' + JSON.stringify(filtro), aplicar: (j) => { D.painel = j; } };
    }
    return null;
  }
  async function chamar(acao, dados, op) {
    if (!C.api || !/^https?:\/\//.test(C.api)) throw new Error('O endereço do servidor ainda não foi configurado (arquivo config.js).');
    const gravando = !ehLeitura(acao);
    if (gravando) carga(1);
    try {
    const le = op && op.recarregar ? leituraDe(op.recarregar) : null;
    let t = '';
    try { t = await token(); } catch (e) { t = ''; }
    let r;
    const corpo = { acao, dados: dados || {}, token: t, aparelho };
    if (le) corpo.depois = { acao: le.acao, dados: le.dados };
    try { r = await fetch(C.api, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(corpo) }); }
    catch (e) { throw new Error('Sem conexão com a internet. Confira e tente de novo.'); }
    const j = await r.json().catch(() => ({ ok: false, erro: 'O servidor não respondeu direito. Tente de novo.' }));
    if (j.ok && gravando) cacheLimpar(true);
    if (j.ok && le) {
      // os dados novos da página vieram junto; se o servidor ainda for o antigo, busca separado
      if (j.recarga) { cacheGuardar(le.chave, j.recarga); le.aplicar(j.recarga); }
      else { try { await carregar(op.recarregar, { fresco: true }); } catch (e) {} }
    }
    if (!j.ok) {
      const e = new Error(j.erro || 'Algo deu errado.'); e.codigo = j.codigo;
      if (j.codigo === 'login') { sair(); }
      throw e;
    }
    return j;
    } finally { if (gravando) carga(-1); }
  }
  /** Depois de salvar o perfil ou entrar na Corrida: o servidor já devolve a pessoa; não precisa perguntar de novo */
  function definirPessoa(p) {
    if (!sessao || !p) return;
    eu = Object.assign({}, eu || {}, { pessoa: p, email: sessao.email });
    guardar('amesa-eu', eu); atualizarG();
  }
  function avatarUrl(i) { const L = window.AV_URLS || []; return L.length ? L[(Math.abs(Number(i) || 0)) % L.length] : ''; }
  function corAv(i) { return ((window.AV_CORES || [])[Number(i) || 0] || ['', '#2EB89E'])[1]; }
  function atualizarG() {
    const p = eu && eu.pessoa;
    const mod = !!(p && (p.papel === 'admin' || p.papel === 'moderador'));
    Object.assign(window.G, {
      logado: !!sessao, deslogado: !sessao, mod,
      nome: p ? (p.apelido || p.primeiro) : (sessao ? 'Minha conta' : ''),
      av: p && p.foto && p.fotoStatus === 'aprovada' ? p.foto : avatarUrl(p ? p.avatar : 0), avCor: corAv(p ? p.cor : 0),
      contaHref: mod ? 'Painel.dc.html' : (p ? 'Perfil.dc.html' : 'Inscricao.dc.html'),
      contaHrefCel: mod ? 'Painel-cel.dc.html' : (p ? 'Perfil-cel.dc.html' : 'Inscricao-cel.dc.html'),
      contaRotulo: mod ? 'Painel da secretaria' : 'Meu perfil'
    });
    if (window.REDESENHAR) window.REDESENHAR();
  }
  async function carregarEu() {
    if (!sessao) { eu = null; atualizarG(); return null; }
    try { const j = await chamar('eu'); eu = { conta: j.conta, pessoa: j.pessoa, email: sessao ? sessao.email : '' }; guardar('amesa-eu', eu); }
    catch (e) { if (!sessao) eu = null; }
    atualizarG();
    return eu;
  }
  function sair() {
    sessao = null; eu = null; guardar('amesa-sessao', null); guardar('amesa-eu', null);
    Object.keys(window.DADOS).forEach((k) => { if (k !== 'publico') delete window.DADOS[k]; });
    cacheLimpar();
    atualizarG();
  }
  async function publico(forcar) {
    let out = null;
    await obter('publico', () => chamar('publico'), (j) => { out = j; window.DADOS.publico = j; }, forcar);
    return out;
  }

  const PAINEL = { Painel: 'painelResumo', 'Painel-aprovacoes': 'painelAprovacoes', 'Painel-chamada': 'painelChamada', 'Painel-pessoas': 'painelPessoas', 'Painel-corrida': 'painelCorrida', 'Painel-ministerios': 'painelMinisterios', 'Painel-config': 'painelConfig' };
  /** Busca os dados que a página usa. Devolve outra página quando precisa mandar a pessoa para lá (ex.: entrar). */
  async function carregar(pagina, op) {
    const D = window.DADOS, fresco = !!(op && op.fresco), vez = ++vezAtual, vale = () => vez === vezAtual;
    if (sessao && !eu) await carregarEu();
    const p = eu && eu.pessoa;
    if (pagina === 'Inicio' || pagina === 'Corrida') { await publico(fresco); return null; }
    if (pagina === 'Entrar') return p ? (G.mod ? 'Painel' : 'Perfil') : null;
    if (pagina === 'Inscricao') return p && p.corrida ? 'Perfil' : null;
    if (pagina === 'Perfil' || pagina === 'Missoes') {
      if (!sessao) { guardar('amesa-depois', pagina, sessionStorage); return 'Entrar'; }
      if (!p) return 'Inscricao';
      await obter('perfil:' + sessao.email, () => chamar('perfil'), (j) => { D.perfil = j; }, fresco, vale);
      return null;
    }
    if (PAINEL[pagina]) {
      if (!sessao) { guardar('amesa-depois', pagina, sessionStorage); return 'Entrar'; }
      if (!G.mod) return p ? 'Perfil' : 'Inscricao';
      const filtro = ler('amesa-painel-filtro', sessionStorage) || {};
      await obter('painel:' + sessao.email + ':' + pagina + ':' + JSON.stringify(filtro), () => chamar(PAINEL[pagina], filtro), (j) => { D.painel = j; }, fresco, vale);
      return null;
    }
    if (pagina === 'Quiz') {
      const ref = ler('amesa-quiz-ref', sessionStorage);
      if (!ref) return 'Chamada';
      try { D.quiz = await chamar('quizAbrir', { ref: ref.ref }); D.quiz.ref = ref.ref; D.quiz.aceiteAgora = !!ref.aceite; }
      catch (e) { if (e.codigo === 'ref') { guardar('amesa-quiz-ref', null, sessionStorage); return 'Chamada'; } throw e; }
      return null;
    }
    if (pagina === 'Quiz-fim') { D.fim = ler('amesa-quiz-fim', sessionStorage); return D.fim ? null : 'Chamada'; }
    if (pagina === 'Nova-senha') {
      const oob = ler('amesa-oob', sessionStorage) || sessionStorage.getItem('amesa-oob');
      D.oob = { codigo: oob || '', email: '', erro: '' };
      if (oob) { try { const j = await fb('accounts:resetPassword', { oobCode: oob }); D.oob.email = j.email || ''; } catch (e) { D.oob.erro = e.message; } }
      return null;
    }
    return null;
  }

  // ---------- Conta ----------
  async function entrar(email, senha) {
    const j = await fb('accounts:signInWithPassword', { email: String(email).trim(), password: senha, returnSecureToken: true });
    novaSessao(j); await carregarEu(); return eu;
  }
  async function criarConta(email, senha) {
    const j = await fb('accounts:signUp', { email: String(email).trim(), password: senha, returnSecureToken: true });
    novaSessao(j); return j;
  }
  async function esqueci(email) { await fb('accounts:sendOobCode', { requestType: 'PASSWORD_RESET', email: String(email).trim() }); }
  async function novaSenha(oob, senha) { const j = await fb('accounts:resetPassword', { oobCode: oob, newPassword: senha }); sessionStorage.removeItem('amesa-oob'); return j; }
  async function excluirConta() { try { await fb('accounts:delete', { idToken: await token() }); } catch (e) {} sair(); }
  function depois() { const d = ler('amesa-depois', sessionStorage); guardar('amesa-depois', null, sessionStorage); return d; }

  // ---------- Fotos: reduz no aparelho antes de enviar ----------
  function comprimirFoto(arquivo, lado, quadrada) {
    return new Promise((ok, falha) => {
      if (!arquivo || !/^image\//.test(arquivo.type)) { falha(new Error('Escolha uma foto (JPG ou PNG).')); return; }
      const img = new Image();
      const url = URL.createObjectURL(arquivo);
      img.onload = () => {
        let w = img.naturalWidth, h = img.naturalHeight, sx = 0, sy = 0, sw = w, sh = h;
        if (quadrada) { const m = Math.min(w, h); sx = (w - m) / 2; sy = (h - m) / 2; sw = sh = m; w = h = Math.min(lado, m); }
        else { const f = Math.min(1, lado / Math.max(w, h)); w = Math.round(w * f); h = Math.round(h * f); }
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
        URL.revokeObjectURL(url);
        ok(c.toDataURL('image/jpeg', quadrada ? 0.82 : 0.8));
      };
      img.onerror = () => { URL.revokeObjectURL(url); falha(new Error('Não consegui abrir esta foto. Tente outra.')); };
      img.src = url;
    });
  }

  async function iniciar() {
    if (sessao && eu) { atualizarG(); carregarEu().catch(() => {}); return; } // abre na hora e confere por trás
    try { await carregarEu(); } catch (e) {}
  }

  return {
    iniciar, carregar, chamar, publico, definirPessoa, comBarra, carga, entrar, criarConta, esqueci, novaSenha, excluirConta, sair, depois, comprimirFoto,
    avatarUrl, corAv, eu: () => eu, logado: () => !!sessao, recarregarEu: carregarEu,
    guardarSessao: (k, v) => guardar(k, v, sessionStorage), lerSessao: (k) => ler(k, sessionStorage)
  };
})();
window.API = API;
