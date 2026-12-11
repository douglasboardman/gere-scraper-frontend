import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Plus, Loader2 } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import type { ColumnDef } from '@tanstack/react-table'
import { unidadesApi } from '@/api/unidades.api'
import { getApiErrorMessage } from '@/lib/api-error'
import { qk } from '@/lib/query-keys'
import { PageHeader } from '@/components/shared/PageHeader'
import { DataTable } from '@/components/shared/DataTable'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { formatCNPJ } from '@/lib/utils'
import { usePermission } from '@/hooks/usePermission'
import type { IUnidade } from '@/types'

const unidadeSchema = z.object({
  uasg: z.string().min(1, 'UASG é obrigatória'),
  codUorg: z.string().min(1, 'Código UORG é obrigatório'),
})

type UnidadeFormData = z.infer<typeof unidadeSchema>

export function UnidadesPage() {
  const { can } = usePermission()
  const queryClient = useQueryClient()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [subunidadeOpen, setSubunidadeOpen] = useState(false)

  const { data: unidades = [], isLoading } = useQuery({
    queryKey: qk.unidades.all,
    queryFn: unidadesApi.listar,
  })

  const form = useForm<UnidadeFormData>({
    resolver: zodResolver(unidadeSchema),
    defaultValues: {
      uasg: '',
      codUorg: '',
    },
  })

  const mutation = useMutation({
    mutationFn: (data: UnidadeFormData) => unidadesApi.criar(data),
    onSuccess: () => {
      toast.success('Unidade cadastrada com sucesso.')
      queryClient.invalidateQueries({ queryKey: qk.unidades.all })
      setDialogOpen(false)
      form.reset()
    },
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, 'Erro ao cadastrar unidade.'))
    },
  })

  const criarSubunidade = useMutation({
    mutationFn: unidadesApi.criarSubunidade,
    onSuccess: () => {
      toast.success('Subunidade cadastrada.')
      queryClient.invalidateQueries({ queryKey: qk.unidades.all })
      queryClient.invalidateQueries({ queryKey: qk.auth.unidades })
      setSubunidadeOpen(false)
    },
    onError: (error: unknown) => toast.error(getApiErrorMessage(error, 'Erro ao cadastrar subunidade.')),
  })

  const columns: ColumnDef<IUnidade, unknown>[] = [
    {
      accessorKey: 'uasg',
      header: 'UASG',
      cell: ({ row }) => (
        <span className="text-sm">
          <span className="font-mono font-medium">{row.original.uasg}</span>
          {row.original.identUnidadeTitular && (
            <span className="block text-xs text-muted-foreground">
              Compartilhada com {unidades.find(u => u.identificador === row.original.identUnidadeTitular)?.nomeAbrev ?? 'a titular'}
            </span>
          )}
        </span>
      ),
    },
    {
      accessorKey: 'cnpj',
      header: 'CNPJ',
      cell: ({ row }) => (
        <span className="font-mono text-sm">
          {row.original.cnpj ? formatCNPJ(row.original.cnpj) : '—'}
        </span>
      ),
    },
    {
      accessorKey: 'nome',
      header: 'Nome',
      cell: ({ row }) => (
        <span className="text-sm font-medium">{row.original.nome ?? '—'}</span>
      ),
    },
    {
      accessorKey: 'nomeAbrev',
      header: 'Nome Abreviado',
      cell: ({ row }) => (
        <span className="text-sm">{row.original.nomeAbrev ?? '—'}</span>
      ),
    },
    {
      accessorKey: 'localidade',
      header: 'Localidade',
      cell: ({ row }) => (
        <span className="text-sm text-muted-foreground">
          {row.original.localidade ?? '—'}
        </span>
      ),
    },
    {
      accessorKey: 'codGestao',
      header: 'Cód. Gestão',
      cell: ({ row }) => (
        <span className="text-sm">{row.original.codGestao ?? '—'}</span>
      ),
    },
  ]

  return (
    <div>
      <PageHeader
        title="Unidades"
        subtitle="Unidades gestoras e participantes cadastradas"
        actions={
          can('manage:unidades') ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setSubunidadeOpen(true)}>Cadastrar subunidade</Button>
              <Button onClick={() => setDialogOpen(true)}>
                <Plus className="h-4 w-4" />
                Cadastrar unidade
              </Button>
            </div>
          ) : undefined
        }
      />

      <DataTable
        columns={columns}
        data={unidades}
        isLoading={isLoading}
        searchPlaceholder="Buscar por nome ou UASG..."
        emptyMessage="Nenhuma unidade encontrada."
      />

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Cadastrar Unidade</DialogTitle>
            <DialogDescription>
              Informe a UASG e o código UORG. Os demais dados serão coletados automaticamente dos portais de transparência.
            </DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form
              onSubmit={form.handleSubmit((data) => mutation.mutate(data))}
              className="space-y-4"
            >
              <div className="grid grid-cols-2 gap-3">
                <FormField
                  control={form.control}
                  name="uasg"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>UASG *</FormLabel>
                      <FormControl>
                        <Input placeholder="Ex: 158140" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="codUorg"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Cód. UORG *</FormLabel>
                      <FormControl>
                        <Input placeholder="Ex: 643" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDialogOpen(false)}
                  disabled={mutation.isPending}
                >
                  Cancelar
                </Button>
                <Button type="submit" disabled={mutation.isPending}>
                  {mutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Buscando dados...
                    </>
                  ) : (
                    'Cadastrar'
                  )}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
      <Dialog open={subunidadeOpen} onOpenChange={setSubunidadeOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Cadastrar subunidade</DialogTitle>
            <DialogDescription>A subunidade utiliza a UASG da unidade titular selecionada.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(event) => {
            event.preventDefault()
            const dados = new FormData(event.currentTarget)
            const valor = (nome: string) => String(dados.get(nome) ?? '').trim()
            criarSubunidade.mutate({
              identUnidadeTitular: valor('titular'), codigoInstitucional: valor('codigo'),
              nome: valor('nome'), cidade: valor('cidade'), nomeReferenciaAta: valor('nomeAta'),
              codUorg: valor('uorg') || undefined,
            })
          }}>
            <div className="space-y-2">
              <Label htmlFor="subunidade-titular">Titular da UASG</Label>
              <select id="subunidade-titular" name="titular" defaultValue="" required className="h-10 w-full rounded-md border bg-background px-3 text-sm">
                <option value="" disabled>Selecione uma unidade titular</option>
                {unidades.filter(u => !u.identUnidadeTitular).map(u => (
                  <option key={u.identificador} value={u.identificador}>{u.uasg} · {u.nomeAbrev || u.nome}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="subunidade-codigo">Sigla</Label>
                <Input id="subunidade-codigo" name="codigo" required className="uppercase" placeholder="STG" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="subunidade-uorg">Código UORG (opcional)</Label>
                <Input id="subunidade-uorg" name="uorg" inputMode="numeric" pattern="[0-9]{1,9}" />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="subunidade-nome">Nome</Label>
              <Input id="subunidade-nome" name="nome" maxLength={180} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="subunidade-cidade">Cidade</Label>
              <Input id="subunidade-cidade" name="cidade" maxLength={150} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="subunidade-nome-ata">Denominação para atas</Label>
              <Input id="subunidade-nome-ata" name="nomeAta" maxLength={180} required />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={criarSubunidade.isPending} onClick={() => setSubunidadeOpen(false)}>Cancelar</Button>
              <Button type="submit" disabled={criarSubunidade.isPending}>
                {criarSubunidade.isPending ? 'Gravando…' : 'Cadastrar'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
