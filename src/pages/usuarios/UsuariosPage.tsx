import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Plus, Loader2, Pencil, Trash2 } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import type { ColumnDef } from '@tanstack/react-table'
import { usuariosApi } from '@/api/usuarios.api'
import { getApiErrorMessage } from '@/lib/api-error'
import { unidadesApi } from '@/api/unidades.api'
import { uorgsApi } from '@/api/uorgs.api'
import { qk } from '@/lib/query-keys'
import { PageHeader } from '@/components/shared/PageHeader'
import { DataTable } from '@/components/shared/DataTable'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { IUsuario, UserRole } from '@/types'
import { usePermission } from '@/hooks/usePermission'
import { useAuthStore } from '@/store/auth.store'
import type { BadgeProps } from '@/components/ui/badge'
import { PasswordInput } from '@/components/ui/password-input'
import { PasswordStrengthIndicator } from '@/components/shared/PasswordStrengthIndicator'
import { strongPasswordSchema, meetsPasswordRules } from '@/lib/password'

type BadgeVariant = BadgeProps['variant']

const novoUsuarioSchema = z.object({
  nome: z.string().min(2, 'Nome deve ter pelo menos 2 caracteres'),
  email: z.string().email('E-mail inválido'),
  senha: strongPasswordSchema,
  role: z.enum(['admin', 'gestor_orgao', 'gestor_unidade', 'gestor_contratos', 'gestor_financeiro', 'gestor_contratacoes', 'requisitante'] as const),
  unidade: z.string().optional(),
  identUorg: z.string().optional(),
})

type NovoUsuarioFormData = z.infer<typeof novoUsuarioSchema>

const roleLabels: Record<UserRole, string> = {
  admin:               'Administrador',
  gestor_orgao:        'Gestor do Órgão',
  gestor_unidade:      'Gestor de Unidade',
  gestor_contratos:    'Gestor de Contratos',
  gestor_financeiro:   'Gestor Financeiro',
  gestor_contratacoes: 'Gestor de Contratações',
  requisitante:        'Requisitante',
}

const roleBadgeVariants: Record<UserRole, BadgeVariant> = {
  admin:               'default',
  gestor_orgao:        'destructive',
  gestor_unidade:      'success',
  gestor_contratos:    'info',
  gestor_financeiro:   'purple',
  gestor_contratacoes: 'warning',
  requisitante:        'secondary',
}

export function UsuariosPage() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null)

  const { isAdmin, isGestorOrgao, role } = usePermission()
  const currentUser = useAuthStore((s) => s.user)

  const { data: usuariosRaw = [], isLoading } = useQuery({
    queryKey: qk.usuarios.all,
    queryFn: usuariosApi.listar,
  })

  // Remove o próprio usuário logado da lista (edição do próprio perfil fica na página de perfil)
  // gestor_unidade também não vê usuários admin
  const usuarios = usuariosRaw
    .filter((u) => u.id !== currentUser?.id)
    .filter((u) => isAdmin || u.role !== 'admin')

  const { data: unidades = [] } = useQuery({
    queryKey: qk.unidades.all,
    queryFn: unidadesApi.listar,
  })

  const form = useForm<NovoUsuarioFormData>({
    resolver: zodResolver(novoUsuarioSchema),
    defaultValues: {
      nome: '',
      email: '',
      senha: '',
      role: 'requisitante',
      unidade: '',
      identUorg: '',
    },
  })

  const selectedRole = form.watch('role')
  const selectedUnidade = form.watch('unidade')
  const senhaValue = form.watch('senha') ?? ''

  const { data: uorgs = [], isLoading: uorgsLoading } = useQuery({
    queryKey: qk.uorgs.byUnidade(selectedUnidade!),
    queryFn: () => uorgsApi.listarPorUnidade(selectedUnidade!),
    enabled: !!selectedUnidade,
  })

  const criarMutation = useMutation({
    mutationFn: (data: NovoUsuarioFormData) => usuariosApi.criar(data),
    onSuccess: () => {
      toast.success('Usuário criado com sucesso.')
      queryClient.invalidateQueries({ queryKey: qk.usuarios.all })
      setDialogOpen(false)
      form.reset()
    },
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, 'Erro ao criar usuário.'))
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => usuariosApi.deletar(id),
    onSuccess: () => {
      toast.success('Usuário excluído com sucesso.')
      queryClient.invalidateQueries({ queryKey: qk.usuarios.all })
      setDeleteConfirmId(null)
    },
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, 'Erro ao excluir usuário.'))
      setDeleteConfirmId(null)
    },
  })

  const toggleAtivoMutation = useMutation({
    mutationFn: (id: string) => usuariosApi.toggleAtivo(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: qk.usuarios.all })
      const previous = queryClient.getQueryData<IUsuario[]>(qk.usuarios.all)
      queryClient.setQueryData<IUsuario[]>(qk.usuarios.all, (old) =>
        old?.map((u) => u.id === id ? { ...u, ativo: !u.ativo } : u) ?? []
      )
      const toastId = toast.loading('Processando...')
      return { previous, toastId }
    },
    onSuccess: (usuario, _id, context) => {
      toast.success(`Usuário ${usuario.ativo ? 'ativado' : 'desativado'} com sucesso.`, { id: context?.toastId })
      queryClient.invalidateQueries({ queryKey: qk.usuarios.all })
    },
    onError: (_error, _id, context) => {
      if (context?.previous) queryClient.setQueryData(qk.usuarios.all, context.previous)
      toast.error('Erro ao alterar status do usuário.', { id: context?.toastId })
    },
  })

  const columns: ColumnDef<IUsuario, unknown>[] = [
    {
      accessorKey: 'nome',
      header: 'Nome',
      cell: ({ row }) => (
        <span className="text-sm font-medium">{row.original.nome}</span>
      ),
    },
    {
      accessorKey: 'email',
      header: 'E-mail',
      cell: ({ row }) => (
        <span className="text-sm text-muted-foreground">{row.original.email}</span>
      ),
    },
    {
      accessorKey: 'role',
      header: 'Perfil',
      cell: ({ row }) => (
        <Badge variant={roleBadgeVariants[row.original.role] ?? 'secondary'}>
          {roleLabels[row.original.role] ?? row.original.role}
        </Badge>
      ),
    },
    {
      id: 'ativo',
      header: 'Ativo',
      cell: ({ row }) => (
        <Switch
          checked={row.original.ativo}
          onCheckedChange={() => toggleAtivoMutation.mutate(row.original.id)}
          disabled={toggleAtivoMutation.isPending && toggleAtivoMutation.variables === row.original.id}
        />
      ),
    },
    {
      id: 'acoes',
      header: '',
      cell: ({ row }) => {
        const targetRole = row.original.role
        const rolesAcimaGestorUnidade = ['admin', 'gestor_orgao', 'gestor_unidade']
        const podeEditar =
          isAdmin ||
          isGestorOrgao ||
          (role === 'gestor_unidade' && !rolesAcimaGestorUnidade.includes(targetRole))
        return (
        <div className="flex gap-1">
          {podeEditar && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate(`/usuarios/${row.original.id}`)}
          >
            <Pencil className="h-4 w-4" />
          </Button>
          )}
          {isAdmin && (
            <Button
              variant="ghost"
              size="sm"
              className="text-destructive hover:bg-destructive hover:text-white"
              onClick={() => setDeleteConfirmId(row.original.id)}
            >
              <Trash2 className="h-4 w-4" />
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
        title="Usuários"
        subtitle="Gerenciamento de usuários do sistema"
        actions={
          <Button onClick={() => setDialogOpen(true)}>
            <Plus className="h-4 w-4" />
            Novo Usuário
          </Button>
        }
      />

      <DataTable
        columns={columns}
        data={usuarios}
        isLoading={isLoading}
        searchPlaceholder="Buscar por nome ou e-mail..."
        emptyMessage="Nenhum usuário encontrado."
      />

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Criar Novo Usuário</DialogTitle>
            <DialogDescription>
              O usuário será criado já ativo no sistema.
            </DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form
              onSubmit={form.handleSubmit((data) => criarMutation.mutate(data))}
              className="space-y-4"
            >
              <FormField
                control={form.control}
                name="nome"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Nome *</FormLabel>
                    <FormControl>
                      <Input placeholder="Nome completo" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>E-mail *</FormLabel>
                    <FormControl>
                      <Input type="email" placeholder="email@instituicao.gov.br" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="senha"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Senha *</FormLabel>
                    <FormControl>
                      <PasswordInput placeholder="Mínimo 10 caracteres" {...field} />
                    </FormControl>
                    <PasswordStrengthIndicator password={field.value} />
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="role"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Perfil *</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="requisitante">Requisitante</SelectItem>
                        <SelectItem value="gestor_contratos">Gestor de Contratos</SelectItem>
                        <SelectItem value="gestor_financeiro">Gestor Financeiro</SelectItem>
                        <SelectItem value="gestor_contratacoes">Gestor de Contratações</SelectItem>
                        <SelectItem value="gestor_unidade">Gestor de Unidade</SelectItem>
                        <SelectItem value="admin">Administrador</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {selectedRole !== 'admin' && (
                <>
                  <FormField
                    control={form.control}
                    name="unidade"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Unidade *</FormLabel>
                        <Select
                          onValueChange={(value) => {
                            field.onChange(value)
                            form.setValue('identUorg', '')
                          }}
                          value={field.value}
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Selecione a unidade..." />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {unidades.map((u) => (
                              <SelectItem key={u.identificador} value={u.identificador}>
                                {u.codigoInstitucional ? `${u.codigoInstitucional} · ` : ''}{u.cidade ?? u.nomeAbrev ?? u.nome} ({u.uasg})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="identUorg"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>UORG *</FormLabel>
                        <Select
                          onValueChange={field.onChange}
                          value={field.value}
                          disabled={!selectedUnidade || uorgsLoading}
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue
                                placeholder={
                                  !selectedUnidade
                                    ? 'Selecione uma unidade primeiro'
                                    : uorgsLoading
                                      ? 'Carregando...'
                                      : 'Selecione a UORG...'
                                }
                              />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {uorgs.map((uorg) => (
                              <SelectItem key={uorg.identificador} value={uorg.identificador}>
                                {uorg.sigla ? `${uorg.sigla} - ` : ''}{uorg.nome}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </>
              )}

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDialogOpen(false)}
                >
                  Cancelar
                </Button>
                <Button type="submit" disabled={criarMutation.isPending || !meetsPasswordRules(senhaValue).allMet}>
                  {criarMutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Criando...
                    </>
                  ) : (
                    'Criar Usuário'
                  )}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Dialog de confirmação de exclusão */}
      <Dialog open={!!deleteConfirmId} onOpenChange={(open) => { if (!open) setDeleteConfirmId(null) }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Excluir Usuário</DialogTitle>
            <DialogDescription>
              Esta ação é irreversível. O usuário será permanentemente excluído do sistema. Deseja continuar?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteConfirmId(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              onClick={() => deleteConfirmId && deleteMutation.mutate(deleteConfirmId)}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Excluindo...
                </>
              ) : (
                'Excluir'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
