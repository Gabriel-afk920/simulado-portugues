// ══════════════════════════════════════════════════════════
//  LOCALIZADOR DA TEORIA — índice e busca por assunto
//  Índice de assuntos (matéria › tema › título). Ao digitar, procura primeiro
//  nos assuntos (ex.: "decreto 1171"); a busca no texto fica como 2ª opção.
//  Nas listas vale para todos os temas; dentro de um tema, só nele.
//  Acentos, maiúsculas e ponto em números são ignorados.
// ══════════════════════════════════════════════════════════
(function () {
  const SELETOR = 'h2,h3,h4,p,li,tr';
  const MAX_RESULTADOS = 50;
  const cache = new Map(); // id do tema -> { html, blocos }

  const normalizar = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  // "1.171" e "1171" são a mesma coisa
  const chave = s => normalizar(s).replace(/(\d)\.(?=\d)/g, '$1');
  const GENERICO = /^(objetivos?|pontos? criticos?.*|conceitos?( fundamentais)?|temas correlatos|resumo.*|atencao.*|exemplos?.*|dicas?.*|introducao|abrangencia|objetivo e abrangencia)$/;
  // posições das palavras buscadas no texto original (aceita "1171" em "1.171")
  function posicoes(norm, termos) {
    const achadas = [];
    termos.forEach(x => {
      const re = new RegExp(x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/(\d)(?=\d)/g, '$1\\.?'), 'g');
      for (const m of norm.matchAll(re)) achadas.push([m.index, m.index + m[0].length]);
    });
    return achadas.sort((a, b) => a[0] - b[0]);
  }
  const termosDe = consulta => chave(consulta).split(/\s+/).filter(x => x.length > 1);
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
      // parágrafo que começa com "Assunto — Lei/Decreto/art." também é assunto
      const forte = el.querySelector(':scope > strong, :scope > a + strong');
      const rotulo = forte && texto.startsWith(limpar(forte.textContent)) ? limpar(forte.textContent) : '';
      const referencia = /—/.test(rotulo) && /\b(decreto|lei|art\.|constituicao|resolucao|exposicao de motivos)/.test(normalizar(rotulo))
        && rotulo.length <= 160 ? rotulo.replace(/\s*:$/, '') : '';
      blocos.push({ texto, norm: chave(texto), secao, nivel: el.tagName, referencia });
    });
    cache.set(t.id, { html, blocos });
    return blocos;
  }

  const temasComTeoria = temas => TEMAS.filter(t =>
    t.teoria && !(t.subtemas && t.subtemas.length) && (!temas || temas.includes(t.id)));

  // títulos da teoria que servem de assunto
  function assuntosDoTema(t) {
    const vistos = new Set([chave(t.nome)]);
    const achados = [];
    blocosDoTema(t).forEach(b => {
      const titulo = b.referencia || (/^H\d$/.test(b.nivel)
        // sem numeração, setas e "(universo completo)"
        ? b.texto.replace(/^(\d+\.\s*|▸\s*)/, '').replace(/\s*\(universo completo\)/i, '') : '');
      if (!titulo) return;
      if (b.nivel === 'H4' && !/\b(lei|decreto|resolucao)\b/.test(b.norm)) return;
      const k = chave(titulo);
      if (vistos.has(k) || GENERICO.test(k)) return;
      vistos.add(k);
      achados.push({ tema: t, texto: b.texto, titulo, referencia: !!b.referencia });
    });
    return achados;
  }

  function buscarAssuntos(termos, temas) {
    const achados = [];
    temasComTeoria(temas).forEach(t => {
      const doTema = [{ tema: t, texto: null, titulo: t.nome }, ...assuntosDoTema(t)];
      doTema.forEach(a => {
        const alvo = chave(a.titulo + ' ' + t.nome);
        if (!termos.every(x => posicoes(alvo, [x]).length)) return;
        // quanto mais palavras no próprio título, mais acima
        const peso = termos.filter(x => posicoes(chave(a.titulo), [x]).length).length;
        if (peso) achados.push({ ...a, peso });
      });
    });
    // títulos antes das referências de item/artigo
    return achados.sort((a, b) => b.peso - a.peso || !!a.referencia - !!b.referencia || a.titulo.length - b.titulo.length);
  }

  function buscar(consulta, temas) {
    const termos = termosDe(consulta);
    const achados = [];
    let total = 0;
    if (!termos.length) return { termos, achados, total };
    TEMAS.forEach(t => {
      if (!t.teoria || (t.subtemas && t.subtemas.length)) return;
      if (temas && !temas.includes(t.id)) return;
      blocosDoTema(t).forEach(b => {
        if (!termos.every(x => posicoes(b.norm, [x]).length)) return;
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
    const achadas = posicoes(norm, termos);
    const inicio = Math.max(0, (achadas.length ? achadas[0][0] : 0) - 70);
    const fim = Math.min(chars.length, inicio + 220);
    const marcado = new Array(chars.length).fill(false);
    achadas.forEach(([de, ate]) => marcado.fill(true, de, ate));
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
      posicoes(norm, termos).forEach(([de, ate]) => {
        const f = document.createRange();
        f.setStart(no, de);
        f.setEnd(no, ate);
        faixas.push(f);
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
    if (texto === null) { // tema inteiro: começa do topo
      limparDestaque();
      if (telaOrigem === 'teoria-panel') corpo.closest('.teoria-panel-tema')?.scrollIntoView({ block: 'start' });
      else window.scrollTo(0, 0);
      return;
    }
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
      <button type="button" class="loc-indice" aria-expanded="false">📚 Índice de assuntos</button>
      <div class="loc-info" aria-live="polite"></div>
      <div class="loc-lista"></div>`;
    tela.insertBefore(caixa, antes);

    const campo = caixa.querySelector('.loc-campo');
    const info = caixa.querySelector('.loc-info');
    const lista = caixa.querySelector('.loc-lista');
    const indice = caixa.querySelector('.loc-indice');
    const noTema = telaId === 'screen-study-content';
    let espera;
    const temasDaqui = () => noPainel ? temasDoPainel() : noTema && temaAtual ? [temaAtual.id] : null;

    function botao(classe, html, aoTocar) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = classe;
      b.innerHTML = html;
      b.addEventListener('click', aoTocar);
      return b;
    }

    // recolhe a lista para o trecho ficar visível; tocar no campo reabre
    function abrir(tema, texto, termos) {
      lista.hidden = true;
      campo.blur();
      irAte(tema, texto, termos, telaId);
    }

    const itemAssunto = (a, comTema) => botao('loc-item loc-assunto',
      (comTema && a.texto !== null ? `<div class="loc-titulo">${escapar(a.tema.icon + ' ' + a.tema.nome)}</div>` : '') +
      `<div class="loc-trecho">${a.referencia ? '⚖️ ' : ''}${escapar(a.titulo)}</div>`,
      () => abrir(a.tema, a.texto, []));

    function grupo(rotulo, aoAbrir) {
      const d = document.createElement('details');
      d.className = 'loc-grupo';
      const s = document.createElement('summary');
      s.textContent = rotulo;
      d.appendChild(s);
      // monta o conteúdo só quando abre
      d.addEventListener('toggle', () => { if (d.open && d.childElementCount === 1) aoAbrir(d); });
      return d;
    }

    function mostrarIndice() {
      limparResultados();
      lista.hidden = false;
      indice.setAttribute('aria-expanded', 'true');
      const temas = temasDaqui();
      if (temas) { // dentro de um tema ou do painel
        temasComTeoria(temas).forEach(t => assuntosDoTema(t).forEach(a => lista.appendChild(itemAssunto(a, temas.length > 1))));
        return;
      }
      const edital = typeof EDITAL_BACEN_2026 !== 'undefined' ? EDITAL_BACEN_2026 : {};
      const grupoTema = t => grupo(`${t.icon} ${t.nome}`, dt => {
        dt.appendChild(botao('loc-item loc-assunto', '<div class="loc-trecho">Abrir o tema completo</div>', () => abrir(t, null, [])));
        assuntosDoTema(t).forEach(a => dt.appendChild(itemAssunto(a, false)));
      });
      const secao = rotulo => {
        const h = document.createElement('div');
        h.className = 'loc-secao';
        h.textContent = rotulo;
        lista.appendChild(h);
      };
      const juntar = (rotulo, temasDoGrupo) => {
        if (temasDoGrupo.length) {
          lista.appendChild(grupo(`${rotulo} (${temasDoGrupo.length})`, d => temasDoGrupo.forEach(t => d.appendChild(grupoTema(t)))));
        }
      };
      const disciplinas = [...new Set(Object.values(edital))];
      if (disciplinas.length) {
        secao('📋 Edital BACEN 2026 — Técnico');
        disciplinas.forEach(d => juntar(d, temasComTeoria().filter(t => edital[t.id] === d)));
        secao('Todas as matérias');
      }
      MATERIAS.forEach(m => juntar(`${m.icon} ${m.nome}`,
        temasComTeoria().filter(t => (t.materia || 'portugues') === m.id)));
    }

    function limparResultados() {
      info.textContent = '';
      lista.innerHTML = '';
      indice.setAttribute('aria-expanded', 'false');
    }

    function atualizar() {
      limparResultados();
      limparDestaque();
      lista.hidden = false;
      const termos = termosDe(campo.value);
      if (!termos.length) return;
      const assuntos = buscarAssuntos(termos, temasDaqui());
      if (!assuntos.length) return mostrarTexto();
      info.textContent = `${assuntos.length} assunto(s)` + (assuntos.length > MAX_RESULTADOS ? ` — mostrando ${MAX_RESULTADOS}` : '');
      assuntos.slice(0, MAX_RESULTADOS).forEach(a => lista.appendChild(itemAssunto(a, !noTema)));
      const { total } = buscar(campo.value, temasDaqui());
      if (total) lista.appendChild(botao('loc-texto', `🔎 Procurar no texto (${total} trechos)`, mostrarTexto));
    }

    function mostrarTexto() {
      limparResultados();
      const { termos, achados, total } = buscar(campo.value, temasDaqui());
      info.textContent = !total ? 'Nada encontrado.'
        : total > achados.length ? `${total} trechos — mostrando ${achados.length}. Acrescente palavras para refinar.`
        : `${total} trecho(s) encontrado(s).`;
      achados.forEach(({ tema, bloco }) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'loc-item';
        const titulo = [noTema ? '' : `${tema.icon} ${tema.nome}`, bloco.secao].filter(Boolean).join(' › ');
        item.innerHTML = `<div class="loc-titulo">${escapar(titulo)}</div><div class="loc-trecho">${trecho(bloco.texto, termos)}</div>`;
        item.addEventListener('click', () => abrir(tema, bloco.texto, termos));
        lista.appendChild(item);
      });
    }

    indice.addEventListener('click', () => {
      clearTimeout(espera);
      // 2º toque fecha
      if (indice.getAttribute('aria-expanded') === 'true' && !lista.hidden) return limparResultados();
      campo.value = '';
      limparDestaque();
      mostrarIndice();
    });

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

  criar('screen-materia-estudar', null, '🔎 Assunto (ex.: decreto 1171)');
  criar('screen-study-topics', null, '🔎 Assunto (ex.: decreto 1171)');
  criar('screen-study-content', null, '🔎 Assunto neste tema');
  criar('teoria-panel', 'teoria-panel-body', '🔎 Assunto nesta teoria');

  // antes de editar a teoria, tira o contorno para não ser salvo junto
  document.addEventListener('click', e => {
    if (e.target.closest('#btn-editar-teoria, .btn-editar-secao-teoria')) limparDestaque();
  }, true);
})();
