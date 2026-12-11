import { documentalApi } from '@/api/importacao-documental.api'
import { ImportacaoDocumentalWizard } from '@/components/contratacao/ImportacaoDocumentalWizard'
import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { X, Loader2, CheckCircle2, AlertCircle, AlertTriangle } from 'lucide-react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useAuthStore } from '@/store/auth.store'
import { getApiErrorMessage } from '@/lib/api-error'
import { qk } from '@/lib/query-keys'
import { useJobStream } from '@/hooks/useJobStream'
import { Progress } from '@/components/ui/progress'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { buildDetailUrl, displayNumEdital } from '@/lib/identifier-utils'

const AMPARO_LEGAL_LABELS: Record<string, string> = {
  LEI_14133_2021: 'Lei 14.133/2021 (Nova Lei de Licitações)',
  LEI_8666_1993: 'Lei 8.666/1993',
}

const MODALIDADE_LABELS: Record<string, string> = {
  Pregao_Eletronico: 'Pregão Eletrônico',
  Pregao_Presencial: 'Pregão Presencial',
  Pregao: 'Pregão',
  Concorrencia_Eletronica: 'Concorrência Eletrônica',
  Concorrencia_Presencial: 'Concorrência Presencial',
  Concorrencia: 'Concorrência',
  Dispensa: 'Dispensa',
  Inexigibilidade: 'Inexigibilidade',
  Chamada_Publica: 'Chamada Pública',
}

export function ScrapingProgressBar() {
  const navigate = useNavigate()
  const { user, activeJobId, setActiveJobId, activeJobFormData } = useAuthStore()
  const [minimized, setMinimized] = useState(false)
  const [notFoundDialogOpen, setNotFoundDialogOpen] = useState(false)
  const [naoParticipanteDialogOpen, setNaoParticipanteDialogOpen] = useState(false)
  const [fonteIndisponivelDialogOpen, setFonteIndisponivelDialogOpen] = useState(false)
  const [documentalOpen, setDocumentalOpen] = useState(false)
  const [documentalJobId, setDocumentalJobId] = useState<string | null>(null)
  const retomadas = useRef(new Set<string>())
  const canceladas = useRef(new Set<string>())
  const queryClient = useQueryClient()
  const { progresso, itensProcessados, totalItens, atasProcessadas, atasTotal, mensagem, status, errorCode, isActive } =
    useJobStream(activeJobId)
  const cancelamento = useMutation({
    mutationFn: ({ jobId }: { jobId: string; jobAcompanhado: string | null }) => documentalApi.cancelar(jobId),
    onSuccess: (_, { jobId, jobAcompanhado }) => {
      canceladas.current.add(jobId)
      setDocumentalJobId(atual => atual === jobId ? null : atual)
      if (useAuthStore.getState().activeJobId === jobAcompanhado) setActiveJobId(null)
      toast.success('Importação cancelada.')
    },
    onError: error => toast.error(getApiErrorMessage(error, 'Não foi possível cancelar a importação.')),
  })

  useEffect(() => {
    if (!user || !['admin', 'gestor_orgao', 'gestor_unidade', 'gestor_contratacoes'].includes(user.role)) return
    let ativo = true
    documentalApi.retomar().then(s => {
      if (!ativo) return
      const atual = useAuthStore.getState().activeJobId
      if (!s) {
        setDocumentalJobId(jobId => jobId && jobId === atual && retomadas.current.has(jobId) ? jobId : null)
        return
      }
      if (canceladas.current.has(s.jobId)) return
      const pertence = !atual || atual === s.jobId || atual === s.novoJobId
      if (!pertence) return
      setDocumentalJobId(s.jobId)
      if (!retomadas.current.has(s.jobId)) {
        retomadas.current.add(s.jobId)
        setActiveJobId(s.novoJobId || s.jobId); setFonteIndisponivelDialogOpen(false); setDocumentalOpen(true)
      }
    }).catch(() => {})
    return () => { ativo = false }
  }, [user?.id, activeJobId, status])

  useEffect(() => {
    if (status === 'completed' || status === 'failed') {
      setMinimized(false)
      queryClient.invalidateQueries({ queryKey: qk.contratacoes.all })
    }
  }, [status, queryClient])

  useEffect(() => {
    setMinimized(false)
  }, [activeJobId])

  useEffect(() => {
    if (status === 'failed' && errorCode === 'CONTRATACAO_NOT_FOUND') {
      setNotFoundDialogOpen(true)
    }
    if (status === 'failed' && errorCode === 'UASG_NAO_PARTICIPANTE') {
      setNaoParticipanteDialogOpen(true)
    }
    if (activeJobId && !retomadas.current.has(activeJobId) && !documentalJobId && status === 'failed' && ['FONTE_EXTERNA_INDISPONIVEL', 'CONTRATOS_GOV_INDISPONIVEL', 'RATEIO_DOCUMENTAL_NECESSARIO', 'RATEIO_EM_CONFERENCIA'].includes(errorCode || '')) {
      setFonteIndisponivelDialogOpen(true)
    }
  }, [activeJobId, status, errorCode, documentalJobId])

  const handleNotFoundDialogClose = () => {
    setNotFoundDialogOpen(false)
    setActiveJobId(null)
  }

  const handleNotFoundRetry = () => {
    setNotFoundDialogOpen(false)
    setActiveJobId(null)
    navigate('/contratacoes/nova')
  }

  const handleNaoParticipanteDialogClose = () => {
    setNaoParticipanteDialogOpen(false)
    setActiveJobId(null)
  }

  const handleFonteIndisponivelDialogClose = () => {
    setFonteIndisponivelDialogOpen(false)
    setActiveJobId(null)
  }

  // Don't render if no active job
  if (!activeJobId && !documentalJobId) return null

  // When the "not a participant" dialog is open, render only the dialog (no progress bar)
  if (naoParticipanteDialogOpen) {
    return (
      <Dialog open onOpenChange={(open) => { if (!open) handleNaoParticipanteDialogClose() }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-600">
              <AlertTriangle className="h-5 w-5" />
              Unidade não é participante
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground">
              {mensagem || 'A unidade não possui contratos registrados nesta contratação e não pôde ser adicionada como participante.'}
            </DialogDescription>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            A participação é confirmada quando a unidade possui fornecimentos ou contratos
            registrados nesta contratação. Se a contratação for recente, os dados podem ainda
            não estar disponíveis nas fontes consultadas — tente novamente em algumas horas.
          </p>
          <DialogFooter>
            <Button onClick={handleNaoParticipanteDialogClose}>
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    )
  }

  if (documentalOpen) return <ImportacaoDocumentalWizard jobId={documentalJobId || activeJobId!} onClose={() => {
    setDocumentalOpen(false); setFonteIndisponivelDialogOpen(false)
  }} onImportar={jobId => { setDocumentalOpen(false); setFonteIndisponivelDialogOpen(false); setActiveJobId(jobId) }} />

  if (fonteIndisponivelDialogOpen) {
    const exigeRateio = errorCode === 'RATEIO_DOCUMENTAL_NECESSARIO' || errorCode === 'RATEIO_EM_CONFERENCIA'
    const podeConsultarAta = errorCode === 'CONTRATOS_GOV_INDISPONIVEL' || errorCode === 'RATEIO_DOCUMENTAL_NECESSARIO'
    return (
      <Dialog open onOpenChange={(open) => { if (!open) handleFonteIndisponivelDialogClose() }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-600">
              <AlertTriangle className="h-5 w-5" />
              {exigeRateio ? 'Rateio em conferência' : 'Importação cancelada'}
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground">
              {mensagem || 'A fonte oficial de dados está temporariamente indisponível. A importação foi interrompida porque não foi possível confirmar os dados necessários.'}
            </DialogDescription>
          </DialogHeader>
          {!exigeRateio && <p className="text-sm text-muted-foreground">
            Tente importar novamente quando o serviço oficial estiver disponível. A indisponibilidade da fonte não significa que a unidade não seja participante da contratação.
          </p>}
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={handleFonteIndisponivelDialogClose}>Fechar</Button>
            {podeConsultarAta && <Button onClick={() => { setFonteIndisponivelDialogOpen(false); setDocumentalJobId(activeJobId); if (activeJobId) retomadas.current.add(activeJobId); setDocumentalOpen(true) }}>Conferir ata publicada</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    )
  }

  const handleClose = () => {
    if (status === 'completed' || status === 'failed') {
      setActiveJobId(null)
    } else {
      setMinimized(true)
    }
  }

  const isFailed = status === 'failed'
  const isCompleted = status === 'completed'
  const conferenciaPendente = !activeJobId && !!documentalJobId
  const podeGerenciarConferencia = documentalJobId && (
    conferenciaPendente || (isFailed && (documentalJobId === activeJobId || errorCode === 'IMPORTACAO_DOCUMENTAL_FALHOU'))
  )

  return (
    <>
      <div
        className={cn(
          'fixed bottom-0 left-0 right-0 z-50 px-4 py-3 transition-all duration-300',
          isFailed ? 'bg-red-900' : 'bg-[#272626]'
        )}
      >
        {minimized ? (
          <div className="flex items-center justify-between max-w-[theme(screens.xl)] mx-auto">
            <div className="flex items-center gap-2 text-white text-sm">
              <Loader2 className="h-4 w-4 animate-spin text-green-400" />
              <span>Processamento em andamento...</span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="text-white hover:bg-white/10 h-7"
              onClick={() => setMinimized(false)}
            >
              Expandir
            </Button>
          </div>
        ) : (
          <div className="max-w-[theme(screens.xl)] mx-auto">
            <div className="flex flex-wrap items-center gap-3">
              {/* Icon */}
              <div className="shrink-0">
                {isCompleted ? (
                  <CheckCircle2 className="h-5 w-5 text-green-400" />
                ) : isFailed ? (
                  <AlertCircle className="h-5 w-5 text-red-400" />
                ) : conferenciaPendente ? (
                  <AlertTriangle className="h-5 w-5 text-amber-400" />
                ) : (
                  <Loader2 className="h-5 w-5 animate-spin text-green-400" />
                )}
              </div>

              {/* Content */}
              <div className="flex-1 min-w-0 basis-48 sm:basis-0">
                <div className="flex items-center justify-between mb-1">
                  <p className="text-white text-sm font-medium truncate">
                    {isCompleted
                      ? 'Importação concluída!'
                      : isFailed
                      ? 'Erro no processamento'
                      : conferenciaPendente ? 'Conferência documental pendente' : `Processando: ${mensagem || 'Aguarde...'}`}
                  </p>
                  <div className="text-xs text-gray-400 ml-4 shrink-0">
                    {atasTotal > 0 && (
                      <span className="mr-3">
                        {atasProcessadas}/{atasTotal} atas
                      </span>
                    )}
                    {totalItens > 0 && (
                      <span>
                        {itensProcessados}/{totalItens} itens
                      </span>
                    )}
                  </div>
                </div>

                {!conferenciaPendente && (
                  <Progress
                    value={progresso}
                    className={cn(
                      'h-1.5',
                      isFailed ? 'bg-red-700 [&>div]:bg-red-400' : 'bg-white/20 [&>div]:bg-green-400'
                    )}
                  />
                )}
                {isFailed && mensagem && <p role="alert" className="mt-1 text-sm text-red-100">{mensagem}</p>}
              {isCompleted && activeJobFormData && (
                  <p className="mt-1 text-xs text-gray-300">
                    Contratação {displayNumEdital(activeJobFormData.identContratacao)} · UASG gestora {activeJobFormData.uasgUnGestora}
                  </p>
                )}
              </div>

              {documentalJobId && podeGerenciarConferencia && (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" disabled={cancelamento.isPending} onClick={() => {
                    if (!activeJobId) setActiveJobId(documentalJobId)
                    setDocumentalOpen(true)
                    setFonteIndisponivelDialogOpen(false)
                  }}>Retomar conferência</Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={cancelamento.isPending}
                    onClick={() => cancelamento.mutate({ jobId: documentalJobId, jobAcompanhado: activeJobId })}
                  >
                    {cancelamento.isPending ? 'Cancelando…' : 'Cancelar importação'}
                  </Button>
                </div>
              )}
              {isCompleted && activeJobFormData && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    navigate(buildDetailUrl('/contratacoes/detalhe', activeJobFormData.identContratacao))
                    setActiveJobId(null)
                  }}
                >
                  Abrir contratação
                </Button>
              )}

              {/* Percentage */}
              {!conferenciaPendente && (
                <div className="text-white text-sm font-semibold w-10 text-right shrink-0">
                  {progresso}%
                </div>
              )}

              {/* Close button */}
              {!podeGerenciarConferencia && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-gray-400 hover:text-white hover:bg-white/10 shrink-0"
                  onClick={handleClose}
                  title={isActive ? 'Minimizar' : 'Fechar'}
                  aria-label={isActive ? 'Minimizar' : 'Fechar'}
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
        )}
      </div>

      <Dialog open={notFoundDialogOpen} onOpenChange={(open) => { if (!open) handleNotFoundDialogClose() }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-600">
              <AlertTriangle className="h-5 w-5" />
              Contratação não localizada
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground">
              A contratação informada não foi encontrada nas bases de dados governamentais
              com os parâmetros informados. O processo de importação não foi concluído.
            </DialogDescription>
          </DialogHeader>

          {activeJobFormData && (
            <div className="rounded-md border bg-muted/40 px-4 py-3 text-sm space-y-1">
              <p className="font-medium text-foreground mb-2">Parâmetros informados:</p>
              <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-muted-foreground">
                <span className="font-medium text-foreground">Nº da Contratação</span>
                <span>{activeJobFormData.numContratacao}/{activeJobFormData.anoContratacao}</span>
                <span className="font-medium text-foreground">UASG Gestora</span>
                <span>{activeJobFormData.uasgUnGestora}</span>
                <span className="font-medium text-foreground">Modalidade</span>
                <span>{MODALIDADE_LABELS[activeJobFormData.modalidade] ?? activeJobFormData.modalidade}</span>
                <span className="font-medium text-foreground">Amparo Legal</span>
                <span>{AMPARO_LEGAL_LABELS[activeJobFormData.amparoLegal] ?? activeJobFormData.amparoLegal}</span>
              </div>
            </div>
          )}

          <p className="text-sm text-muted-foreground">
            Verifique os dados informados, em especial o <strong>Amparo Legal</strong> da contratação, e tente novamente.
          </p>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={handleNotFoundDialogClose}>
              Fechar
            </Button>
            <Button onClick={handleNotFoundRetry}>
              Nova Importação
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </>
  )
}
