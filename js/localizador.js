// ══════════════════════════════════════════════════════════
//  LOCALIZADOR DA TEORIA — busca por palavras-chave
//  Nas listas (matérias/temas) procura em todos os temas; dentro de um tema,
//  só nele. Todas as palavras precisam estar no mesmo parágrafo/item/linha;
//  acentos e maiúsculas são ignorados.
// ══════════════════════════════════════════════════════════
(function () {
  const SELETOR = 'h2,h3,h4,p,li,tr';
  const MAX_RESULTADOS = 50;
  const cache = new Map(); // id do tema -> { html, blocos }

  const normalizar = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const limpar = s => s.replace(/\s+/g, ' ').trim();
  const escapar = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const textoDe = el => limpar(el.tagName === 'TR'
    ? Array.from(el.cells).map(c => c.textContent).join(' | ')
    : el.textContent);

  function blocosDoTema(t) {
    const html = _teoriaEditsCache[t.id] || t.teoria;
    const salvo = cache.get(t.id);
    if (salvo && salvo.html === html) return salvo.blocos;

    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    const blocos = [];
    let secao = '';
    tpl.content.querySelectorAll(SELETOR).forEach(el => {
      // <li>/<tr> que contêm outros blocos: fica só o bloco interno
      if (el.querySelector(SELETOR)) return;
      const texto = textoDe(el);
      if (!texto) return;
      if (/^H\d$/.test(el.tagName)) secao = texto;
      blocos.push({ texto, norm: normalizar(texto), secao });
    });
    cache.set(t.id, { html, blocos });
    return blocos;
  }

  function buscar(consulta, temaId) {
    const termos = normalizar(consulta).split(/\s+/).filter(x => x.length > 1);
    const achados = [];
    let total = 0;
    if (!termos.length) return { termos, achados, total };
    TEMAS.forEach(t => {
      if (!t.teoria || (t.subtemas && t.subtemas.length)) return;
      if (temaId && t.id !== temaId) return;
      blocosDoTema(t).forEach(b => {
        if (!termos.every(x => b.norm.includes(x))) return;
        total++;
        if (achados.length < MAX_RESULTADOS) achados.push({ tema: t, bloco: b });
      });
    });
    return { termos, achados, total };
  }

  // trecho em volta do 1º termo, com os termos destacados
  function trecho(texto, termos) {
    // normaliza caractere a caractere para manter as posições do texto original
    const norm = Array.from(texto, c => normalizar(c)[0] || c).join('');
    const chars = Array.from(texto);
    const inicio = Math.max(0, norm.indexOf(termos[0]) - 70);
    const fim = Math.min(chars.length, inicio + 220);
    const marcado = new Array(chars.length).fill(false);
    termos.forEach(x => {
      for (let i = norm.indexOf(x); i >= 0; i = norm.indexOf(x, i + x.length)) {
        marcado.fill(true, i, i + x.length);
      }
    });
    let html = '';
    for (let i = inicio; i < fim; i++) {
      if (marcado[i] && (i === inicio || !marcado[i - 1])) html += '<mark>';
      html += escapar(chars[i]);
      if (marcado[i] && (i === fim - 1 || !marcado[i + 1])) html += '</mark>';
    }
    return (inicio > 0 ? '…' : '') + html + (fim < chars.length ? '…' : '');
  }

  function irAte(tema, texto, telaOrigem) {
    if (telaOrigem !== 'screen-study-content') {
      origemTeoria = telaOrigem;
      abrirTeoria(tema.id);
    }
    const corpo = document.querySelector('#teoria-container .teoria-body');
    if (!corpo) return;
    const alvo = Array.from(corpo.querySelectorAll(SELETOR))
      .find(el => !el.querySelector(SELETOR) && textoDe(el) === texto);
    if (!alvo) return;
    corpo.querySelectorAll('.loc-alvo').forEach(el => el.classList.remove('loc-alvo'));
    alvo.classList.add('loc-alvo');
    alvo.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function criar(telaId, antesDeId, dica) {
    const tela = document.getElementById(telaId);
    const antes = document.getElementById(antesDeId);
    if (!tela || !antes) return;

    const caixa = document.createElement('div');
    caixa.className = 'localizador';
    caixa.innerHTML = `
      <input type="search" class="loc-campo" placeholder="${dica}" aria-label="${dica}" autocomplete="off">
      <div class="loc-info" aria-live="polite"></div>
      <div class="loc-lista"></div>`;
    tela.insertBefore(caixa, antes);

    const campo = caixa.querySelector('.loc-campo');
    const info = caixa.querySelector('.loc-info');
    const lista = caixa.querySelector('.loc-lista');
    const noTema = telaId === 'screen-study-content';
    let espera;

    function limparResultados() { info.textContent = ''; lista.innerHTML = ''; }

    function atualizar() {
      limparResultados();
      const temaId = noTema && temaAtual ? temaAtual.id : null;
      const { termos, achados, total } = buscar(campo.value, temaId);
      if (!termos.length) return;
      info.textContent = !total ? 'Nada encontrado.'
        : total > achados.length ? `${total} trechos — mostrando ${achados.length}. Acrescente palavras para refinar.`
        : `${total} trecho(s) encontrado(s).`;
      achados.forEach(({ tema, bloco }) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'loc-item';
        const titulo = [noTema ? '' : `${tema.icon} ${tema.nome}`, bloco.secao].filter(Boolean).join(' › ');
        item.innerHTML = `<div class="loc-titulo">${escapar(titulo)}</div><div class="loc-trecho">${trecho(bloco.texto, termos)}</div>`;
        item.addEventListener('click', () => irAte(tema, bloco.texto, telaId));
        lista.appendChild(item);
      });
    }

    campo.addEventListener('input', () => {
      clearTimeout(espera);
      espera = setTimeout(atualizar, 250);
    });

    // dentro do tema: ao trocar de tema, a busca anterior não vale mais
    if (noTema) {
      new MutationObserver(() => {
        const id = temaAtual && temaAtual.id;
        if (caixa.dataset.tema !== id) {
          caixa.dataset.tema = id;
          campo.value = '';
          limparResultados();
        }
      }).observe(document.getElementById('teoria-container'), { childList: true });
    }
  }

  criar('screen-materia-estudar', 'materia-estudar-grid', '🔎 Buscar em toda a teoria');
  criar('screen-study-topics', 'study-tema-grid', '🔎 Buscar em toda a teoria');
  criar('screen-study-content', 'teoria-container', '🔎 Buscar neste tema');
})();
