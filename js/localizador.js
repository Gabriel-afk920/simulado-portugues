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

  function buscar(consulta, temas) {
    const termos = normalizar(consulta).split(/\s+/).filter(x => x.length > 1);
    const achados = [];
    let total = 0;
    if (!termos.length) return { termos, achados, total };
    TEMAS.forEach(t => {
      if (!t.teoria || (t.subtemas && t.subtemas.length)) return;
      if (temas && !temas.includes(t.id)) return;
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

  // pinta só as palavras buscadas, sem alterar o HTML da teoria (que pode ser salvo na edição)
  function destacarPalavras(el, termos) {
    if (!window.Highlight || !CSS.highlights) return;
    const faixas = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let no = walker.nextNode(); no; no = walker.nextNode()) {
      const norm = no.data.split('').map(c => normalizar(c)[0] || c).join('');
      termos.forEach(x => {
        for (let i = norm.indexOf(x); i >= 0; i = norm.indexOf(x, i + x.length)) {
          const f = document.createRange();
          f.setStart(no, i);
          f.setEnd(no, i + x.length);
          faixas.push(f);
        }
      });
    }
    CSS.highlights.set('localizador', new Highlight(...faixas));
    return faixas[0];
  }

  function limparDestaque() {
    document.querySelectorAll('.loc-alvo').forEach(el => el.classList.remove('loc-alvo'));
    if (window.CSS && CSS.highlights) CSS.highlights.delete('localizador');
  }

  function irAte(tema, texto, termos, telaOrigem) {
    let raiz;
    if (telaOrigem === 'teoria-panel') {
      raiz = Array.from(document.querySelectorAll('#teoria-panel-body .teoria-body'))
        .find(el => el.dataset.temaId === tema.id);
      if (!raiz) raiz = document.getElementById('teoria-panel-body');
    } else {
      if (telaOrigem !== 'screen-study-content') {
        origemTeoria = telaOrigem;
        abrirTeoria(tema.id);
      }
      raiz = document.querySelector('#teoria-container .teoria-body');
    }
    const corpo = raiz;
    if (!corpo) return;
    const alvo = Array.from(corpo.querySelectorAll(SELETOR))
      .find(el => !el.querySelector(SELETOR) && textoDe(el) === texto);
    if (!alvo) return;
    limparDestaque();
    alvo.classList.add('loc-alvo');
    const primeira = destacarPalavras(alvo, termos);
    alvo.scrollIntoView({ block: 'start' });
    // parágrafo longo: desce até a própria palavra ficar à vista
    if (primeira) {
      const sobra = primeira.getBoundingClientRect().top - window.innerHeight * 0.6;
      if (sobra > 0) {
        if (telaOrigem === 'teoria-panel') document.getElementById('teoria-panel-body').scrollTop += sobra;
        else window.scrollBy(0, sobra);
      }
    }
  }

  // temas exibidos no painel do simulado
  const temasDoPainel = () => Array.from(document.querySelectorAll('#teoria-panel-body .teoria-body'))
    .map(el => el.dataset.temaId);

  function criar(telaId, antesDe, dica) {
    const tela = document.getElementById(telaId);
    if (!tela) return;
    const antes = antesDe ? document.getElementById(antesDe) : tela.firstElementChild;
    const noPainel = telaId === 'teoria-panel';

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
      limparDestaque();
      lista.hidden = false;
      const temas = noPainel ? temasDoPainel() : noTema && temaAtual ? [temaAtual.id] : null;
      const { termos, achados, total } = buscar(campo.value, temas);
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
        item.addEventListener('click', () => {
          // recolhe a lista para o trecho ficar visível; tocar no campo reabre
          lista.hidden = true;
          campo.blur();
          irAte(tema, bloco.texto, termos, telaId);
        });
        lista.appendChild(item);
      });
    }

    campo.addEventListener('focus', () => { lista.hidden = false; });

    campo.addEventListener('input', () => {
      clearTimeout(espera);
      espera = setTimeout(atualizar, 250);
    });

    // dentro do tema: ao trocar de tema, a busca anterior não vale mais
    if (noTema || noPainel) {
      new MutationObserver(() => {
        clearTimeout(espera);
        campo.value = '';
        limparResultados();
      }).observe(document.getElementById(noPainel ? 'teoria-panel-body' : 'teoria-container'), { childList: true });
    }
  }

  criar('screen-materia-estudar', null, '🔎 Buscar em toda a teoria');
  criar('screen-study-topics', null, '🔎 Buscar em toda a teoria');
  criar('screen-study-content', null, '🔎 Buscar neste tema');
  criar('teoria-panel', 'teoria-panel-body', '🔎 Buscar nesta teoria');

  // antes de editar a teoria, tira o contorno para não ser salvo junto
  document.addEventListener('click', e => {
    if (e.target.closest('#btn-editar-teoria, .btn-editar-secao-teoria')) limparDestaque();
  }, true);
})();
