// Variação de Margens: consulta da margem praticada por categoria,
// subcategoria, família ou produto. Somente leitura (sem criar/editar/excluir).
import { listar, listarTudo } from '../api.js?v=20261210a';
import * as ui from '../ui.js?v=20261210a';
import { MODOS, fmtPct, agregar, filtrarLinhas, opcoesCascata } from '../logica.js?v=20261210a';

const esc = ui.esc;

const TAMANHO = 100; // linhas por página, com "Carregar mais"
const COLUNAS_VARIACAO_MARGENS =
  'produto_id,sku,descricao,categoria,subcategoria,familia,valor_venda,valor_lucro,' +
  'margem_total,margem_menor_loja,margem_maior_loja,margem_media_loja,n_lojas';

export async function render(raiz, ctx) {
  ctx.setTitulo('Variação de Margens');

  // Estado
  let dados = [];
  let modo = 'categoria';
  let fCategoria = '';
  let fSubcategoria = '';
  let fFamilia = '';
  let termo = '';
  let campoBusca = 'todos'; // todos | sku | ean | descricao
  let eanSkus = new Set();
  let exibir = TAMANHO;
  let buscaId = 0;

  raiz.innerHTML = `
    <div class="cartao">
      <div class="cartao-topo"><h2>Carregando dados…</h2></div>
      <p class="sub">Buscando as margens de todos os produtos com venda mensal. Isso pode levar alguns segundos.</p>
    </div>`;

  try {
    // ~18,5 mil linhas: percorre as páginas de 1000 do PostgREST.
    dados = await listarTudo('variacao_margens', {
      select: COLUNAS_VARIACAO_MARGENS, ordem: 'descricao',
    });
  } catch (erro) {
    raiz.innerHTML = `<div class="cartao"><h2>Não foi possível carregar</h2>
      <p class="sub">${esc(erro.message)}</p>
      <p class="sub">A tabela <span class="mono">variacao_margens</span> precisa existir no Supabase
      e estar liberada para leitura do usuário logado.</p></div>`;
    return;
  }

  // ---------- montagem da tela ----------
  raiz.innerHTML = `
    <div class="cartao">
      <div class="seletor-modo" role="tablist" aria-label="Visualizar por">
        ${MODOS.map((m) => `<button type="button" class="modo ${m.id === modo ? 'ativo' : ''}"
          data-modo="${m.id}" role="tab">${esc(m.rotulo)}</button>`).join('')}
      </div>

      <div class="grade grade-3" style="max-width:1100px;margin-top:16px">
        <label class="campo"><span>Categoria</span>
          <select id="f-categoria"><option value="">Todas</option></select></label>
        <label class="campo"><span>Subcategoria</span>
          <select id="f-subcategoria"><option value="">Todas</option></select></label>
        <label class="campo"><span>Família</span>
          <select id="f-familia"><option value="">Todas</option></select></label>
        <label class="campo"><span>Buscar produto</span>
          <input type="search" id="f-busca" placeholder="SKU, EAN ou descrição"></label>
        <label class="campo"><span>Consultar por</span>
          <select id="f-campo">
            <option value="todos" selected>Nenhum (todos os campos)</option>
            <option value="sku">SKU</option>
            <option value="ean">EAN</option>
            <option value="descricao">Descrição</option>
          </select></label>
      </div>

      <div class="cartao-topo" style="margin-top:8px">
        <h2><span id="total">0</span> <span id="rotulo-total">categorias</span></h2>
        <span class="sub" id="resumo-produtos"></span>
      </div>

      <div class="tabela-rolagem"><table id="tabela">
        <thead></thead>
        <tbody><tr><td class="carregando">Carregando…</td></tr></tbody>
      </table></div>
      <div class="linha-acoes" style="margin-top:12px;justify-content:center">
        <button type="button" class="botao-pequeno" id="mais" hidden>Carregar mais</button>
      </div>

      <p class="sub" style="margin-top:18px">
        Base: vendas mensais de <strong>set/2026 a nov/2026</strong>.
        Margem praticada = lucro ÷ venda das vendas mensais.
        % Menor e % Maior Variação: menor e maior margem do grupo.
        % Variação Média: média ponderada do grupo (soma do lucro ÷ soma da venda × 100).
        No modo Produto, os três % são a menor, a maior e a média da margem do produto entre as lojas com venda.
      </p>
    </div>`;

  const selCategoria = raiz.querySelector('#f-categoria');
  const selSubcategoria = raiz.querySelector('#f-subcategoria');
  const selFamilia = raiz.querySelector('#f-familia');
  const inputBusca = raiz.querySelector('#f-busca');
  const selCampo = raiz.querySelector('#f-campo');
  const rotuloTotal = raiz.querySelector('#total');
  const rotuloPlural = raiz.querySelector('#rotulo-total');
  const resumoProdutos = raiz.querySelector('#resumo-produtos');
  const thead = raiz.querySelector('#tabela thead');
  const corpoTabela = raiz.querySelector('#tabela tbody');
  const botaoMais = raiz.querySelector('#mais');

  function preencherSelect(sel, valores, atual) {
    sel.innerHTML = '<option value="">Todas</option>' + valores
      .map((v) => `<option value="${esc(v)}" ${v === atual ? 'selected' : ''}>${esc(v)}</option>`)
      .join('');
  }

  function atualizarDropdowns() {
    const op = opcoesCascata(dados, { categoria: fCategoria, subcategoria: fSubcategoria });
    preencherSelect(selCategoria, op.categorias, fCategoria);
    preencherSelect(selSubcategoria, op.subcategorias, fSubcategoria);
    preencherSelect(selFamilia, op.familias, fFamilia);
  }

  function cabecalho() {
    const thPct = '<th class="num">% Menor Variação</th><th class="num">% Maior Variação</th><th class="num">% Variação Média</th>';
    if (modo === 'categoria') return `<tr><th>Categoria</th>${thPct}</tr>`;
    if (modo === 'subcategoria') return `<tr><th>Categoria</th><th>Subcategoria</th>${thPct}</tr>`;
    if (modo === 'familia') return `<tr><th>Categoria</th><th>Subcategoria</th><th>Família</th>${thPct}</tr>`;
    return `<tr><th>Categoria</th><th>Subcategoria</th><th>Família</th><th>Descrição do Produto</th>${thPct}</tr>`;
  }

  function celulaPct(v) {
    const n = Number(v);
    const cls = Number.isFinite(n) && n < 0 ? 'num pct-neg' : 'num';
    return `<td class="${cls}">${fmtPct(v)}</td>`;
  }

  function linhaDe(l) {
    const pcts = modo === 'produto'
      ? celulaPct(l.margem_menor_loja) + celulaPct(l.margem_maior_loja) + celulaPct(l.margem_media_loja)
      : celulaPct(l.menor) + celulaPct(l.maior) + celulaPct(l.media);
    if (modo === 'categoria') return `<tr><td>${esc(l.categoria)}</td>${pcts}</tr>`;
    if (modo === 'subcategoria') return `<tr><td>${esc(l.categoria)}</td><td>${esc(l.subcategoria)}</td>${pcts}</tr>`;
    if (modo === 'familia') return `<tr><td>${esc(l.categoria)}</td><td>${esc(l.subcategoria)}</td><td>${esc(l.familia)}</td>${pcts}</tr>`;
    return `<tr><td>${esc(l.categoria)}</td><td>${esc(l.subcategoria)}</td><td>${esc(l.familia)}</td>
      <td><span class="mono">${esc(l.sku)}</span> — ${esc(l.descricao)}</td>${pcts}</tr>`;
  }

  function desenhar() {
    const filtradas = filtrarLinhas(dados, {
      categoria: fCategoria, subcategoria: fSubcategoria, familia: fFamilia,
      termo, campo: campoBusca, eanSkus,
    });
    const linhas = agregar(filtradas, modo);
    const infoModo = MODOS.find((m) => m.id === modo);

    thead.innerHTML = cabecalho();
    rotuloTotal.textContent = linhas.length.toLocaleString('pt-BR');
    rotuloPlural.textContent = infoModo.rotuloPlural;
    resumoProdutos.textContent = modo === 'produto'
      ? `${filtradas.length.toLocaleString('pt-BR')} produtos com venda mensal`
      : `${filtradas.length.toLocaleString('pt-BR')} produtos considerados no filtro`;

    const visiveis = linhas.slice(0, exibir);
    corpoTabela.innerHTML = visiveis.length
      ? visiveis.map(linhaDe).join('')
      : `<tr><td colspan="7" class="vazio">Nenhum registro encontrado para esse filtro.</td></tr>`;
    botaoMais.hidden = linhas.length <= exibir;
  }

  // EAN não existe em variacao_margens: resolve o SKU na tabela produtos.
  async function resolverEan(id) {
    const t = termo.trim();
    eanSkus = new Set();
    if (!t || !/^\d+$/.test(t)) return;
    try {
      const achados = await listar('produtos', { select: 'sku', eq: { ean: t } });
      for (const p of achados) eanSkus.add(String(p.sku));
    } catch (_) {
      // sem acesso à tabela produtos ou EAN inexistente: a busca não retorna nada
      eanSkus = new Set();
    }
    if (id !== buscaId) return;
  }

  let timerBusca = null;
  function agendarBusca() {
    const id = ++buscaId;
    clearTimeout(timerBusca);
    timerBusca = setTimeout(async () => {
      if (campoBusca === 'ean' || campoBusca === 'todos') await resolverEan(id);
      if (id !== buscaId) return;
      exibir = TAMANHO;
      desenhar();
    }, 300);
  }

  // ---------- eventos ----------
  raiz.querySelectorAll('.modo').forEach((botao) => {
    botao.addEventListener('click', () => {
      modo = botao.dataset.modo;
      raiz.querySelectorAll('.modo').forEach((b) => b.classList.toggle('ativo', b === botao));
      exibir = TAMANHO;
      desenhar();
    });
  });

  selCategoria.addEventListener('change', () => {
    fCategoria = selCategoria.value;
    fSubcategoria = '';
    fFamilia = '';
    atualizarDropdowns();
    exibir = TAMANHO;
    desenhar();
  });
  selSubcategoria.addEventListener('change', () => {
    fSubcategoria = selSubcategoria.value;
    fFamilia = '';
    atualizarDropdowns();
    exibir = TAMANHO;
    desenhar();
  });
  selFamilia.addEventListener('change', () => {
    fFamilia = selFamilia.value;
    exibir = TAMANHO;
    desenhar();
  });
  inputBusca.addEventListener('input', () => {
    termo = inputBusca.value;
    agendarBusca();
  });
  selCampo.addEventListener('change', () => {
    campoBusca = selCampo.value;
    agendarBusca();
  });
  botaoMais.addEventListener('click', () => {
    exibir += TAMANHO;
    desenhar();
  });

  atualizarDropdowns();
  desenhar();
}
