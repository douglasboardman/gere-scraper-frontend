import { useListState } from '@/hooks/useListState'
import { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { toast } from 'sonner'
import { Plus, Eye, Trash2, TriangleAlert, FileText, Handshake, Package } from 'lucide-react'
import type { ColumnDef, FilterFn } from '@tanstack/react-table'
import { contratacoesApi } from '@/api/contratacoes.api'
import { getApiErrorMessage } from '@/lib/api-error'
import { unidadesApi } from '@/api/unidades.api'
import { PageHeader } from '@/components/shared/PageHeader'
import { DataTable } from '@/components/shared/DataTable'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { Button } from '@/components/ui/button'
import { usePermission } from '@/hooks/usePermission'
import { useAuthStore } from '@/store/auth.store'
import { ENTITY } from '@/lib/utils'
import { correspondeBuscaContratacao } from '@/lib/contratacao-search'
import { qk } from '@/lib/query-keys'
import { displayNumEdital } from '@/lib/identifier-utils'
import type { IContratacao } from '@/types'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

const filtroGlobalContratacao: FilterFn<IContratacao> = (row, _columnId, valorBusca) =>
  correspondeBuscaContratacao(row.original, String(valorBusca ?? ''))

export function ContratacoesPage() {
  const navigate = useNavigate()
  const { can, isAdmin } = usePermission()
  const user = useAuthStore((s) => s.user)
  const queryClient = useQueryClient()
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [selectedUnidade, setSelectedUnidade] = useState<string>('')
  const [statusFilter, setStatusFilter] = useListState<string>('statusFilter', 'all')

  const { data: compras = [], isLoading } = useQuery({
    queryKey: qk.contratacoes.all,
    queryFn: contratacoesApi.listar,
  })

  const { data: unidades = [] } = useQuery({
    queryKey: qk.unidades.all,
    queryFn: unidadesApi.listar,
    enabled: isAdmin && !!deleteId,
  })

  const deleteTarget = compras.find((c) => c.identificador === deleteId)
  const participanteOptions = useMemo(() => {
    const participantes = deleteTarget?.unidadesParticipantes ?? []
    if (participantes.length) return participantes.flatMap(p => p.identificador
      ? [{ identificador: p.identificador, label: `${p.uasg} · ${p.codigoInstitucional ?? p.nome ?? p.identificador}` }] : [])
    return unidades.map(u => ({ identificador: u.identificador, label: `${u.uasg} · ${u.nomeAbrev || u.nome}` }))
  }, [deleteTarget, unidades])

  const deleteMutation = useMutation({
    mutationFn: ({ identificador, unidade }: { identificador: string; unidade?: string }) =>
      contratacoesApi.deletar(identificador, unidade),
    onSuccess: () => {
      toast.success('Contratação excluída com sucesso.')
      queryClient.invalidateQueries({ queryKey: qk.contratacoes.all })
      setDeleteId(null)
      setSelectedUnidade('')
    },
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, 'Erro ao excluir contratação.'))
    },
  })

  const filtered = statusFilter === 'all'
    ? compras
    : compras.filter((c) => (c.statusParticipacao ?? c.ultimaImportacao?.status) === statusFilter)

  const columns: ColumnDef<IContratacao, unknown>[] = [
    {
      accessorKey: 'identificador',
      header: 'Identificador',
      cell: ({ row }) => (
        <span className="font-mono text-sm font-medium">{row.original.identificador}</span>
      ),
    },
    {
      id: 'numContratacao',
      accessorFn: (contratacao) => displayNumEdital(contratacao.identificador),
      header: 'Núm. Contratação',
      cell: ({ row }) => (
        <span className="font-mono text-sm">{displayNumEdital(row.original.identificador)}</span>
      ),
    },
    {
      accessorKey: 'objeto',
      header: 'Objeto',
      cell: ({ row }) => (
        <span className="text-sm">{row.original.objeto ?? '—'}</span>
      ),
    },
    {
      accessorKey: 'uasgUnGestora',
      header: 'UASG Gestora',
    },
    {
      id: 'vigencia',
      header: 'Vigência',
      cell: ({ row }) => {
        const ini = row.original.iniVigencia
        const fim = row.original.fimVigencia
        if (!ini && !fim) return <span className="text-muted-foreground">—</span>
        const fmtDate = (d: string) => {
          const parsed = new Date(d)
          if (isNaN(parsed.getTime())) return '?'
          return format(parsed, 'dd/MM/yyyy', { locale: ptBR })
        }
        return (
          <span className="text-sm whitespace-nowrap">
            {ini ? fmtDate(ini) : '?'}
            {' → '}
            {fim ? fmtDate(fim) : '?'}
          </span>
        )
      },
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => {
        const c = row.original
        const status = c.statusParticipacao ?? c.ultimaImportacao?.status ?? ''
        return <StatusBadge status={status} />
      },
    },
    {
      id: 'acoes',
      header: () => <div className="text-right">Ações</div>,
      cell: ({ row }) => {
        const c = row.original
        const hasAtas = (c._count?.atas ?? 0) > 0
        const hasContratos = (c._count?.contratos ?? 0) > 0
        return (
          <div className="flex items-center justify-end gap-1">
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0"
              title="Ver detalhes"
              onClick={() => navigate(`/contratacoes/detalhe?id=${encodeURIComponent(c.identificador)}`)}
            >
              <Eye className="h-3.5 w-3.5" />
            </Button>
            {hasAtas && (
              <Button
                variant="ghost"
                size="sm"
                className="h-8 w-8 p-0"
                title="Ver Atas"
                onClick={() => navigate(`/atas?identContratacao=${c.identificador}`)}
              >
                <FileText className="h-3.5 w-3.5" />
              </Button>
            )}
            {hasContratos && (
              <Button
                variant="ghost"
                size="sm"
                className="h-8 w-8 p-0"
                title="Ver Contratos"
                onClick={() => navigate(`/contratos?identContratacao=${c.identificador}`)}
              >
                <Handshake className="h-3.5 w-3.5" />
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0"
              title="Ver Itens"
              onClick={() => navigate(`/itens?identContratacao=${c.identificador}`)}
            >
              <Package className="h-3.5 w-3.5" />
            </Button>
            {can('delete:contratacoes') && (
              <Button
                variant="ghost"
                size="sm"
                className="h-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                onClick={() => setDeleteId(c.identificador)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        )
      },
    },
  ]

  return (
    <div>
      <PageHeader
        title="Contratações"
        subtitle="Gerencie as contratações e pregões eletrônicos"
        entity={ENTITY.contratacao}
        actions={
          can('create:contratacoes') ? (
            <Button onClick={() => navigate('/contratacoes/nova')}>
              <Plus className="h-4 w-4" />
              Nova Contratação
            </Button>
          ) : undefined
        }
      />

      <div className="mb-4 flex gap-2">
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-48">
            <SelectValue placeholder="Filtrar por status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os status</SelectItem>
            <SelectItem value="Em_Processamento">Em Processamento</SelectItem>
            <SelectItem value="Processada">Processada</SelectItem>
            <SelectItem value="Inconsistente">Inconsistente</SelectItem>
            <SelectItem value="Disponivel">Disponível</SelectItem>
            <SelectItem value="Encerrada">Encerrada</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <DataTable
        columns={columns}
        data={filtered}
        isLoading={isLoading}
        searchLabel="Pesquisar contratações"
        searchPlaceholder="Ex.: 23/2026"
        searchDescription="Busque por número/ano, objeto, UASG gestora ou identificador."
        emptyMessage={isAdmin ? 'Nenhuma contratação encontrada.' : 'Nenhuma contratação encontrada para sua unidade.'}
        emptySearchMessage="Nenhuma contratação corresponde à pesquisa e aos filtros selecionados."
        hasActiveFilters={statusFilter !== 'all'}
        onClearFilters={() => setStatusFilter('all')}
        globalFilterFn={filtroGlobalContratacao}
        pageResetKey={statusFilter}
      />

      <ConfirmDialog
        open={!!deleteId}
        title="Excluir Contratação"
        description={`Tem certeza que deseja excluir a contratacao "${deleteId}"?`}
        confirmLabel="Excluir"
        variant="destructive"
        isLoading={deleteMutation.isPending}
        onConfirm={() => {
          if (!deleteId) return
          const unidade = isAdmin ? selectedUnidade : user?.unidade?.identificador
          if (!unidade) {
            toast.error('Selecione a unidade participante.')
            return
          }
          deleteMutation.mutate({ identificador: deleteId, unidade })
        }}
        onCancel={() => { setDeleteId(null); setSelectedUnidade('') }}
      >
        <div className="flex items-start gap-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-amber-800">
          <TriangleAlert className="mt-0.5 h-10 w-10 shrink-0 text-amber-500" />
          <p className="text-sm leading-relaxed">
            Esta operação remove os dados da participação selecionada. A exclusão integral exige um administrador e a ausência de outras unidades participantes.
          </p>
        </div>
        {isAdmin && (
          <div className="mt-3">
            <label className="text-sm font-medium mb-1.5 block">Unidade participante</label>
            <Select value={selectedUnidade} onValueChange={setSelectedUnidade}>
              <SelectTrigger>
                <SelectValue placeholder="Selecione a unidade participante" />
              </SelectTrigger>
              <SelectContent>
                {participanteOptions.map((p) => (
                  <SelectItem key={p.identificador} value={p.identificador}>{p.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </ConfirmDialog>
    </div>
  )
}
