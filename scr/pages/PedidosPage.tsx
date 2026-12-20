import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

interface Props {
  empresaId: string
  onVoltar: () => void
}

interface Pedido {
  id: string
  numero_pedido: number | null
  status: string
  origem: string
  tipo_entrega: string
  total: number | string
  nome_cliente: string | null
  telefone_cliente: string | null
  email_cliente: string | null
  observacoes_cliente: string | null
  endereco_entrega_texto: string | null
  forma_pagamento: string | null
  pagamento_status: string | null
  solicitado_at: string
  filial_id: string
}

interface Item {
  id: string
  nome_produto: string
  descricao_variacao: string | null
  quantidade: number | string
  unidade: string
  preco_unitario: number | string
  total: number | string
  observacao: string | null
}

interface Opcao {
  id: string
  pedido_item_id: string
  nome_opcao: string
  grupo_nome: string | null
  quantidade: number | string
  preco_unitario: number | string
  total: number | string
}

const statusLabels: Record<string, string> = {
  recebido: 'Recebido',
  aguardando_confirmacao: 'Aguardando confirmação',
  confirmado: 'Confirmado',
  separado: 'Em separação',
  pronto: 'Pronto',
  entregue: 'Entregue',
  concluido: 'Concluído',
  cancelado: 'Cancelado',
}

const formatarMoeda = (valor: number | string | null | undefined) =>
  Number(valor ?? 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  })

const formatarData = (valor: string | null | undefined) => {
  if (!valor) return '—'
  const data = new Date(valor)
  return Number.isNaN(data.getTime())
    ? '—'
    : data.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

const nomeStatus = (status: string) =>
  statusLabels[status] || status.replace(/_/g, ' ')

const aguardandoConfirmacao = (status: string) =>
  status === 'recebido' || status === 'aguardando_confirmacao'

export default function PedidosPage({ empresaId, onVoltar }: Props) {
  const [pedidos, setPedidos] = useState<Pedido[]>([])
  const [filialNome, setFilialNome] = useState('Unidade')
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [mensagem, setMensagem] = useState('')
  const [semPermissao, setSemPermissao] = useState(false)
  const [podeAtualizar, setPodeAtualizar] = useState(false)
  const [selecionado, setSelecionado] = useState<Pedido | null>(null)
  const [itens, setItens] = useState<Item[]>([])
  const [opcoes, setOpcoes] = useState<Opcao[]>([])
  const [carregandoItens, setCarregandoItens] = useState(false)
  const [confirmandoId, setConfirmandoId] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    setCarregando(true)
    setErro('')
    setMensagem('')
    setSemPermissao(false)

    try {
      const [visualizar, administrar, atualizar] = await Promise.all([
        supabase.rpc('usuario_tem_permissao', {
          p_empresa_id: empresaId,
          p_codigo_permissao: 'pedidos.visualizar',
        }),
        supabase.rpc('usuario_tem_permissao', {
          p_empresa_id: empresaId,
          p_codigo_permissao: 'pedidos.administrar',
        }),
        supabase.rpc('usuario_tem_permissao', {
          p_empresa_id: empresaId,
          p_codigo_permissao: 'pedidos.atualizar',
        }),
      ])

      const erroPermissao = visualizar.error || administrar.error || atualizar.error
      if (erroPermissao) throw erroPermissao

      const autorizado = Boolean(visualizar.data || administrar.data)
      setPodeAtualizar(Boolean(atualizar.data || administrar.data))

      if (!autorizado) {
        setSemPermissao(true)
        setPedidos([])
        return
      }

      const { data: filial, error: erroFilial } = await supabase
        .from('filiais')
        .select('id, nome')
        .eq('empresa_id', empresaId)
        .eq('ativa', true)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle()

      if (erroFilial) throw erroFilial
      if (!filial?.id) {
        setFilialNome('Nenhuma unidade ativa')
        setPedidos([])
        return
      }

      setFilialNome(filial.nome || 'Unidade principal')

      const { data, error: erroPedidos } = await supabase
        .from('pedidos')
        .select(`
          id, numero_pedido, status, origem, tipo_entrega, total,
          nome_cliente, telefone_cliente, email_cliente,
          observacoes_cliente, endereco_entrega_texto,
          forma_pagamento, pagamento_status, solicitado_at, filial_id
        `)
        .eq('empresa_id', empresaId)
        .eq('filial_id', filial.id)
        .order('solicitado_at', { ascending: false })

      if (erroPedidos) throw erroPedidos
      setPedidos((data ?? []) as Pedido[])
    } catch (error) {
      console.error('Erro ao carregar pedidos:', error)
      setErro(error instanceof Error ? error.message : 'Não foi possível carregar os pedidos.')
    } finally {
      setCarregando(false)
    }
  }, [empresaId])

  useEffect(() => {
    carregar()
  }, [carregar])

  async function abrirDetalhes(pedido: Pedido) {
    setSelecionado(pedido)
    setItens([])
    setOpcoes([])
    setCarregandoItens(true)

    try {
      const { data, error } = await supabase
        .from('pedido_itens')
        .select(`
          id, nome_produto, descricao_variacao, quantidade,
          unidade, preco_unitario, total, observacao
        `)
        .eq('pedido_id', pedido.id)
        .order('created_at', { ascending: true })

      if (error) throw error
      const lista = (data ?? []) as Item[]
      setItens(lista)

      if (lista.length) {
        const { data: opcoesData, error: erroOpcoes } = await supabase
          .from('pedido_item_opcoes')
          .select('id, pedido_item_id, nome_opcao, grupo_nome, quantidade, preco_unitario, total')
          .in('pedido_item_id', lista.map((item) => item.id))
          .order('created_at', { ascending: true })

        if (erroOpcoes) throw erroOpcoes
        setOpcoes((opcoesData ?? []) as Opcao[])
      }
    } catch (error) {
      console.error('Erro ao abrir detalhes do pedido:', error)
      setMensagem(error instanceof Error ? error.message : 'Não foi possível carregar os itens.')
    } finally {
      setCarregandoItens(false)
    }
  }

  async function confirmarPedido(pedido: Pedido) {
    if (!podeAtualizar || !aguardandoConfirmacao(pedido.status)) return

    const identificacao = pedido.numero_pedido
      ? `o pedido nº ${pedido.numero_pedido}`
      : 'este pedido'

    if (!window.confirm(
      `Deseja confirmar ${identificacao}? O estoque será reservado, mas ainda não será consumido.`
    )) return

    setConfirmandoId(pedido.id)
    setMensagem('')

    try {
      const { data, error } = await supabase.rpc(
        'confirmar_pedido_com_reserva',
        { p_pedido_id: pedido.id }
      )

      if (error) throw error
      if (data !== true) {
        throw new Error('O pedido não foi confirmado. Confira o status, as permissões e a disponibilidade do estoque.')
      }

      if (selecionado?.id === pedido.id) {
        setSelecionado({ ...pedido, status: 'confirmado' })
      }
      await carregar()
      setMensagem('Pedido confirmado. O estoque foi reservado e ainda não foi consumido.')
    } catch (error) {
      console.error('Erro ao confirmar pedido:', error)
      setMensagem(error instanceof Error ? error.message : 'Não foi possível confirmar o pedido.')
    } finally {
      setConfirmandoId(null)
    }
  }

  const quantidadeAguardando = pedidos.filter((pedido) =>
    aguardandoConfirmacao(pedido.status)
  ).length

  return (
    <main className="pedidos-page">
      <header className="pedidos-header">
        <button type="button" onClick={onVoltar} className="pedidos-botao-secundario">
          ‹ Voltar ao negócio
        </button>
        <div className="pedidos-titulo">
          <span>GESTÃO DO NEGÓCIO</span>
          <h1>Pedidos</h1>
          <p>{filialNome}</p>
        </div>
        <button
          type="button"
          onClick={carregar}
          className="pedidos-botao-secundario"
          disabled={carregando}
        >
          ↻ Atualizar
        </button>
      </header>

      <section className="pedidos-conteudo">
        <div className="pedidos-resumo">
          <div><span>Total de pedidos</span><strong>{pedidos.length}</strong></div>
          <div><span>Aguardando confirmação</span><strong>{quantidadeAguardando}</strong></div>
        </div>

        {mensagem && <p className="pedidos-mensagem" role="status">{mensagem}</p>}

        {erro && (
          <div className="pedidos-estado">
            <strong>Não foi possível carregar os pedidos.</strong>
            <p>{erro}</p>
            <button type="button" onClick={carregar}>Tentar novamente</button>
          </div>
        )}

        {semPermissao && (
          <div className="pedidos-estado">
            <strong>Você não tem permissão para visualizar pedidos.</strong>
            <p>Peça ao administrador da empresa para liberar essa permissão no seu cargo.</p>
          </div>
        )}

        {!erro && !semPermissao && carregando && (
          <div className="pedidos-estado">Carregando pedidos...</div>
        )}

        {!erro && !semPermissao && !carregando && pedidos.length === 0 && (
          <div className="pedidos-estado">
            <strong>Nenhum pedido encontrado nesta unidade.</strong>
            <p>Os pedidos recebidos pela vitrine aparecerão aqui.</p>
          </div>
        )}

        {!erro && !semPermissao && !carregando && pedidos.length > 0 && (
          <div className="pedidos-lista">
            {pedidos.map((pedido) => (
              <article className="pedido-card" key={pedido.id}>
                <button
                  type="button"
                  className="pedido-card-conteudo"
                  onClick={() => abrirDetalhes(pedido)}
                >
                  <div className="pedido-card-topo">
                    <strong>
                      {pedido.numero_pedido ? `Pedido nº ${pedido.numero_pedido}` : 'Pedido'}
                    </strong>
                    <span className={`pedido-status status-${pedido.status}`}>
                      {nomeStatus(pedido.status)}
                    </span>
                  </div>
                  <p>{pedido.nome_cliente || 'Cliente não identificado'}</p>
                  <div className="pedido-card-rodape">
                    <span>{formatarData(pedido.solicitado_at)}</span>
                    <strong>{formatarMoeda(pedido.total)}</strong>
                  </div>
                  <small>Ver detalhes ›</small>
                </button>
                {podeAtualizar && aguardandoConfirmacao(pedido.status) && (
                  <button
                    type="button"
                    className="pedido-confirmar"
                    onClick={() => confirmarPedido(pedido)}
                    disabled={confirmandoId === pedido.id}
                  >
                    {confirmandoId === pedido.id ? 'Confirmando...' : 'Confirmar pedido'}
                  </button>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {selecionado && (
        <div className="pedido-modal-fundo" onClick={() => setSelecionado(null)}>
          <section
            className="pedido-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Detalhes do pedido"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="pedido-modal-topo">
              <div>
                <span>DETALHES DO PEDIDO</span>
                <h2>{selecionado.numero_pedido ? `Pedido nº ${selecionado.numero_pedido}` : 'Pedido'}</h2>
              </div>
              <button type="button" onClick={() => setSelecionado(null)} aria-label="Fechar">×</button>
            </header>

            <div className="pedido-modal-corpo">
              <div className="pedido-info"><span>Status</span><strong>{nomeStatus(selecionado.status)}</strong></div>
              <div className="pedido-info"><span>Solicitado em</span><strong>{formatarData(selecionado.solicitado_at)}</strong></div>
              <div className="pedido-info"><span>Cliente</span><strong>{selecionado.nome_cliente || 'Não informado'}</strong></div>
              {selecionado.telefone_cliente && <div className="pedido-info"><span>Telefone</span><strong>{selecionado.telefone_cliente}</strong></div>}
              {selecionado.email_cliente && <div className="pedido-info"><span>E-mail</span><strong>{selecionado.email_cliente}</strong></div>}
              <div className="pedido-info"><span>Entrega</span><strong>{selecionado.tipo_entrega === 'entrega' ? 'Entrega' : 'Retirada'}</strong></div>
              {selecionado.endereco_entrega_texto && <div className="pedido-info"><span>Endereço</span><strong>{selecionado.endereco_entrega_texto}</strong></div>}
              {selecionado.forma_pagamento && <div className="pedido-info"><span>Pagamento</span><strong>{selecionado.forma_pagamento}</strong></div>}
              {selecionado.pagamento_status && <div className="pedido-info"><span>Status do pagamento</span><strong>{selecionado.pagamento_status}</strong></div>}

              <h3>Itens do pedido</h3>
              {carregandoItens ? <p>Carregando itens...</p> : itens.length === 0 ? (
                <p>Nenhum item encontrado.</p>
              ) : itens.map((item) => {
                const opcoesDoItem = opcoes.filter(
                  (opcao) => opcao.pedido_item_id === item.id
                )

                // Na criação pela vitrine, preco_unitario guarda o preço-base
                // somado aos adicionais por unidade do produto. Os adicionais
                // também ficam salvos separadamente em pedido_item_opcoes.
                const totalOpcoesPorUnidade = opcoesDoItem.reduce(
                  (soma, opcao) => soma + Number(opcao.total ?? 0),
                  0
                )
                const precoBaseUnitario = Math.max(
                  0,
                  Number(item.preco_unitario ?? 0) - totalOpcoesPorUnidade
                )
                const quantidadeItem = Number(item.quantidade ?? 0)
                const pedidoDaVitrine = selecionado.origem === 'vitrine'

                return (
                  <div className="pedido-item" key={item.id}>
                    <div>
                      <strong>{item.quantidade} × {item.nome_produto}</strong>
                      <strong>{formatarMoeda(item.total)}</strong>
                    </div>

                    {item.descricao_variacao && <small>{item.descricao_variacao}</small>}

                    {pedidoDaVitrine ? (
                      <>
                        <div className="pedido-composicao-linha">
                          <small>Preço do produto</small>
                          <small className="pedido-opcao-valor">
                            {formatarMoeda(precoBaseUnitario)} × {item.quantidade} ={' '}
                            {formatarMoeda(precoBaseUnitario * quantidadeItem)}
                          </small>
                        </div>

                        {opcoesDoItem.map((opcao) => {
                          const totalOpcao = Number(opcao.total ?? 0)
                          const totalOpcaoItem = totalOpcao * quantidadeItem

                          return (
                            <div className="pedido-opcao" key={opcao.id}>
                              <small>
                                {opcao.grupo_nome ? `${opcao.grupo_nome}: ` : ''}
                                {opcao.nome_opcao}
                                {` × ${opcao.quantidade}`}
                                {' · '}
                                {formatarMoeda(totalOpcao)} por unidade
                              </small>
                              <small className="pedido-opcao-valor">
                                {formatarMoeda(totalOpcaoItem)}
                              </small>
                            </div>
                          )
                        })}
                      </>
                    ) : (
                      <>
                        {opcoesDoItem.map((opcao) => (
                          <div className="pedido-opcao" key={opcao.id}>
                            <small>
                              {opcao.grupo_nome ? `${opcao.grupo_nome}: ` : ''}
                              {opcao.nome_opcao}
                              {` × ${opcao.quantidade}`}
                            </small>
                            <small className="pedido-opcao-valor">
                              {formatarMoeda(opcao.total)}
                            </small>
                          </div>
                        ))}
                        <small>{formatarMoeda(item.preco_unitario)} por {item.unidade}</small>
                      </>
                    )}

                    {item.observacao && <small>Observação: {item.observacao}</small>}
                    <div className="pedido-composicao-total">
                      <span>Total do item</span>
                      <strong>{formatarMoeda(item.total)}</strong>
                    </div>
                  </div>
                )
              })}

              {selecionado.observacoes_cliente && (
                <>
                  <h3>Observações do cliente</h3>
                  <p className="pedido-observacao">{selecionado.observacoes_cliente}</p>
                </>
              )}
              <div className="pedido-total">
                <span>Total do pedido</span><strong>{formatarMoeda(selecionado.total)}</strong>
              </div>
            </div>

            <footer className="pedido-modal-rodape">
              {podeAtualizar && aguardandoConfirmacao(selecionado.status) && (
                <button
                  type="button"
                  className="pedido-confirmar"
                  onClick={() => confirmarPedido(selecionado)}
                  disabled={confirmandoId === selecionado.id}
                >
                  {confirmandoId === selecionado.id ? 'Confirmando...' : 'Confirmar pedido'}
                </button>
              )}
              <button type="button" className="pedidos-botao-secundario" onClick={() => setSelecionado(null)}>
                Fechar
              </button>
            </footer>
          </section>
        </div>
      )}

      <style>{`
        .pedidos-page{min-height:100vh;background:#f7f7f5;color:#222;font-family:Inter,Arial,sans-serif;padding-bottom:32px}
        .pedidos-header{max-width:1080px;margin:auto;padding:22px;display:flex;align-items:center;justify-content:space-between;gap:14px}
        .pedidos-botao-secundario{border:1px solid #e3e3df;border-radius:11px;background:#fff;color:#333;padding:11px 14px;font-size:13px;font-weight:700;cursor:pointer}
        .pedidos-botao-secundario:disabled{opacity:.5}
        .pedidos-titulo{text-align:center}
        .pedidos-titulo span{color:#159447;font-size:10px;font-weight:800;letter-spacing:.13em}
        .pedidos-titulo h1{margin:3px 0;font-size:28px}
        .pedidos-titulo p{margin:0;color:#888;font-size:12px}
        .pedidos-conteudo{max-width:1080px;margin:auto;padding:8px 22px}
        .pedidos-resumo{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-bottom:18px}
        .pedidos-resumo>div{padding:16px 18px;border:1px solid #e9e9e5;border-radius:15px;background:#fff;display:flex;flex-direction:column;gap:7px}
        .pedidos-resumo span{color:#888;font-size:12px}
        .pedidos-resumo strong{font-size:25px}
        .pedidos-lista{display:flex;flex-direction:column;gap:12px}
        .pedido-card{padding:0 16px 14px;border:1px solid #e7e7e2;border-radius:16px;background:#fff}
        .pedido-card-conteudo{display:block;width:100%;padding:16px 0 10px;border:0;background:transparent;color:inherit;text-align:left;cursor:pointer}
        .pedido-card-topo,.pedido-card-rodape,.pedido-item>div{display:flex;align-items:center;justify-content:space-between;gap:12px}
        .pedido-card-topo>strong{font-size:15px}
        .pedido-status{padding:6px 9px;border-radius:99px;background:#eee;color:#555;font-size:10px;font-weight:800}
        .status-recebido,.status-aguardando_confirmacao{background:#fff3d9;color:#8a5b00}
        .status-confirmado,.status-pronto{background:#eaf7ef;color:#0f6f38}
        .status-cancelado{background:#fbeaea;color:#a33}
        .pedido-card-conteudo p{margin:12px 0 8px;font-size:14px;font-weight:600}
        .pedido-card-rodape{color:#888;font-size:12px}
        .pedido-card-rodape strong{color:#222;font-size:15px}
        .pedido-card-conteudo>small{display:block;margin-top:10px;color:#159447;font-size:12px;font-weight:700}
        .pedido-confirmar{width:100%;min-height:43px;padding:11px 15px;border:0;border-radius:11px;background:#159447;color:#fff;font-size:13px;font-weight:800;cursor:pointer}
        .pedido-confirmar:disabled{opacity:.6;cursor:wait}
        .pedidos-estado{padding:30px 20px;border:1px solid #e8e8e3;border-radius:17px;background:#fff;text-align:center;color:#777}
        .pedidos-estado strong{display:block;color:#333}
        .pedidos-estado p{font-size:13px;line-height:1.5}
        .pedidos-estado button{padding:9px 13px;border:1px solid #ddd;border-radius:9px;background:#fff;font-weight:700}
        .pedidos-mensagem{padding:12px 14px;border:1px solid #cde8d6;border-radius:11px;background:#f1faf4;color:#176b37;font-size:13px;line-height:1.45}
        .pedido-modal-fundo{position:fixed;inset:0;z-index:100;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.48)}
        .pedido-modal{width:100%;max-width:570px;max-height:90vh;display:flex;flex-direction:column;overflow:hidden;border-radius:19px;background:#fff}
        .pedido-modal-topo{display:flex;align-items:flex-start;justify-content:space-between;padding:18px 20px;border-bottom:1px solid #eee}
        .pedido-modal-topo span{color:#159447;font-size:10px;font-weight:800;letter-spacing:.12em}
        .pedido-modal-topo h2{margin:4px 0 0;font-size:21px}
        .pedido-modal-topo button{width:34px;height:34px;border:0;border-radius:50%;background:#f2f2ef;font-size:23px}
        .pedido-modal-corpo{overflow:auto;padding:15px 20px 20px}
        .pedido-info{display:flex;justify-content:space-between;gap:14px;padding:8px 0;border-bottom:1px solid #f0f0ed;font-size:12px}
        .pedido-info span{flex:0 0 40%;color:#888}
        .pedido-info strong{text-align:right;overflow-wrap:anywhere}
        .pedido-modal-corpo h3{margin:19px 0 10px;font-size:14px}
        .pedido-item{padding:12px;margin-bottom:8px;border:1px solid #eee;border-radius:11px}
        .pedido-item>div{font-size:12px}
        .pedido-item .pedido-opcao{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-top:5px}
        .pedido-item .pedido-opcao small{margin-top:0}
        .pedido-item .pedido-opcao-valor{flex-shrink:0;color:#555;font-weight:700;text-align:right}
        .pedido-item small{display:block;margin-top:5px;color:#888;font-size:11px;line-height:1.4}
        .pedido-composicao-linha{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-top:7px}
        .pedido-composicao-linha small:first-child{color:#777}
        .pedido-composicao-total{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:10px;padding-top:9px;border-top:1px solid #f0f0ed;font-size:12px}
        .pedido-composicao-total span{color:#777}
        .pedido-composicao-total strong{font-size:14px}
        .pedido-observacao{padding:10px;border-radius:9px;background:#f7f7f5;font-size:12px;white-space:pre-wrap}
        .pedido-total{display:flex;justify-content:space-between;margin-top:18px;padding-top:14px;border-top:1px solid #ddd;font-size:14px}
        .pedido-total strong{font-size:20px}
        .pedido-modal-rodape{display:flex;gap:10px;padding:13px 20px;border-top:1px solid #eee}
        .pedido-modal-rodape .pedido-confirmar{flex:1}
        @media(max-width:600px){
          .pedidos-header{padding:15px 13px;flex-wrap:wrap}
          .pedidos-titulo{order:-1;width:100%}
          .pedidos-header>.pedidos-botao-secundario{flex:1}
          .pedidos-conteudo{padding:6px 13px}
          .pedidos-resumo{gap:8px}
          .pedidos-resumo>div{padding:13px}
          .pedidos-resumo span{font-size:11px;line-height:1.3}
          .pedido-modal-fundo{padding:7px;align-items:flex-end}
          .pedido-modal{max-height:94vh;border-radius:18px 18px 10px 10px}
        }
      `}</style>
    </main>
  )
}