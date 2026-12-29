// Guarda o app no aparelho para abrir sem internet.
// Ao mudar qualquer arquivo do app, troque a versão abaixo para o tablet baixar a nova.
const VERSAO = 'amesa-quiz-teste-v16';
const ARQUIVOS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './qrcode.js',
  './img/logo-branco.png',
  './img/mesaque-bora-responder.webp',
  './img/mesaque-resposta-registrada.webp',
  './img/mesaque-to-de-olho.webp',
  './img/mesaque-ja-respondeu.webp',
  './img/icone-192.png',
  './img/icone-512.png',
  './img/icone-maskable-512.png',
  './img/icone-apple-180.png'
];
const FONTES = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (e) => {
  // config.js fica na pasta do site (um nível acima): guarda se existir, sem travar a instalação se não existir
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(ARQUIVOS).then(() => c.add('../config.js').catch(() => {}))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n !== VERSAO).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return; // envios para a planilha nunca passam pelo cache
  const url = new URL(req.url);

  // Fontes do Google: usa a cópia guardada e atualiza quando houver internet
  if (FONTES.includes(url.hostname)) {
    e.respondWith(
      caches.open(VERSAO).then((c) =>
        c.match(req).then((guardada) => {
          const daRede = fetch(req).then((r) => { c.put(req, r.clone()); return r; }).catch(() => guardada);
          return guardada || daRede;
        })
      )
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Endereço do servidor (config.js): primeiro a internet, para pegar mudanças; sem internet, a cópia guardada
  if (url.pathname.endsWith('/config.js')) {
    e.respondWith(fetch(req).then((r) => { if (r && r.ok) caches.open(VERSAO).then((c) => c.put(req, r.clone())); return r; }).catch(() => caches.match(req)));
    return;
  }

  // Abrir o app: tenta a versão nova por até 3 s; sem internet (ou internet ruim), usa a guardada
  if (req.mode === 'navigate') {
    e.respondWith(
      new Promise((ok) => {
        let feito = false;
        const daCache = () => caches.match('./index.html').then((r) => { if (!feito) { feito = true; ok(r || fetch(req)); } });
        const t = setTimeout(daCache, 3000);
        fetch(req).then((r) => {
          if (r && r.ok) caches.open(VERSAO).then((c) => c.put('./index.html', r.clone()));
          clearTimeout(t); if (!feito) { feito = true; ok(r); }
        }).catch(() => { clearTimeout(t); daCache(); });
      })
    );
    return;
  }

  // Demais arquivos do app: primeiro o que está guardado
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((guardada) => guardada || fetch(req).catch(() => Response.error()))
  );
});
