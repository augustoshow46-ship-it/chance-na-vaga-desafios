/* Service worker dos avisos (Web Push) — Área do Participante.
   Só mostra a notificação que o servidor mandar e abre a Área no
   toque. Nenhum dado pessoal fica guardado aqui. */
self.addEventListener('push', (event) => {
  let dados = { titulo: 'Chance na Vaga', corpo: 'Tem novidade no seu currículo. Toque para acompanhar.' };
  try {
    if (event.data) dados = Object.assign({}, dados, event.data.json());
  } catch (e) { /* corpo fora do formato: usa o padrão */ }
  event.waitUntil(self.registration.showNotification(dados.titulo, {
    body: dados.corpo,
    data: { url: '/participante/' },
  }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/participante/';
  event.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then((lista) => {
    for (const c of lista) {
      if (c.url.includes('/participante/') && 'focus' in c) return c.focus();
    }
    if (clients.openWindow) return clients.openWindow(url);
    return undefined;
  }));
});
