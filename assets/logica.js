// Lógica pura da Variação de Margens (sem acesso a rede): agregação,
// filtros e listas em cascata. Importada por views/tela.js e testada
// por teste_logica.mjs. A margem praticada é sempre lucro ÷ venda das
// vendas mensais (produto_vendas_mensais).

export const MODOS = [
  { id: 'categoria', rotulo: 'Categoria', rotuloPlural: 'categorias' },
  { id: 'subcategoria', rotulo: 'Subcategoria', rotuloPlural: 'subcategorias' },
  { id: 'familia', rotulo: 'Família', rotuloPlural: 'famílias' },
  { id: 'produto', rotulo: 'Produto', rotuloPlural: 'produtos' },
];

const numOu = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const comparaBR = (a, b) => String(a ?? '').localeCompare(String(b ?? ''), 'pt-BR');

/** Formata um percentual com 2 casas e sinal (ex.: -12,81%). Sem valor → '—'. */
export function fmtPct(v) {
  if (v === null || v === undefined || v === '') return '—';
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  return `${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
}

/**
 * Agrega as linhas de variacao_margens por modo.
 * - Categoria/Subcategoria/Família: menor e maior margem_total entre os
 *   produtos do grupo; média PONDERADA = soma(valor_lucro) ÷ soma(valor_venda) × 100.
 * - Produto: devolve as linhas como estão (menor/maior/média por loja já
 *   vêm nas colunas margem_menor_loja/margem_maior_loja/margem_media_loja).
 * Ordenação alfabética por padrão.
 */
export function agregar(linhas, modo) {
  if (modo === 'produto') {
    return [...linhas].sort((a, b) =>
      comparaBR(a.descricao, b.descricao) || comparaBR(a.sku, b.sku));
  }

  const grupos = new Map();
  for (const r of linhas) {
    const chave = modo === 'categoria'
      ? String(r.categoria ?? '')
      : modo === 'subcategoria'
        ? `${r.categoria ?? ''}|||${r.subcategoria ?? ''}`
        : `${r.categoria ?? ''}|||${r.subcategoria ?? ''}|||${r.familia ?? ''}`;
    let g = grupos.get(chave);
    if (!g) {
      g = {
        categoria: r.categoria ?? '',
        subcategoria: r.subcategoria ?? '',
        familia: r.familia ?? '',
        menor: Infinity,
        maior: -Infinity,
        somaVenda: 0,
        somaLucro: 0,
        nProdutos: 0,
      };
      grupos.set(chave, g);
    }
    // null/undefined não é margem 0%: não entra no menor/maior
    const m = (r.margem_total === null || r.margem_total === undefined || r.margem_total === '')
      ? NaN : Number(r.margem_total);
    if (Number.isFinite(m)) {
      if (m < g.menor) g.menor = m;
      if (m > g.maior) g.maior = m;
    }
    g.somaVenda += numOu(r.valor_venda);
    g.somaLucro += numOu(r.valor_lucro);
    g.nProdutos += 1;
  }

  return [...grupos.values()]
    .map((g) => ({
      categoria: g.categoria,
      subcategoria: g.subcategoria,
      familia: g.familia,
      menor: g.menor === Infinity ? null : g.menor,
      maior: g.maior === -Infinity ? null : g.maior,
      media: g.somaVenda > 0 ? (g.somaLucro / g.somaVenda) * 100 : null,
      nProdutos: g.nProdutos,
    }))
    .sort((a, b) =>
      comparaBR(a.categoria, b.categoria)
      || comparaBR(a.subcategoria, b.subcategoria)
      || comparaBR(a.familia, b.familia));
}

/**
 * Filtra as linhas pelos dropdowns em cascata e pela busca.
 * filtros: { categoria, subcategoria, familia, termo, campo, eanSkus }
 * campo: 'todos' | 'sku' | 'ean' | 'descricao'.
 * eanSkus: Set com os SKUs encontrados para o EAN buscado (consulta à
 * tabela produtos). Quando campo='ean' e o conjunto está vazio, nada passa.
 */
export function filtrarLinhas(linhas, filtros = {}) {
  const { categoria = '', subcategoria = '', familia = '', termo = '', campo = 'todos', eanSkus = new Set() } = filtros;
  const t = String(termo).trim();
  const tl = t.toLowerCase();

  return linhas.filter((r) => {
    if (categoria && r.categoria !== categoria) return false;
    if (subcategoria && r.subcategoria !== subcategoria) return false;
    if (familia && r.familia !== familia) return false;
    if (!t) return true;

    if (campo === 'ean') return eanSkus.has(String(r.sku));
    if (campo === 'sku') return String(r.sku).toLowerCase().includes(tl);
    if (campo === 'descricao') return String(r.descricao ?? '').toLowerCase().includes(tl);
    // todos os campos: SKU ou descrição, mais o EAN resolvido para SKU
    return String(r.sku).toLowerCase().includes(tl)
      || String(r.descricao ?? '').toLowerCase().includes(tl)
      || eanSkus.has(String(r.sku));
  });
}

/**
 * Listas distintas e ordenadas para os dropdowns em cascata, respeitando
 * a seleção do nível acima. Retorna { categorias, subcategorias, familias }.
 */
export function opcoesCascata(linhas, selecao = {}) {
  const { categoria = '', subcategoria = '' } = selecao;
  const categorias = [...new Set(linhas.map((r) => r.categoria ?? ''))].sort(comparaBR);
  const subcategorias = [...new Set(
    linhas.filter((r) => !categoria || r.categoria === categoria)
      .map((r) => r.subcategoria ?? ''),
  )].sort(comparaBR);
  const familias = [...new Set(
    linhas.filter((r) => (!categoria || r.categoria === categoria)
      && (!subcategoria || r.subcategoria === subcategoria))
      .map((r) => r.familia ?? ''),
  )].sort(comparaBR);
  return { categorias, subcategorias, familias };
}
