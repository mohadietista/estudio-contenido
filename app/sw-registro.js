// El service worker solo se registra con https (en el Mac, con http://127.0.0.1, no hace falta y estorba al probar).
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
