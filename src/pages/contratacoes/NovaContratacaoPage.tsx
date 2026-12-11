import { useNavigate } from 'react-router-dom'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Loader2, Info } from 'lucide-react'
import { contratacoesApi, getContratacaoJaImportada, type ContratacaoJaImportada } from '@/api/contratacoes.api'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { buildDetailUrl } from '@/lib/identifier-utils'
import { getApiErrorMessage } from '@/lib/api-error'
import { unidadesApi } from '@/api/unidades.api'
import type { IContratacao, ModalidadeContratacao, AmparoLegal } from '@/types'
import { useAuthStore } from '@/store/auth.store'
import { qk } from '@/lib/query-keys'
import { usePermission } from '@/hooks/usePermission'
import { PageHeader } from '@/components/shared/PageHeader'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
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

const currentYear = new Date().getFullYear()

// value = enum Prisma (enviado à API), label = exibição para o usuário
const modalidades14133 = [
  { value: 'Pregao_Eletronico', label: 'Pregão Eletrônico' },
  { value: 'Pregao_Presencial', label: 'Pregão Presencial' },
  { value: 'Concorrencia_Eletronica', label: 'Concorrência Eletrônica' },
  { value: 'Concorrencia_Presencial', label: 'Concorrência Presencial' },
  { value: 'Dispensa', label: 'Dispensa' },
  { value: 'Inexigibilidade', label: 'Inexigibilidade' },
  { value: 'Chamada_Publica', label: 'Chamada Pública' },
] as const

// Modalidades válidas no SIASG para contratações sob a Lei 8.666/93
const modalidades8666 = [
  { value: 'Concorrencia', label: 'Concorrência' },
  { value: 'Pregao', label: 'Pregão' },
  { value: 'Dispensa', label: 'Dispensa' },
  { value: 'Inexigibilidade', label: 'Inexigibilidade' },
] as const

const allModalidadeValues = [
  ...modalidades14133.map(m => m.value),
  ...modalidades8666.map(m => m.value),
] as unknown as [string, ...string[]]

const novaCompraSchema = z.object({
  amparoLegal: z.enum(['LEI_14133_2021', 'LEI_8666_1993'], {
    errorMap: () => ({ message: 'Selecione o amparo legal' }),
  }),
  numContratacao: z.string().min(1, 'Número da contratação é obrigatório'),
  anoContratacao: z.string().regex(/^\d{4}$/, 'Ano deve ter 4 dígitos'),
  uasgUnGestora: z.string().min(1, 'UASG da unidade gestora é obrigatória'),
  modalidade: z.enum(allModalidadeValues, {
    errorMap: () => ({ message: 'Selecione a modalidade' }),
  }),
  identUnidadeParticipante: z.string().optional(),
  usarDocumentacao: z.boolean().optional(),
})

type NovaCompraFormData = z.infer<typeof novaCompraSchema>

export function NovaContratacaoPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { setActiveJobId, setActiveJobFormData } = useAuthStore()
  const { isAdmin } = usePermission()
  const [jaImportada, setJaImportada] = useState<ContratacaoJaImportada | null>(null)

  const { data: unidades = [] } = useQuery({
    queryKey: qk.unidades.all,
    queryFn: unidadesApi.listar,
    enabled: isAdmin,
  })

  const form = useForm<NovaCompraFormData>({
    resolver: zodResolver(novaCompraSchema),
    defaultValues: {
      amparoLegal: 'LEI_14133_2021',
      numContratacao: '',
      anoContratacao: String(currentYear),
      uasgUnGestora: '',
      modalidade: undefined,
      identUnidadeParticipante: undefined,
      usarDocumentacao: false,
    },
  })

  const amparoLegalAtual = useWatch({ control: form.control, name: 'amparoLegal' })
  const modalidadesDisponiveis = amparoLegalAtual === 'LEI_8666_1993' ? modalidades8666 : modalidades14133

  const mutation = useMutation({
    onMutate: () => setJaImportada(null),
    mutationFn: (data: NovaCompraFormData) =>
      contratacoesApi.criar({
        amparoLegal: data.amparoLegal as AmparoLegal,
        numContratacao: data.numContratacao,
        anoContratacao: data.anoContratacao,
        uasgUnGestora: data.uasgUnGestora,
        modalidade: data.modalidade as ModalidadeContratacao,
        ...(isAdmin && data.identUnidadeParticipante ? { identUnidadeParticipante: data.identUnidadeParticipante } : {}),
        ...(data.amparoLegal === 'LEI_14133_2021' && data.usarDocumentacao ? { usarDocumentacao: true } : {}),
      }),
    onSuccess: (result, variables) => {
      // setQueryData atualiza o cache diretamente, sem network round-trip nem respeito ao staleTime
      if (!result.reimport) {
        queryClient.setQueryData<IContratacao[]>(qk.contratacoes.all, (old) => [result.contratacao, ...(old ?? [])])
      }
      setActiveJobId(result.jobId)
      setActiveJobFormData({
        identContratacao: result.contratacao.identificador,
        numContratacao: variables.numContratacao,
        anoContratacao: variables.anoContratacao,
        uasgUnGestora: variables.uasgUnGestora,
        modalidade: variables.modalidade,
        amparoLegal: variables.amparoLegal,
      })

      const msg = result.reimport
        ? 'Contratação já processada. Importando fornecimentos para sua unidade...'
        : 'Contratação registrada! Acompanhe o progresso na barra inferior.'
      toast.success(msg, { duration: 6000 })
      navigate('/contratacoes')
    },
    onError: (error: unknown) => {
      const existente = getContratacaoJaImportada(error)
      if (existente) {
        setJaImportada(existente)
        queryClient.invalidateQueries({ queryKey: qk.contratacoes.all })
        return
      }
      toast.error(getApiErrorMessage(error, 'Erro ao registrar contratação.'))
    },
  })

  const onSubmit = (data: NovaCompraFormData) => {
    if (isAdmin && !data.identUnidadeParticipante) {
      form.setError('identUnidadeParticipante', { message: 'Selecione a unidade participante' })
      return
    }
    mutation.mutate(data)
  }

  return (
    <div>
      <PageHeader
        title="Importar Contratação"
        subtitle="Importe uma contratação do portal ContrataçõesGov para o sistema"
        actions={
          <Button variant="outline" onClick={() => navigate('/contratacoes')}>
            <ArrowLeft className="h-4 w-4" />
            Voltar
          </Button>
        }
      />

      {jaImportada && (
        <Alert className="mb-4 max-w-2xl">
          <Info className="h-4 w-4" />
          <AlertTitle>Contratação já importada</AlertTitle>
          <AlertDescription>
            <p>{jaImportada.message}</p>
            <Button
              className="mt-3"
              onClick={() => navigate(buildDetailUrl('/contratacoes/detalhe', jaImportada.identContratacao))}
            >
              Abrir contratação
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle className="text-base">Dados da Contratação</CardTitle>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="amparoLegal"
                  render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <FormLabel>Amparo Legal *</FormLabel>
                      <Select onValueChange={(v) => { field.onChange(v); form.resetField('modalidade') }} value={field.value}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Selecione o amparo legal..." />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="LEI_14133_2021">Lei 14.133/2021 — Nova Lei de Licitações</SelectItem>
                          <SelectItem value="LEI_8666_1993">Lei 8.666/1993 — Lei Anterior</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="numContratacao"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Número da Contratação *</FormLabel>
                      <FormControl>
                        <Input placeholder="Ex: 90010" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="anoContratacao"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Ano da Contratação *</FormLabel>
                      <FormControl>
                        <Input placeholder={String(currentYear)} {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="uasgUnGestora"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>UASG Unidade Gestora *</FormLabel>
                      <FormControl>
                        <Input placeholder="Ex: 158127" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="modalidade"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Modalidade *</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Selecione..." />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {modalidadesDisponiveis.map((m) => (
                            <SelectItem key={m.value} value={m.value}>
                              {m.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {isAdmin && (
                  <FormField
                    control={form.control}
                    name="identUnidadeParticipante"
                    render={({ field }) => (
                      <FormItem className="sm:col-span-2">
                        <FormLabel>Unidade Participante *</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Selecione a unidade participante..." />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {unidades.map((u) => (
                              <SelectItem key={u.identificador} value={u.identificador}>
                                {u.uasg} · {u.codigoInstitucional || u.nomeAbrev || u.nome}{u.cidade && ` · ${u.cidade}`}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}
                {amparoLegalAtual === 'LEI_14133_2021' && (
                  <FormField
                    control={form.control}
                    name="usarDocumentacao"
                    render={({ field }) => (
                      <FormItem className="sm:col-span-2 flex items-center gap-2 space-y-0">
                        <FormControl>
                          <input type="checkbox" checked={!!field.value} onChange={e => field.onChange(e.target.checked)} />
                        </FormControl>
                        <FormLabel>Conferir o rateio pela ata publicada</FormLabel>
                      </FormItem>
                    )}
                  />
                )}
              </div>

              <div className="flex gap-3 pt-2">
                <Button
                  type="submit"
                  disabled={mutation.isPending}
                >
                  {mutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Importando...
                    </>
                  ) : (
                    'Importar Contratação'
                  )}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => navigate('/contratacoes')}
                >
                  Cancelar
                </Button>
              </div>
            </form>
          </Form>
        </CardContent>
      </Card>
    </div>
  )
}
