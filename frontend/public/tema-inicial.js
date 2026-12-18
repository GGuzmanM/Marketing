// Aplica el tema guardado antes de pintar la pantalla, para que no parpadee al abrir.
// Va en un archivo aparte porque el servidor no permite scripts escritos dentro de la página.
(function () {
  try {
    var t = localStorage.getItem('mkt_tema');
    if (t === 'claro' || t === 'oscuro') document.documentElement.dataset.tema = t;
    if (localStorage.getItem('mkt_personajes') === 'no') document.documentElement.dataset.personajes = 'no';
    var osc = t === 'oscuro' || (!t && matchMedia('(prefers-color-scheme:dark)').matches);
    var m = document.querySelector('meta[name="theme-color"]');
    if (m && osc) m.content = '#12161b';
  } catch (e) { /* sin almacenamiento local: se usa el tema del equipo */ }
})();
