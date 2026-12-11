import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  FileText,
  Loader2,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { fornecimentosApi } from "@/api/fornecimentos.api";
import { itensApi } from "@/api/itens.api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn, formatCurrency, formatQtd } from "@/lib/utils";
import { qk } from "@/lib/query-keys";
import type {
  IContratacao,
  IConfigContratacao,
  IFornecimento,
  IItem,
} from "@/types";
import {
  valUnitario,
  saldoEfetivo,
  descBreve,
  descDetalhada,
  unMedida,
  type SelectedItemEntry,
} from "../utils/requisicaoUtils";
import { formatarDataVigencia, vigenciaEncerrada } from '@/lib/vigencia';
import { useQtdValorMap } from "../hooks/useQtdValorToggle";

interface Step3ItensProps {
  selectedCompra: IContratacao;
  userUnidadeId: string;
  destDespesa: "Material" | "Servico" | "Outras_Obrigacoes";
  initialItems: Map<string, SelectedItemEntry>;
  identContratoOob?: string;
  configContratacao?: IConfigContratacao | null;
  onComplete: (items: Map<string, SelectedItemEntry>) => void;
  onBack: () => void;
}

export function Step3Itens({
  selectedCompra,
  userUnidadeId,
  destDespesa,
  initialItems,
  identContratoOob,
  configContratacao,
  onComplete,
  onBack,
}: Step3ItensProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const map = useQtdValorMap(initialItems);
  const [catalogPage, setCatalogPage] = useState(1);
  const [catalogSearch, setCatalogSearch] = useState("");

  const reservaMap = useMemo(
    () =>
      new Map(
        (configContratacao?.fornecSaldoReservado ?? []).map((r) => [
          r.identFornecimento,
          r.saldoReservado,
        ]),
      ),
    [configContratacao?.fornecSaldoReservado],
  );
  const valorMinimo = configContratacao?.valorMinimoRequisicao ?? null;

  const totalValor = Array.from(map.items.values()).reduce(
    (sum, e) => sum + valUnitario(e.fornecimento) * e.quantidade,
    0,
  );
  const atingiuMinimo = valorMinimo === null || totalValor >= valorMinimo;

  const { data: fornecimentos = [], isLoading: loadingForn, isFetching: atualizandoForn, isError: erroFornecimentos } = useQuery({
    staleTime: 0,
    queryKey: qk.fornecimentos.wizard(
      selectedCompra.identificador,
      userUnidadeId,
      identContratoOob,
    ),
    queryFn: () =>
      identContratoOob
        ? fornecimentosApi.listar({
            identContrato: identContratoOob,
            status: "Disponivel",
          })
        : fornecimentosApi.listarPorContratacaoUnidade(
            selectedCompra.identificador,
            userUnidadeId,
          ),
  });

  const { data: itens = [], isLoading: loadingItens } = useQuery({
    queryKey: qk.itens.wizard(selectedCompra.identificador),
    queryFn: () =>
      itensApi.listar({ identContratacao: selectedCompra.identificador }),
  });

  const fornecimentosFiltrados = fornecimentos
    .filter((f) => f.destDespesa === destDespesa)
    .sort(
      (a, b) =>
        parseInt(a.identificador.slice(-5), 10) -
        parseInt(b.identificador.slice(-5), 10),
    );
  const itemMap = new Map<string, IItem>(
    itens.map((it) => [it.identificador, it]),
  );
  const isLoading = loadingForn || loadingItens;

  function resolveItem(f: IFornecimento): IItem | undefined {
    if (typeof f.identItem !== "string") return f.identItem as IItem;
    return itemMap.get(f.identItem);
  }

  function motivoBloqueio(f: IFornecimento): string | null {
    if (f.disponivelParaRequisicao === false) return f.motivoIndisponibilidade ?? 'Fornecimento indisponível.';
    if (f.disponivelParaRequisicao === true) return null;
    const item = resolveItem(f);
    const ata = item?.identAta && typeof item.identAta === 'object' ? item.identAta : null;
    const contrato = f.identContrato && typeof f.identContrato === 'object' ? f.identContrato : null;
    const origem = contrato ?? ata ?? selectedCompra;
    if (!configContratacao?.permitirReqFornecNaoVigentes && vigenciaEncerrada(origem.fimVigencia)) {
      return `Vigência encerrada em ${formatarDataVigencia(origem.fimVigencia)}.`;
    }
    return null;
  }

  const CATALOG_PAGE_SIZE = 10;
  const filteredFornecimentos = catalogSearch.trim()
    ? fornecimentosFiltrados.filter((f) => {
        const item = resolveItem(f);
        if (!item) return false;
        const q = catalogSearch.toLowerCase();
        return (
          descBreve(item).toLowerCase().includes(q) ||
          descDetalhada(item).toLowerCase().includes(q)
        );
      })
    : fornecimentosFiltrados;
  const totalCatalogPages = Math.max(
    1,
    Math.ceil(filteredFornecimentos.length / CATALOG_PAGE_SIZE),
  );
  const paginatedFornecimentos = filteredFornecimentos.slice(
    (catalogPage - 1) * CATALOG_PAGE_SIZE,
    catalogPage * CATALOG_PAGE_SIZE,
  );

  function toggleExpand(id: string) {
    setExpandedId((prev) => (prev === id ? null : id));
  }

  function handleAdd(f: IFornecimento) {
    const item = resolveItem(f);
    if (!item || motivoBloqueio(f)) return;
    map.addItem(f, item);
  }

  function handleNext() {
    if (isLoading || atualizandoForn || erroFornecimentos) return;
    const bloqueado = Array.from(map.items.keys()).some(id => {
      const atual = fornecimentos.find(f => f.identificador === id);
      return !atual || motivoBloqueio(atual) !== null;
    });
    if (bloqueado) {
      toast.warning('Remova os itens indisponíveis ou com vigência encerrada antes de prosseguir.');
      return;
    }
    if (map.items.size === 0) {
      toast.warning("Adicione pelo menos um item antes de prosseguir.");
      return;
    }
    const excedeSaldo = Array.from(map.items.values()).some(
      (e) => e.quantidade > saldoEfetivo(e.fornecimento, reservaMap),
    );
    if (excedeSaldo) {
      toast.warning("Um ou mais itens excedem o saldo disponível.");
      return;
    }
    if (valorMinimo !== null && totalValor < valorMinimo) {
      toast.warning(
        `Valor total (${formatCurrency(totalValor)}) abaixo do mínimo exigido (${formatCurrency(valorMinimo)}).`,
      );
      return;
    }
    onComplete(map.items);
  }

  return (
    <div className="flex flex-col gap-4" style={{ minHeight: "520px" }}>
      {/* Compra info banner */}
      <div className="flex items-center gap-2 rounded-lg border bg-muted/30 px-4 py-2 text-sm shrink-0">
        <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
        <span className="font-semibold text-primary">
          {selectedCompra.numEdital}
        </span>
        <span className="text-muted-foreground">—</span>
        <span className="line-clamp-1 text-muted-foreground">
          {selectedCompra.objeto}
        </span>
      </div>

      {/* Banner: valor total acumulado vs. mínimo exigido */}
      {valorMinimo !== null && (
        <div
          className={cn(
            "flex items-center justify-between gap-4 rounded-lg border px-4 py-2.5 text-sm shrink-0",
            atingiuMinimo
              ? "border-green-500/40 bg-green-50 dark:bg-green-950/30"
              : "border-amber-500/40 bg-amber-50 dark:bg-amber-950/30",
          )}
        >
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">Valor acumulado:</span>
            <span
              className={cn(
                "font-semibold",
                atingiuMinimo
                  ? "text-green-700 dark:text-green-400"
                  : "text-amber-700 dark:text-amber-400",
              )}
            >
              {formatCurrency(totalValor)}
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>Mínimo exigido:</span>
            <span className="font-medium">{formatCurrency(valorMinimo)}</span>
            {!atingiuMinimo && (
              <span className="text-amber-600 dark:text-amber-400 font-medium">
                · falta {formatCurrency(valorMinimo - totalValor)}
              </span>
            )}
          </div>
        </div>
      )}

      {erroFornecimentos && <p role="alert" className="text-sm text-destructive">Não foi possível atualizar a disponibilidade dos fornecimentos. Tente novamente antes de prosseguir.</p>}
      {isLoading ? (
        <div className="flex flex-1 items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div
          className="grid grid-cols-5 gap-4 flex-1 overflow-hidden"
          style={{ height: "480px" }}
        >
          {/* LEFT — catalog */}
          <div className="col-span-3 flex flex-col border rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b bg-muted/20 shrink-0 space-y-2">
              <p className="text-sm font-semibold">
                Catálogo de itens{" "}
                <span className="text-muted-foreground font-normal">
                  (
                  {catalogSearch.trim()
                    ? `${filteredFornecimentos.length} de ${fornecimentosFiltrados.length}`
                    : fornecimentosFiltrados.length}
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
                    setCatalogSearch(e.target.value);
                    setCatalogPage(1);
                  }}
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y">
              {fornecimentosFiltrados.length === 0 ? (
                <div className="flex items-center justify-center h-40 text-muted-foreground text-sm text-center px-6">
                  Nenhum fornecimento encontrado para sua unidade nesta
                  contratação.
                </div>
              ) : (
                paginatedFornecimentos.map((f) => {
                  const item = resolveItem(f);
                  const isExpanded = expandedId === f.identificador;
                  const isAdded = map.items.has(f.identificador);
                  const vUnit = valUnitario(f);
                  const saldo = saldoEfetivo(f, reservaMap);
                  const isSaldoZero = saldo <= 0;
                  const bloqueio = motivoBloqueio(f);
                  const reservado = reservaMap.get(f.identificador);

                  return (
                    <div
                      key={f.identificador}
                      className={cn(
                        "transition-colors",
                        isAdded && !isSaldoZero && "bg-primary/5",
                        (isSaldoZero || bloqueio) && "bg-muted/40 opacity-60",
                      )}
                    >
                      <div className="flex items-center gap-2 px-3 py-2.5">
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium leading-snug line-clamp-1">
                            <span className="text-muted-foreground font-normal">
                              {f.identificador.slice(-5)}
                            </span>
                            {" — "}
                            {item ? descBreve(item) : f.identificador}
                          </p>
                          <div className="flex flex-wrap gap-x-3 mt-0.5 text-xs text-muted-foreground">
                            <span>
                              Saldo: {formatQtd(saldo)}{" "}
                              {item ? unMedida(item) : ""}
                            </span>
                            <span className="text-foreground font-medium">
                              {formatCurrency(vUnit)}
                            </span>
                            {reservado !== undefined && (
                              <span className="text-amber-600 dark:text-amber-400 font-medium">
                                Qtd. Reservada: {formatQtd(reservado)}
                              </span>
                            )}
                          </div>
                          {bloqueio && <p className="text-xs text-destructive mt-1">{bloqueio}</p>}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-xs gap-1"
                            onClick={() => toggleExpand(f.identificador)}
                          >
                            {isExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" />
                            )}
                            {isExpanded ? "Fechar" : "Detalhes"}
                          </Button>
                          {!isSaldoZero && (
                            <Button
                              size="icon"
                              variant={isAdded ? "secondary" : "default"}
                              className="h-7 w-7"
                              title={
                                isAdded ? "Já adicionado" : "Adicionar item"
                              }
                              aria-label={
                                isAdded ? "Já adicionado" : "Adicionar item"
                              }
                              disabled={isAdded || !!bloqueio || atualizandoForn}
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
                            <p className="leading-relaxed">
                              {descDetalhada(item)}
                            </p>
                          </div>
                          <div className="grid grid-cols-4 gap-3">
                            <div>
                              <p className="text-xs text-muted-foreground">
                                Unidade de Medida
                              </p>
                              <p className="font-medium">{unMedida(item)}</p>
                            </div>
                            <div>
                              <p className="text-xs text-muted-foreground">
                                Qtd Homologada
                              </p>
                              <p className="font-medium">
                                {item.qtdHomologada != null
                                  ? formatQtd(item.qtdHomologada)
                                  : "—"}
                              </p>
                            </div>
                            <div>
                              <p className="text-xs text-muted-foreground">
                                Saldo Disponível
                              </p>
                              <p className="font-medium">{formatQtd(saldo)}</p>
                            </div>
                            <div>
                              <p className="text-xs text-muted-foreground">
                                Valor Unitário
                              </p>
                              <p className="font-medium text-green-700">
                                {formatCurrency(vUnit)}
                              </p>
                            </div>
                          </div>
                          {reservado !== undefined && (
                            <p className="text-xs text-amber-600 dark:text-amber-400 font-medium">
                              Saldo Reservado pela Unidade: {formatQtd(reservado)}{" "}
                              | Saldo Disponível para Requisição: {formatQtd(saldo)}
                            </p>
                          )}
                          <p className="text-xs text-muted-foreground font-mono">
                            Fornecimento: {f.identificador}
                          </p>
                        </div>
                      )}
                    </div>
                  );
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
                  onClick={() =>
                    setCatalogPage((p) => Math.min(totalCatalogPages, p + 1))
                  }
                  disabled={catalogPage === totalCatalogPages}
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
          </div>

          {/* RIGHT — cart */}
          <div className="col-span-2 flex flex-col border rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b bg-muted/20 shrink-0">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">
                  Selecionados{" "}
                  <span className="text-muted-foreground font-normal">
                    ({map.items.size})
                  </span>
                </p>
                <span className="text-sm font-bold text-green-700">
                  {formatCurrency(map.totalValue)}
                </span>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y">
              {map.items.size === 0 ? (
                <div className="flex items-center justify-center h-40 text-muted-foreground text-sm text-center px-4">
                  Nenhum item adicionado. Use o{" "}
                  <span className="mx-1 font-bold">(+)</span> para adicionar.
                </div>
              ) : (
                Array.from(map.items.entries()).map(([idForn, entry]) => {
                  const vUnit = valUnitario(entry.fornecimento);
                  const saldoMax = saldoEfetivo(entry.fornecimento, reservaMap);
                  const uMed = unMedida(entry.item);
                  const qtdExcedeSaldo = entry.quantidade > saldoMax;
                  const atual = fornecimentos.find(f => f.identificador === idForn);
                  const bloqueio = !isLoading && !erroFornecimentos
                    ? atual ? motivoBloqueio(atual) : 'Fornecimento indisponível. Remova este item.'
                    : null;
                  return (
                    <div key={idForn} className="px-3 py-3 space-y-2.5">
                      {bloqueio && <p className="text-xs text-destructive" role="alert">{bloqueio}</p>}
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-medium leading-snug line-clamp-2 flex-1">
                          <span className="text-muted-foreground font-normal">
                            {idForn.slice(-5)}
                          </span>
                          {" — "}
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

                      <p className="text-xs text-muted-foreground">
                        {formatCurrency(vUnit)} / {uMed}
                        {" · "}
                        Saldo: {formatQtd(saldoMax)} {uMed}
                      </p>

                      <div className="flex items-center gap-2">
                        <div className="flex rounded-md border overflow-hidden shrink-0">
                          <button
                            type="button"
                            onClick={() => map.handleModo(idForn, "qtd")}
                            className={cn(
                              "px-2.5 py-1 text-xs",
                              entry.modo === "qtd"
                                ? "bg-primary text-primary-foreground"
                                : "bg-background text-muted-foreground hover:bg-muted",
                            )}
                          >
                            Qtd
                          </button>
                          <button
                            type="button"
                            onClick={() => map.handleModo(idForn, "valor")}
                            className={cn(
                              "px-2.5 py-1 text-xs",
                              entry.modo === "valor"
                                ? "bg-primary text-primary-foreground"
                                : "bg-background text-muted-foreground hover:bg-muted",
                            )}
                          >
                            Valor
                          </button>
                        </div>
                        {entry.modo === "qtd" ? (
                          <Input
                            type="number"
                            min={0}
                            step={1}
                            value={entry.quantidade.toFixed(5)}
                            onChange={(e) =>
                              map.handleQtd(idForn, Number(e.target.value))
                            }
                            className={cn(
                              "h-8 flex-1 text-sm",
                              qtdExcedeSaldo && "border-destructive",
                            )}
                          />
                        ) : (
                          <Input
                            type="text"
                            inputMode="numeric"
                            autoFocus
                            value={map.getValorDisplay(idForn)}
                            onClick={(e) => {
                              const t = e.currentTarget;
                              t.selectionStart = t.selectionEnd =
                                t.value.length;
                            }}
                            onKeyDown={(e) =>
                              map.handleCurrencyKeyDown(idForn, e)
                            }
                            onChange={() => {}}
                            className={cn(
                              "h-8 flex-1 text-sm",
                              qtdExcedeSaldo && "border-destructive",
                            )}
                          />
                        )}
                      </div>

                      <p
                        aria-live="polite"
                        className={cn(
                          "text-xs text-right",
                          qtdExcedeSaldo
                            ? "text-destructive"
                            : "text-muted-foreground",
                        )}
                      >
                        {entry.modo === "qtd"
                          ? `= ${formatCurrency(vUnit * entry.quantidade)}`
                          : `Qtd calculada: ${formatQtd(entry.quantidade)}`}
                        {qtdExcedeSaldo &&
                          ` · excede saldo (máx: ${formatQtd(saldoMax)} ${uMed})`}
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      <div className="flex justify-between shrink-0 pt-1">
        <Button variant="ghost" onClick={onBack}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Voltar
        </Button>
        <Button
          onClick={handleNext}
          disabled={isLoading || atualizandoForn || erroFornecimentos || map.items.size === 0}
        >
          Revisar Requisição
          <ArrowRight className="ml-2 h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
