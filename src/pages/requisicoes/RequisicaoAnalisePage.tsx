import { useBackNavigation } from '@/hooks/useBackNavigation'
import { useState, useCallback } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useIdParam } from '@/hooks/useIdParam'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { toast } from 'sonner'
import {
  ArrowLeft, CheckCircle, XCircle, Pencil, Trash2, Plus,
  Search, ChevronLeft, ChevronRight, ChevronDown, ChevronUp, Loader2,
} from 'lucide-react'
import { requisicoesApi } from '@/api/requisicoes.api'
import { getApiErrorMessage } from '@/lib/api-error'
import { itemRequisicaoApi } from '@/api/itemRequisicao.api'
import { useQtdValorToggle } from './hooks/useQtdValorToggle'
import { fornecimentosApi } from '@/api/fornecimentos.api'
import { itensApi } from '@/api/itens.api'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { cn, formatCurrency, formatQtd, destDespesaLabel } from '@/lib/utils'
import { qk } from '@/lib/query-keys'
import { useAuthStore } from '@/store/auth.store'
import type { IRequisicao, IItemRequisicao, IFornecimento, IItem, IUsuario, IUnidade, IUorg } from '@/types'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function descBreve(item: IItem): string {
  return item.descBreve ?? item.descricaoBreve ?? item.identificador ?? ''
}
function descDetalhada(item: IItem): string {
  return item.descDetalhada ?? item.descricaoDetalhada ?? 'Não informada.'
}
function unMedida(item: IItem): string {
  return item.unMedida ?? item.unidadeMedida ?? ''
}
function valUnitario(f: IFornecimento): number {
  return f.valUnitHomologado ?? f.valorUnitario ?? 0
}
function saldoDisp(f: IFornecimento): number {
  return f.saldoDisponivel ?? f.saldo ?? 0
}
function extrairIdContratacao(identFornecimento: string): string | null {
  const iteIdx = identFornecimento.indexOf('ITE-')
  if (iteIdx === -1) return null
  const afterIte = identFornecimento.slice(iteIdx + 4)
  const lastDot = afterIte.lastIndexOf('.')
  if (lastDot === -1) return null
  return `CON-${afterIte.slice(0, lastDot)}`
}
function getItemName(item: IItemRequisicao): string {
  const f = item.identFornecimento as IFornecimento
  if (typeof f === 'string') return f
  const i = f?.identItem as IItem
  if (typeof i === 'string') return i
  return i?.descricaoBreve ?? i?.descBreve ?? f?.identificador ?? '—'
}
function getNumeroItemPregao(item: IItemRequisicao): string | null {
  const f = item.identFornecimento as IFornecimento
  if (typeof f === 'string') return null
  const i = f?.identItem as IItem
  if (typeof i === 'string') return null
  return i?.sequencialItemPregao ?? i?.numItem ?? null
}
function getFornecedorName(item: IItemRequisicao): string {
  const f = item.identFornecimento as IFornecimento
  if (typeof f === 'string') return '—'
  return f?.nomeFornecedor ?? '—'
}

// ---------------------------------------------------------------------------
// EditItemDialog (gestor: editar quantidade)
// ---------------------------------------------------------------------------
interface EditItemDialogProps {
  item: IItemRequisicao
  open: boolean
  onOpenChange: (v: boolean) => void
  onSaved: () => void
}

function EditItemDialog({ item, open, onOpenChange, onSaved }: EditItemDialogProps) {
  const f = typeof item.identFornecimento === 'string' ? null : item.identFornecimento as IFornecimento
  const vUnit = item.valUnitario ?? (f ? valUnitario(f) : 0)
  const saldoMax = f ? saldoDisp(f) : null
  const itemObj = f && typeof f.identItem === 'object' ? f.identItem as IItem : null
  const uMed = itemObj ? unMedida(itemObj) : ''

  const toggle = useQtdValorToggle({
    valorUnitario: vUnit,
    saldoDisponivel: saldoMax,
    qtdInicial: Number(item.qtdSolicitada),
  })

  const mutation = useMutation({
    mutationFn: () => itemRequisicaoApi.atualizar(item.id, { qtdSolicitada: toggle.qtdNum }),
    onSuccess: () => { toast.success('Quantidade atualizada.'); onSaved(); onOpenChange(false) },
    onError: (e: unknown) => {
      toast.error(getApiErrorMessage(e))
    },
  })

  const canSave = toggle.qtdNum > 0 && !toggle.excedeSaldo && !mutation.isPending

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Editar Item</DialogTitle></DialogHeader>
        <div className="space-y-3 py-2">
          <p className="text-xs text-muted-foreground">
            {formatCurrency(vUnit)}{uMed ? ` / ${uMed}` : ''}
            {saldoMax !== null && <> · Saldo: {formatQtd(saldoMax)}{uMed ? ` ${uMed}` : ''}</>}
          </p>
          <div className="flex items-center gap-2">
            <div className="flex rounded-md border overflow-hidden shrink-0">
              <button type="button" onClick={() => toggle.alternarModo('qtd')}
                className={cn('px-2.5 py-1 text-xs',
                  toggle.modo === 'qtd'
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-background text-muted-foreground hover:bg-muted')}>
                Qtd
              </button>
              <button type="button" onClick={() => toggle.alternarModo('valor')}
                className={cn('px-2.5 py-1 text-xs',
                  toggle.modo === 'valor'
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-background text-muted-foreground hover:bg-muted')}>
                Valor
              </button>
            </div>
            <Input
              type="number" min={0}
              step={toggle.modo === 'qtd' ? 0.00001 : 0.01}
              value={toggle.modo === 'qtd' ? toggle.qtdStr : toggle.valorFloat}
              onChange={(e) => {
                if (toggle.modo === 'qtd') toggle.setQtdStr(e.target.value)
                else toggle.setValorDireto(Number(e.target.value))
              }}
              className={cn('h-8 flex-1 text-sm', toggle.excedeSaldo && 'border-destructive')}
            />
          </div>
          <p aria-live="polite" className={cn('text-xs text-right',
            toggle.excedeSaldo ? 'text-destructive' : 'text-muted-foreground')}>
            {toggle.modo === 'qtd'
              ? `= ${formatCurrency(toggle.valorTotal)}`
              : `Qtd calculada: ${formatQtd(toggle.qtdNum)}`}
            {toggle.excedeSaldo && saldoMax !== null && ` · excede saldo (máx: ${formatQtd(saldoMax)}${uMed ? ` ${uMed}` : ''})`}
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button disabled={!canSave} onClick={() => mutation.mutate()}>
            {mutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ---------------------------------------------------------------------------
// AddItemsDialog (gestor: adicionar itens da mesma compra)
// ---------------------------------------------------------------------------
type NewItemEntry = { fornecimento: IFornecimento; item: IItem; quantidade: number }

interface AddItemsDialogProps {
  open: boolean
  onOpenChange: (v: boolean) => void
  existingItems: IItemRequisicao[]
  contratacaoIdStr: string | null
  userUnidadeId: string
  requisicaoIdentificador: string
  onSaved: () => void
}

function AddItemsDialog({
  open, onOpenChange, existingItems, contratacaoIdStr, userUnidadeId, requisicaoIdentificador, onSaved,
}: AddItemsDialogProps) {
  const [newItems, setNewItems] = useState<Map<string, NewItemEntry>>(new Map())
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [catalogPage, setCatalogPage] = useState(1)
  const [catalogSearch, setCatalogSearch] = useState('')

  const { data: fornecimentos = [], isLoading: loadingForn, isFetching: atualizandoForn, isError: erroFornecimentos } = useQuery({
    queryKey: qk.fornecimentos.analise(contratacaoIdStr, userUnidadeId),
    queryFn: () =>
      contratacaoIdStr
        ? fornecimentosApi.listarPorContratacaoUnidade(contratacaoIdStr, userUnidadeId)
        : fornecimentosApi.listarPorUnidade(userUnidadeId),
    enabled: open && !!userUnidadeId,
    staleTime: 0,
  })

  const { data: itens = [], isLoading: loadingItens } = useQuery({
    queryKey: qk.itens.analise(contratacaoIdStr),
    queryFn: () => contratacaoIdStr ? itensApi.listar({ identContratacao: contratacaoIdStr }) : Promise.resolve([]),
    enabled: open && !!contratacaoIdStr,
  })

  const itemMap = new Map<string, IItem>(itens.map((it) => [it.identificador, it]))
  const existingFornIds = new Set(
    existingItems.map((ei) => {
      const f = ei.identFornecimento
      return typeof f === 'string' ? f : (f as IFornecimento).identificador
    }),
  )

  const CATALOG_PAGE_SIZE = 10
  const resolveItem = (f: IFornecimento) =>
    typeof f.identItem === 'object' && f.identItem !== null
      ? (f.identItem as IItem)
      : itemMap.get(f.identItem as string)

  const filteredForn = catalogSearch.trim()
    ? fornecimentos.filter((f) => {
        const item = resolveItem(f)
        if (!item) return false
        const q = catalogSearch.toLowerCase()
        return descBreve(item).toLowerCase().includes(q) || descDetalhada(item).toLowerCase().includes(q)
      })
    : fornecimentos
  const totalPages = Math.max(1, Math.ceil(filteredForn.length / CATALOG_PAGE_SIZE))
  const paginated = filteredForn.slice((catalogPage - 1) * CATALOG_PAGE_SIZE, catalogPage * CATALOG_PAGE_SIZE)

  const newTotal = Array.from(newItems.values()).reduce((s, e) => s + valUnitario(e.fornecimento) * e.quantidade, 0)

  const saveMutation = useMutation({
    mutationFn: async () => {
      const bloqueado = Array.from(newItems.keys()).some(id => {
        const atual = fornecimentos.find(f => f.identificador === id)
        return !atual || atual.disponivelParaRequisicao === false
      })
      if (bloqueado) throw new Error('Remova os itens indisponíveis ou com vigência encerrada antes de adicionar.')
      for (const [idForn, entry] of newItems.entries()) {
        await itemRequisicaoApi.criar({
          identRequisicao: requisicaoIdentificador,
          identFornecimento: idForn,
          qtdSolicitada: entry.quantidade,
        })
      }
    },
    onSuccess: () => {
      toast.success(`${newItems.size} item(s) adicionado(s).`)
      setNewItems(new Map()); setCatalogSearch(''); setCatalogPage(1)
      onSaved(); onOpenChange(false)
    },
    onError: (e: unknown) => {
      toast.error(getApiErrorMessage(e, 'Erro ao adicionar itens.'))
    },
  })

  const isLoading = loadingForn || loadingItens

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!saveMutation.isPending) { setNewItems(new Map()); setCatalogSearch(''); setCatalogPage(1); onOpenChange(v) } }}>
      <DialogContent className="max-w-5xl p-0 gap-0 overflow-hidden flex flex-col" style={{ height: 'min(85vh, calc(100dvh - 2rem))' }}>
        <DialogHeader className="px-6 py-4 border-b shrink-0">
          <DialogTitle>Adicionar Itens à Requisição</DialogTitle>
        </DialogHeader>
        {erroFornecimentos && <p role="alert" className="px-6 text-sm text-destructive">Não foi possível atualizar a disponibilidade dos fornecimentos. Tente novamente.</p>}
        {isLoading ? (
          <div className="flex flex-1 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="flex flex-1 overflow-hidden">
            <div className="flex flex-col border-r" style={{ flex: '3' }}>
              <div className="px-4 py-3 border-b bg-muted/20 shrink-0 space-y-2">
                <p className="text-sm font-semibold">Catálogo de itens <span className="text-muted-foreground font-normal">({filteredForn.length})</span></p>
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input className="pl-8 h-7 text-xs" placeholder="Pesquisar..." value={catalogSearch}
                    onChange={(e) => { setCatalogSearch(e.target.value); setCatalogPage(1) }} />
                </div>
              </div>
              <div className="flex-1 overflow-y-auto divide-y">
                {paginated.map((f) => {
                  const item = resolveItem(f)
                  const isExpanded = expandedId === f.identificador
                  const isAlready = existingFornIds.has(f.identificador)
                  const isNew = newItems.has(f.identificador)
                  const saldo = saldoDisp(f)
                  const noSaldo = saldo <= 0
                  const bloqueado = f.disponivelParaRequisicao === false
                  return (
                    <div key={f.identificador} className={cn('transition-colors', (isAlready || isNew) && 'bg-primary/5', (noSaldo || bloqueado) && 'bg-muted/40 opacity-60')}>
                      <div className="flex items-center gap-2 px-3 py-2.5">
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium leading-snug line-clamp-1">{item ? descBreve(item) : typeof f.identItem === 'string' ? f.identItem : '—'}</p>
                          <div className="flex gap-3 mt-0.5 text-xs text-muted-foreground">
                            <span>Saldo: {formatQtd(saldo)}</span>
                            <span className="font-medium text-foreground">{formatCurrency(valUnitario(f))}</span>
                            {isAlready && <span className="text-primary font-semibold">Já incluído</span>}
                          </div>
                          {bloqueado && <p className="text-xs text-destructive mt-1">{f.motivoIndisponibilidade ?? 'Fornecimento indisponível.'}</p>}
                        </div>
                        <div className="flex gap-1 shrink-0">
                          <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => setExpandedId((p) => p === f.identificador ? null : f.identificador)}>
                            {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                          </Button>
                          {!noSaldo && !isAlready && (
                            <Button size="icon" variant={isNew ? 'secondary' : 'default'} className="h-7 w-7" disabled={isNew || bloqueado || atualizandoForn} aria-label="Adicionar item"
                              onClick={() => {
                                const it = resolveItem(f)
                                if (!it || bloqueado) return
                                setNewItems((p) => { if (p.has(f.identificador)) return p; const n = new Map(p); n.set(f.identificador, { fornecimento: f, item: it, quantidade: 1 }); return n })
                              }}>
                              <Plus className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </div>
                      {isExpanded && item && (
                        <div className="border-t bg-muted/20 px-4 py-3 space-y-2 text-sm">
                          <p className="text-xs text-muted-foreground uppercase font-medium">Descrição detalhada</p>
                          <p>{descDetalhada(item)}</p>
                          <div className="grid grid-cols-3 gap-3 text-xs">
                            <div><p className="text-muted-foreground">Saldo</p><p className="font-medium">{formatQtd(saldo)} {unMedida(item)}</p></div>
                            <div><p className="text-muted-foreground">Valor Unitário</p><p className="font-medium text-green-700">{formatCurrency(valUnitario(f))}</p></div>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
              {totalPages > 1 && (
                <div className="border-t px-3 py-2 bg-muted/10 shrink-0 flex items-center justify-between">
                  <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setCatalogPage((p) => Math.max(1, p - 1))} disabled={catalogPage === 1} aria-label="Página anterior"><ChevronLeft className="h-3.5 w-3.5" /></Button>
                  <span className="text-xs text-muted-foreground">{catalogPage} / {totalPages}</span>
                  <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setCatalogPage((p) => Math.min(totalPages, p + 1))} disabled={catalogPage === totalPages} aria-label="Próxima página"><ChevronRight className="h-3.5 w-3.5" /></Button>
                </div>
              )}
            </div>
            <div className="flex flex-col overflow-hidden" style={{ flex: '2' }}>
              <div className="px-4 py-3 border-b bg-muted/20 shrink-0 flex items-center justify-between">
                <p className="text-sm font-semibold">Novos ({newItems.size})</p>
                {newTotal > 0 && <span className="text-sm font-bold text-green-700">+{formatCurrency(newTotal)}</span>}
              </div>
              <div className="flex-1 overflow-y-auto divide-y">
                {newItems.size === 0 ? (
                  <div className="flex items-center justify-center h-40 text-muted-foreground text-sm text-center px-4">
                    Use o <span className="mx-1 font-bold">(+)</span> para adicionar.
                  </div>
                ) : (
                  Array.from(newItems.entries()).map(([idForn, entry]) => (
                    <div key={idForn} className="px-3 py-2.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-medium line-clamp-2 flex-1">{descBreve(entry.item)}</p>
                        <Button size="icon" variant="ghost" className="h-6 w-6 shrink-0 text-destructive"
                          aria-label="Remover item"
                          onClick={() => setNewItems((p) => { const n = new Map(p); n.delete(idForn); return n })}>
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground">Qtd:</span>
                        <Input type="number" min={0} max={saldoDisp(entry.fornecimento)} step={0.00001}
                          value={entry.quantidade}
                          onChange={(e) => setNewItems((p) => {
                            const en = p.get(idForn); if (!en) return p
                            const max = saldoDisp(en.fornecimento); const q = Number(e.target.value)
                            const n = new Map(p); n.set(idForn, { ...en, quantidade: Math.min(q, max) }); return n
                          })}
                          className="h-7 w-20 text-xs" />
                        <span className="text-xs text-muted-foreground flex-1 text-right">{formatCurrency(valUnitario(entry.fornecimento) * entry.quantidade)}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
        <DialogFooter className="px-6 py-4 border-t shrink-0">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saveMutation.isPending}>Cancelar</Button>
          <Button disabled={isLoading || atualizandoForn || erroFornecimentos || newItems.size === 0 || saveMutation.isPending} onClick={() => saveMutation.mutate()}>
            {saveMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Adicionar {newItems.size > 0 ? `${newItems.size} item(s)` : 'Itens'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ---------------------------------------------------------------------------
// Main Page
// ---------------------------------------------------------------------------
export function RequisicaoAnalisePage() {
  const id = useIdParam()
  const location = useLocation()
  if (!id) return <p role="alert">Identificador da requisição ausente.</p>
  return <AcessoAnalise key={location.key} id={id} />
}

function AcessoAnalise({ id }: { id: string }) {
  const navigate = useNavigate()
  const consulta = useQuery({
    queryKey: qk.requisicoes.analise(id),
    queryFn: () => requisicoesApi.obter(id),
    staleTime: 0,
    refetchOnMount: 'always',
  })

  if (consulta.isError) {
    return (
      <div className="space-y-4">
        <p role="alert">{getApiErrorMessage(consulta.error, 'Não foi possível consultar a requisição.')}</p>
        <Button variant="outline" onClick={() => consulta.refetch()}>Tentar novamente</Button>
      </div>
    )
  }

  if (!consulta.isFetchedAfterMount || !consulta.data) {
    return <div role="status">{consulta.isPaused ? 'Aguardando conexão para consultar a requisição…' : 'Consultando situação da requisição…'}</div>
  }

  const requisicao = consulta.data
  if (requisicao.status !== 'Enviada') {
    return (
      <Card>
        <CardHeader><h1 className="text-xl font-semibold">Requisição fora da fila de análise</h1></CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span>{requisicao.identificador}</span>
            <StatusBadge status={requisicao.status} />
          </div>
          <Button variant="outline" onClick={() => navigate('/requisicoes/pendentes')}>
            Ver requisições pendentes
          </Button>
        </CardContent>
      </Card>
    )
  }

  return <FormularioAnalise id={id} requisicao={requisicao} />
}

function FormularioAnalise({ id, requisicao }: { id: string; requisicao: IRequisicao }) {
  const navigate = useNavigate()
  const goBack = useBackNavigation('/requisicoes/pendentes')
  const queryClient = useQueryClient()
  const user = useAuthStore((state) => state.user)

  const [observacoes, setObservacoes] = useState<string | null>(null)
  const [itemsMutated, setItemsMutated] = useState(false)
  const [editItemTarget, setEditItemTarget] = useState<IItemRequisicao | null>(null)
  const [addItemsOpen, setAddItemsOpen] = useState(false)
  const [confirmAction, setConfirmAction] = useState<'aprovar' | 'rejeitar' | null>(null)
  const [showLeaveAlert, setShowLeaveAlert] = useState(false)

  const originalObservacoes = requisicao?.observacoes ?? (requisicao as unknown as { observacao?: string } | undefined)?.observacao ?? ''
  const currentObservacoes = observacoes !== null ? observacoes : originalObservacoes

  const { data: itensRequisicao = [], isLoading: loadingItens } = useQuery({
    queryKey: qk.requisicoes.itensAnalise(requisicao.identificador),
    queryFn: () => itemRequisicaoApi.listar(requisicao.identificador),
  })

  const invalidateItems = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: qk.requisicoes.itensAnalise(requisicao.identificador) })
    setItemsMutated(true)
  }, [queryClient, requisicao.identificador])

  const isDirty = currentObservacoes !== originalObservacoes || itemsMutated
  const canRejeitar = currentObservacoes.trim() !== originalObservacoes.trim() && currentObservacoes.trim() !== ''

  const onErroDecisao = (erro: unknown) => {
    toast.error(getApiErrorMessage(erro))
    void queryClient.invalidateQueries({ queryKey: qk.requisicoes.analise(id) })
  }

  const aprovarMutation = useMutation({
    mutationFn: () => requisicoesApi.aprovar(id, currentObservacoes !== originalObservacoes ? currentObservacoes : undefined),
    onSuccess: () => {
      toast.success('Requisição aprovada.')
      queryClient.invalidateQueries({ queryKey: qk.requisicoes.all })
      navigate('/requisicoes/pendentes')
    },
    onError: onErroDecisao,
  })

  const rejeitarMutation = useMutation({
    mutationFn: () => requisicoesApi.rejeitar(id, currentObservacoes),
    onSuccess: () => {
      toast.success('Requisição rejeitada.')
      queryClient.invalidateQueries({ queryKey: qk.requisicoes.all })
      navigate('/requisicoes/pendentes')
    },
    onError: onErroDecisao,
  })

  const removeItemMutation = useMutation({
    mutationFn: (itemId: number) => itemRequisicaoApi.deletar(itemId),
    onSuccess: () => { toast.success('Item removido.'); invalidateItems() },
    onError: (e: unknown) => {
      toast.error(getApiErrorMessage(e, 'Erro ao remover item.'))
    },
  })

  const handleVoltar = () => {
    if (isDirty) {
      setShowLeaveAlert(true)
    } else {
      goBack()
    }
  }

  const valorTotal = itensRequisicao.reduce((sum, i) => sum + (i.valTotal ?? 0), 0)
  const unidade = typeof requisicao.identUnidade === 'string' ? null : (requisicao.identUnidade as IUnidade)
  const uorg = requisicao.uorg as IUorg | undefined
  const userUnidadeId = unidade?.identificador ?? ''
  const isAutor = requisicao.identRequisitante === user?.id
  const podeEditarItens =
    !isAutor &&
    (user?.role === 'gestor_unidade' || user?.role === 'gestor_orgao')
  const requisitante = typeof requisicao.requisitante === 'string'
    ? null
    : (requisicao.requisitante as IUsuario)

  const contratacaoIdStr = (() => {
    if (itensRequisicao.length === 0) return null
    const f = itensRequisicao[0].identFornecimento
    const fIdent = typeof f === 'string' ? f : (f as IFornecimento).identificador
    return extrairIdContratacao(fIdent)
  })()

  // Agrupar itens por fornecedor
  const itensPorFornecedor = itensRequisicao.reduce((acc, item) => {
    const nome = getFornecedorName(item)
    if (!acc[nome]) acc[nome] = []
    acc[nome].push(item)
    return acc
  }, {} as Record<string, IItemRequisicao[]>)

  const isMutating = aprovarMutation.isPending || rejeitarMutation.isPending

  return (
    <div>
      {/* Header */}
      <div className="mb-6">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <button
                onClick={handleVoltar}
                className="text-muted-foreground hover:text-foreground text-sm flex items-center gap-1 transition-colors"
              >
                <ArrowLeft className="h-4 w-4" />
                Voltar
              </button>
            </div>
            <h1 className="text-2xl font-bold">{requisicao.identificador}</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Criada em {format(new Date(requisicao.createdAt), 'dd/MM/yyyy HH:mm', { locale: ptBR })}
              {requisicao.dataEnvio && (
                <> · Enviada em {format(new Date(requisicao.dataEnvio), 'dd/MM/yyyy', { locale: ptBR })}</>
              )}
            </p>
          </div>

          {/* Impacto financeiro em destaque */}
          <div className="text-right">
            <p className="text-xs text-muted-foreground uppercase font-semibold tracking-wide mb-0.5">
              Impacto Financeiro
            </p>
            <p className="text-3xl font-bold text-green-700">{formatCurrency(valorTotal)}</p>
          </div>
        </div>

        {/* Botões de ação */}
        <div className="flex items-center gap-3 mt-4 flex-wrap">
          <Button
            variant="outline"
            onClick={handleVoltar}
            disabled={isMutating}
          >
            <ArrowLeft className="h-4 w-4 mr-1" />
            Voltar
          </Button>
          <div className="flex-1" />
          {!isAutor && (
            <>
              <Button
                variant="outline"
                className="gap-1 border-destructive text-destructive hover:bg-destructive/10"
                disabled={!canRejeitar || isMutating}
                title={!canRejeitar ? 'Preencha o campo Observações para habilitar a rejeição' : undefined}
                onClick={() => setConfirmAction('rejeitar')}
              >
                {rejeitarMutation.isPending
                  ? <Loader2 className="h-4 w-4 animate-spin" />
                  : <XCircle className="h-4 w-4" />}
                Rejeitar
              </Button>
              <Button
                className="gap-1 bg-green-700 hover:bg-green-800 text-white"
                disabled={isMutating}
                onClick={() => setConfirmAction('aprovar')}
              >
                {aprovarMutation.isPending
                  ? <Loader2 className="h-4 w-4 animate-spin" />
                  : <CheckCircle className="h-4 w-4" />}
                Aprovar
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Dados da requisição */}
      <Card className="mb-6 border-l-4 border-l-amber-400">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">Dados da Requisição</CardTitle>
            <StatusBadge status={requisicao.status} />
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-x-8 gap-y-3 text-sm">
            <div>
              <span className="text-muted-foreground">Requisitante</span>
              <p className="font-medium">{requisitante?.nome ?? '—'}</p>
            </div>
            <div>
              <span className="text-muted-foreground">Unidade (UASG)</span>
              <p className="font-medium">
                {unidade ? `${unidade.uasg} — ${unidade.nomeAbrev ?? unidade.nome}` : (requisicao.identUnidade as string ?? '—')}
              </p>
            </div>
            <div>
              <span className="text-muted-foreground">Setor / UORG</span>
              <p className="font-medium">
                {uorg ? `${uorg.sigla ? uorg.sigla + ' — ' : ''}${uorg.nome}` : (requisicao.identUorg ?? '—')}
              </p>
            </div>
            <div>
              <span className="text-muted-foreground">Tipo</span>
              <p className="font-medium">{destDespesaLabel(requisicao.destDespesa)}</p>
            </div>
            {requisicao.justificativa && (
              <div className="col-span-2">
                <span className="text-muted-foreground">Justificativa</span>
                <p className="font-medium whitespace-pre-wrap">{requisicao.justificativa}</p>
              </div>
            )}
          </div>

          {/* Observações — editável pelo gestor */}
          <div className="border-t pt-4 space-y-2">
            <Label htmlFor="observacoes" className="text-sm font-medium flex items-center gap-2">
              Observações
              <span className="text-xs text-muted-foreground font-normal">
                (obrigatório para rejeitar)
              </span>
            </Label>
            <Textarea
              id="observacoes"
              rows={3}
              placeholder="Registre observações, ajustes solicitados ou motivo de rejeição..."
              value={currentObservacoes}
              disabled={isAutor}
              onChange={(e) => setObservacoes(e.target.value)}
            />
            {canRejeitar && (
              <p className="text-xs text-amber-600 font-medium">
                Observações alteradas — o botão "Rejeitar" está habilitado.
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Itens agrupados por fornecedor */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Itens da Requisição</h2>
          {podeEditarItens && (
            <Button size="sm" onClick={() => setAddItemsOpen(true)}>
              <Plus className="h-4 w-4 mr-1" />
              Adicionar Itens
            </Button>
          )}
        </div>
        {!podeEditarItens && (
          <p className="text-sm text-muted-foreground">
            {isAutor
              ? 'Esta requisição foi criada por você e deve ser analisada por outro gestor da unidade.'
              : 'Apenas gestor de unidade ou gestor de órgão pode alterar itens durante a análise.'}
          </p>
        )}

        {loadingItens ? (
          <Skeleton className="h-48 w-full" />
        ) : itensRequisicao.length === 0 ? (
          <div className="border rounded-lg flex items-center justify-center py-16 text-muted-foreground text-sm">
            Nenhum item na requisição.
          </div>
        ) : (
          Object.entries(itensPorFornecedor).map(([fornecedor, itensForn]) => {
            const totalFornecedor = itensForn.reduce((s, i) => s + (i.valTotal ?? 0), 0)
            return (
              <Card key={fornecedor}>
                <CardHeader className="pb-0 pt-4 px-5">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
                      Fornecedor
                    </CardTitle>
                  </div>
                  <p className="text-base font-bold">{fornecedor}</p>
                </CardHeader>
                <CardContent className="px-0 pb-0">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-y bg-muted/30">
                        <th className="text-left px-5 py-2 font-medium text-muted-foreground">Item</th>
                        <th className="text-right px-4 py-2 font-medium text-muted-foreground">Qtd</th>
                        <th className="text-right px-4 py-2 font-medium text-muted-foreground">Valor Unit.</th>
                        <th className="text-right px-4 py-2 font-medium text-muted-foreground">Valor Total</th>
                        {podeEditarItens && <th className="w-16 px-4 py-2" />}
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {itensForn.map((item) => (
                        <tr key={item.id} className="hover:bg-muted/10">
                          <td className="px-5 py-2.5">
                            {getNumeroItemPregao(item) && (
                              <p className="font-mono text-xs text-muted-foreground">
                                Item {getNumeroItemPregao(item)}
                              </p>
                            )}
                            <p className="font-medium">{getItemName(item)}</p>
                          </td>
                          <td className="px-4 py-2.5 text-right">{formatQtd(item.qtdSolicitada)}</td>
                          <td className="px-4 py-2.5 text-right">
                            {item.valUnitario != null ? formatCurrency(item.valUnitario) : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-right font-medium">
                            {item.valTotal != null ? formatCurrency(item.valTotal) : '—'}
                          </td>
                          {podeEditarItens && (
                            <td className="px-4 py-2.5">
                              <div className="flex items-center gap-1 justify-end">
                                <Button
                                  variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-foreground"
                                  title="Editar quantidade"
                                  aria-label="Editar quantidade"
                                  onClick={() => setEditItemTarget(item)}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:bg-destructive/10"
                                  title={itensRequisicao.length <= 1 ? 'A requisição deve manter ao menos um item' : 'Remover item'}
                                  aria-label="Remover item"
                                  disabled={removeItemMutation.isPending || itensRequisicao.length <= 1}
                                  onClick={() => removeItemMutation.mutate(item.id)}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t bg-muted/20">
                        <td colSpan={3} className="px-5 py-2.5 text-right text-sm font-semibold">
                          Total a ser empenhado para {fornecedor}
                        </td>
                        <td className="px-4 py-2.5 text-right font-bold text-green-700">
                          {formatCurrency(totalFornecedor)}
                        </td>
                        {podeEditarItens && <td />}
                      </tr>
                    </tfoot>
                  </table>
                </CardContent>
              </Card>
            )
          })
        )}
      </div>

      {/* ── Dialogs ── */}

      {/* Confirmação de Aprovar */}
      {confirmAction === 'aprovar' && (
        <ConfirmDialog
          open
          title="Aprovar Requisição"
          description={`Deseja aprovar a requisição ${requisicao.identificador}? Esta ação não pode ser desfeita.`}
          confirmLabel="Aprovar"
          variant="default"
          isLoading={aprovarMutation.isPending}
          onConfirm={() => { aprovarMutation.mutate(); setConfirmAction(null) }}
          onCancel={() => setConfirmAction(null)}
        />
      )}

      {/* Confirmação de Rejeitar */}
      {confirmAction === 'rejeitar' && (
        <ConfirmDialog
          open
          title="Rejeitar Requisição"
          description={`Deseja rejeitar a requisição ${requisicao.identificador}? As observações serão salvas e a requisição retornará ao requisitante para correção.`}
          confirmLabel="Rejeitar"
          variant="destructive"
          isLoading={rejeitarMutation.isPending}
          onConfirm={() => { rejeitarMutation.mutate(); setConfirmAction(null) }}
          onCancel={() => setConfirmAction(null)}
        />
      )}

      {/* Confirmação de saída com alterações pendentes */}
      <ConfirmDialog
        open={showLeaveAlert}
        title="Sair sem concluir a análise?"
        description="Você realizou alterações que ainda não foram aplicadas (aprovar/rejeitar). Se sair agora, as alterações serão perdidas."
        confirmLabel="Sair mesmo assim"
        variant="destructive"
        onConfirm={goBack}
        onCancel={() => setShowLeaveAlert(false)}
      />

      {podeEditarItens && editItemTarget && (
        <EditItemDialog
          item={editItemTarget}
          open={!!editItemTarget}
          onOpenChange={(v) => { if (!v) setEditItemTarget(null) }}
          onSaved={invalidateItems}
        />
      )}

      {podeEditarItens && addItemsOpen && (
        <AddItemsDialog
          open={addItemsOpen}
          onOpenChange={setAddItemsOpen}
          existingItems={itensRequisicao}
          contratacaoIdStr={contratacaoIdStr}
          userUnidadeId={userUnidadeId}
          requisicaoIdentificador={requisicao.identificador}
          onSaved={invalidateItems}
        />
      )}

    </div>
  )
}
