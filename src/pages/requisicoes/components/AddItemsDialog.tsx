import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  ChevronDown, ChevronLeft, ChevronRight, ChevronUp,
  Loader2, Plus, Search, Trash2,
} from 'lucide-react'
import { itemRequisicaoApi } from '@/api/itemRequisicao.api'
import { getApiErrorMessage } from '@/lib/api-error'
import { fornecimentosApi } from '@/api/fornecimentos.api'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { cn, formatCurrency, formatQtd } from '@/lib/utils'
import { qk } from '@/lib/query-keys'
import type { IItemRequisicao, IFornecimento, IItem } from '@/types'
import {
  descBreve, descDetalhada, unMedida, saldoDisp, valUnitario, getItemName,
} from '../utils/requisicaoUtils'
import { useQtdValorMap } from '../hooks/useQtdValorToggle'

interface AddItemsDialogProps {
  open: boolean
  onOpenChange: (v: boolean) => void
  existingItems: IItemRequisicao[]
  contratacaoIdStr: string | null
  userUnidadeId: string
  requisicaoIdentificador: string
  onSaved: () => void
}

export function AddItemsDialog({
  open,
  onOpenChange,
  existingItems,
  contratacaoIdStr,
  userUnidadeId,
  requisicaoIdentificador,
  onSaved,
}: AddItemsDialogProps) {
  const map = useQtdValorMap()
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [catalogPage, setCatalogPage] = useState(1)
  const [catalogSearch, setCatalogSearch] = useState('')

  const { data: fornecimentos = [], isLoading: loadingForn, isFetching: atualizandoForn, isError: erroFornecimentos } = useQuery({
    queryKey: qk.fornecimentos.addItems(contratacaoIdStr, userUnidadeId),
    queryFn: () =>
      contratacaoIdStr
        ? fornecimentosApi.listarPorContratacaoUnidade(contratacaoIdStr, userUnidadeId)
        : fornecimentosApi.listarPorUnidade(userUnidadeId),
    enabled: open && !!userUnidadeId,
    staleTime: 0,
  })

  const existingFornIds = new Set(
    existingItems.map((ei) => {
      const f = ei.identFornecimento
      return typeof f === 'string' ? f : (f as IFornecimento).identificador
    }),
  )

  const CATALOG_PAGE_SIZE = 10
  function resolveItem(f: IFornecimento): IItem | undefined {
    return typeof f.identItem === 'string' ? undefined : (f.identItem as IItem)
  }

  const filteredFornecimentos = catalogSearch.trim()
    ? fornecimentos.filter((f) => {
        const item = resolveItem(f)
        if (!item) return false
        const q = catalogSearch.toLowerCase()
        return (
          descBreve(item).toLowerCase().includes(q) ||
          descDetalhada(item).toLowerCase().includes(q)
        )
      })
    : fornecimentos
  const totalCatalogPages = Math.max(1, Math.ceil(filteredFornecimentos.length / CATALOG_PAGE_SIZE))
  const paginatedFornecimentos = filteredFornecimentos.slice(
    (catalogPage - 1) * CATALOG_PAGE_SIZE,
    catalogPage * CATALOG_PAGE_SIZE,
  )

  function handleAdd(f: IFornecimento) {
    const item = resolveItem(f)
    if (!item || f.disponivelParaRequisicao === false) return
    map.addItem(f, item)
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      const bloqueado = Array.from(map.items.keys()).some(id => {
        const atual = fornecimentos.find(f => f.identificador === id)
        return !atual || atual.disponivelParaRequisicao === false
      })
      if (bloqueado) throw new Error('Remova os itens indisponíveis ou com vigência encerrada antes de adicionar.')
      for (const [idForn, entry] of map.items.entries()) {
        await itemRequisicaoApi.criar({
          identRequisicao: requisicaoIdentificador,
          identFornecimento: idForn,
          ...(entry.modo === 'valor'
            ? { valDesejado: entry.valDigitado }
            : { qtdSolicitada: entry.quantidade }),
        })
      }
    },
    onSuccess: () => {
      toast.success(`${map.items.size} item(s) adicionado(s).`)
      map.reset()
      onSaved()
      onOpenChange(false)
    },
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, 'Erro ao adicionar itens.'))
    },
  })

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!saveMutation.isPending) {
          map.reset()
          setCatalogSearch('')
          setCatalogPage(1)
          onOpenChange(v)
        }
      }}
    >
      <DialogContent className="max-w-5xl p-0 gap-0 overflow-hidden flex flex-col" style={{ height: 'min(85vh, calc(100dvh - 2rem))' }}>
        <DialogHeader className="px-6 py-4 border-b shrink-0">
          <DialogTitle>Adicionar Itens à Requisição</DialogTitle>
        </DialogHeader>

        {erroFornecimentos && <p role="alert" className="px-6 text-sm text-destructive">Não foi possível atualizar a disponibilidade dos fornecimentos. Tente novamente.</p>}
        {loadingForn ? (
          <div className="flex flex-1 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="flex flex-1 overflow-hidden">
            {/* LEFT — catalog */}
            <div className="flex flex-col border-r" style={{ flex: '3' }}>
              <div className="px-4 py-3 border-b bg-muted/20 shrink-0 space-y-2">
                <p className="text-sm font-semibold">
                  Catálogo de itens{' '}
                  <span className="text-muted-foreground font-normal">
                    (
                    {catalogSearch.trim()
                      ? `${filteredFornecimentos.length} de ${fornecimentos.length}`
                      : fornecimentos.length}
                    )
                  </span>
                </p>
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    className="pl-8 h-7 text-xs"
                    placeholder="Pesquisar por descrição..."
                    value={catalogSearch}
                    onChange={(e) => {
                      setCatalogSearch(e.target.value)
                      setCatalogPage(1)
                    }}
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y">
                {paginatedFornecimentos.length === 0 ? (
                  <div className="flex items-center justify-center h-40 text-muted-foreground text-sm text-center px-6">
                    Nenhum item encontrado.
                  </div>
                ) : (
                  paginatedFornecimentos.map((f) => {
                    const item = resolveItem(f)
                    const isExpanded = expandedId === f.identificador
                    const isAlreadyInReq = existingFornIds.has(f.identificador)
                    const isNewlyAdded = map.items.has(f.identificador)
                    const saldo = saldoDisp(f)
                    const isSaldoZero = saldo <= 0
                    const bloqueado = f.disponivelParaRequisicao === false

                    return (
                      <div
                        key={f.identificador}
                        className={cn(
                          'transition-colors',
                          (isAlreadyInReq || isNewlyAdded) && 'bg-primary/5',
                          (isSaldoZero || bloqueado) && 'bg-muted/40 opacity-60',
                        )}
                      >
                        <div className="flex items-center gap-2 px-3 py-2.5">
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium leading-snug line-clamp-1">
                              <span className="text-muted-foreground font-normal">{f.identificador.slice(-5)}</span>
                              {' — '}
                              {item ? descBreve(item) : (f.identItem as string)}
                            </p>
                            <div className="flex flex-wrap gap-x-3 mt-0.5 text-xs text-muted-foreground">
                              <span>Saldo: {formatQtd(saldo)} {item ? unMedida(item) : ''}</span>
                              <span className="text-foreground font-medium">
                                {formatCurrency(valUnitario(f))}
                              </span>
                              {isAlreadyInReq && (
                                <span className="text-primary font-semibold">Já incluído</span>
                              )}
                            </div>
                            {bloqueado && <p className="text-xs text-destructive mt-1">{f.motivoIndisponibilidade ?? 'Fornecimento indisponível.'}</p>}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-xs gap-1"
                              onClick={() =>
                                setExpandedId((prev) =>
                                  prev === f.identificador ? null : f.identificador,
                                )
                              }
                            >
                              {isExpanded ? (
                                <ChevronUp className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" />
                              )}
                            </Button>
                            {!isSaldoZero && !isAlreadyInReq && (
                              <Button
                                size="icon"
                                variant={isNewlyAdded ? 'secondary' : 'default'}
                                className="h-7 w-7"
                                aria-label="Adicionar item"
                                disabled={isNewlyAdded || bloqueado || atualizandoForn}
                                onClick={() => handleAdd(f)}
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </div>
                        </div>

                        {isExpanded && item && (
                          <div className="border-t bg-muted/20 px-4 py-3 space-y-3 text-sm">
                            <div>
                              <p className="text-xs text-muted-foreground uppercase tracking-wide font-medium mb-1">
                                Descrição detalhada
                              </p>
                              <p className="leading-relaxed">{descDetalhada(item)}</p>
                            </div>
                            <div className="grid grid-cols-3 gap-3">
                              <div>
                                <p className="text-xs text-muted-foreground">Qtd Homologada</p>
                                <p className="font-medium">
                                  {item.qtdHomologada != null ? formatQtd(item.qtdHomologada) : '—'} {unMedida(item)}
                                </p>
                              </div>
                              <div>
                                <p className="text-xs text-muted-foreground">Saldo Disponível</p>
                                <p className="font-medium">{formatQtd(saldo)} {unMedida(item)}</p>
                              </div>
                              <div>
                                <p className="text-xs text-muted-foreground">Valor Unitário</p>
                                <p className="font-medium text-green-700">
                                  {formatCurrency(valUnitario(f))}
                                </p>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })
                )}
              </div>

              {totalCatalogPages > 1 && (
                <div className="border-t px-3 py-2 bg-muted/10 shrink-0 flex items-center justify-between">
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7"
                    aria-label="Página anterior"
                    onClick={() => setCatalogPage((p) => Math.max(1, p - 1))}
                    disabled={catalogPage === 1}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </Button>
                  <span className="text-xs text-muted-foreground">
                    {catalogPage} / {totalCatalogPages}
                  </span>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7"
                    aria-label="Próxima página"
                    onClick={() => setCatalogPage((p) => Math.min(totalCatalogPages, p + 1))}
                    disabled={catalogPage === totalCatalogPages}
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </div>

            {/* RIGHT — existing items (locked) + new selections */}
            <div className="flex flex-col overflow-hidden" style={{ flex: '2' }}>
              <div className="px-4 py-3 border-b bg-muted/20 shrink-0">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold">
                    Itens da Requisição{' '}
                    <span className="text-muted-foreground font-normal">
                      ({existingItems.length} existente{existingItems.length !== 1 ? 's' : ''} +{' '}
                      {map.items.size} novo{map.items.size !== 1 ? 's' : ''})
                    </span>
                  </p>
                  {map.totalValue > 0 && (
                    <span className="text-sm font-bold text-green-700">
                      +{formatCurrency(map.totalValue)}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y">
                {existingItems.length > 0 && (
                  <>
                    <div className="px-3 py-1.5 bg-muted/30">
                      <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wide">
                        Já incluídos
                      </p>
                    </div>
                    {existingItems.map((ei) => (
                      <div
                        key={ei.id}
                        className="px-3 py-2.5 opacity-60 bg-muted/10"
                      >
                        <p className="text-xs font-medium leading-snug line-clamp-2 mb-1">
                          {getItemName(ei)}
                        </p>
                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                          <span>Qtd: {formatQtd(ei.qtdSolicitada)}</span>
                          <span className="font-medium">
                            {ei.valTotal != null ? formatCurrency(ei.valTotal) : '—'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </>
                )}

                {map.items.size > 0 && (
                  <>
                    <div className="px-3 py-1.5 bg-primary/5">
                      <p className="text-xs text-primary font-semibold uppercase tracking-wide">
                        Novos
                      </p>
                    </div>
                    {Array.from(map.items.entries()).map(([idForn, entry]) => {
                      const vUnit = valUnitario(entry.fornecimento)
                      const saldoMax = saldoDisp(entry.fornecimento)
                      const qtdExcedesSaldo = entry.quantidade > saldoMax
                      return (
                        <div key={idForn} className="px-3 py-2.5 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-medium leading-snug line-clamp-2 flex-1">
                              <span className="text-muted-foreground font-normal">{idForn.slice(-5)}</span>
                              {' — '}
                              {descBreve(entry.item)}
                            </p>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-6 w-6 shrink-0 text-destructive hover:text-destructive"
                              aria-label="Remover item"
                              onClick={() => map.removeItem(idForn)}
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </div>

                          <div className="flex rounded-md border overflow-hidden w-fit">
                            <button
                              type="button"
                              onClick={() => map.handleModo(idForn, 'qtd')}
                              className={cn(
                                'px-2 py-0.5 text-xs',
                                entry.modo === 'qtd'
                                  ? 'bg-primary text-primary-foreground'
                                  : 'bg-background text-muted-foreground hover:bg-muted',
                              )}
                            >
                              Qtd
                            </button>
                            <button
                              type="button"
                              onClick={() => map.handleModo(idForn, 'valor')}
                              className={cn(
                                'px-2 py-0.5 text-xs',
                                entry.modo === 'valor'
                                  ? 'bg-primary text-primary-foreground'
                                  : 'bg-background text-muted-foreground hover:bg-muted',
                              )}
                            >
                              Valor
                            </button>
                          </div>

                          {entry.modo === 'qtd' ? (
                            <div className="flex items-center gap-2">
                              <span className="text-xs text-muted-foreground whitespace-nowrap">
                                Qtd:
                              </span>
                              <Input
                                type="number"
                                min={1}
                                max={saldoMax}
                                step={1}
                                value={entry.quantidade}
                                onChange={(e) => map.handleQtd(idForn, Number(e.target.value), saldoMax)}
                                className={cn('h-7 w-20 text-xs', qtdExcedesSaldo && 'border-destructive')}
                              />
                              <span className="text-xs text-muted-foreground flex-1 text-right">
                                {formatCurrency(vUnit * entry.quantidade)}
                              </span>
                            </div>
                          ) : (
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="text-xs text-muted-foreground whitespace-nowrap">
                                  R$:
                                </span>
                                <Input
                                  type="text"
                                  inputMode="numeric"
                                  autoFocus
                                  value={map.getValorDisplay(idForn)}
                                  onClick={(e) => {
                                    const t = e.currentTarget
                                    t.selectionStart = t.selectionEnd = t.value.length
                                  }}
                                  onKeyDown={(e) => map.handleCurrencyKeyDown(idForn, e)}
                                  onChange={() => {}}
                                  className={cn('h-7 w-28 text-xs', qtdExcedesSaldo && 'border-destructive')}
                                />
                              </div>
                              {entry.quantidade > 0 && (
                                <p aria-live="polite" className={cn(
                                  'text-xs',
                                  qtdExcedesSaldo ? 'text-destructive' : 'text-muted-foreground',
                                )}>
                                  Qtd: {formatQtd(entry.quantidade)}
                                  {qtdExcedesSaldo && ` — excede saldo (máx. ${saldoMax})`}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </>
                )}

                {existingItems.length === 0 && map.items.size === 0 && (
                  <div className="flex items-center justify-center h-40 text-muted-foreground text-sm text-center px-4">
                    Nenhum item. Use o <span className="mx-1 font-bold">(+)</span> para adicionar.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        <DialogFooter className="px-6 py-4 border-t shrink-0">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={saveMutation.isPending}
          >
            Cancelar
          </Button>
          <Button
            disabled={
              loadingForn || atualizandoForn || erroFornecimentos || map.items.size === 0 ||
              saveMutation.isPending ||
              Array.from(map.items.values()).some(
                (e) => e.quantidade > saldoDisp(e.fornecimento),
              )
            }
            onClick={() => saveMutation.mutate()}
          >
            {saveMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Adicionar {map.items.size > 0 ? `${map.items.size} item(s)` : 'Itens'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
