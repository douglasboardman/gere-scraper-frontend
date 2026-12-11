import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { documentalApi } from '@/api/importacao-documental.api';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';

const etapas = [
  'Documentos',
  'Modelo e extração',
  'Unidade participante',
  'Conferência',
];
const dinheiro = (v: string, casas = 2) =>
  Number(v).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: casas,
  });
const quantidade = (v: string) =>
  Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 5 });
const mensagemErro = (e: any) =>
  e?.response?.data?.message ||
  e?.message ||
  'Não foi possível concluir a operação.';

export function ImportacaoDocumentalWizard({
  jobId,
  onClose,
  onImportar,
}: {
  jobId: string;
  onClose: () => void;
  onImportar: (jobId: string) => void;
}) {
  const [id, setId] = useState<string | null>(null);
  const [etapa, setEtapa] = useState(0);
  const [beneficiaria, setBeneficiaria] = useState('');
  const [pagina, setPagina] = useState(1);
  const [aceite, setAceite] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [tentativa, setTentativa] = useState(0);
  const iniciar = () => setTentativa((t) => t + 1);
  useEffect(() => {
    let cancelado = false;
    setId(null);
    setEtapa(0);
    setBeneficiaria('');
    setAceite(false);
    setOcupado(true);
    setErro('');
    void documentalApi.iniciar(jobId).then(
      (s) => {
        if (!cancelado) { setId(s.id); setOcupado(false); }
      },
      (e) => {
        if (!cancelado) { setErro(mensagemErro(e)); setOcupado(false); }
      },
    );
    return () => { cancelado = true; };
  }, [jobId, tentativa]);
  const sessao = useQuery({
    queryKey: ['importacao-documental', id],
    queryFn: () => documentalApi.obter(id!),
    enabled: !!id,
    refetchInterval: (q) =>
      ['CARREGANDO', 'EXTRAINDO', 'IMPORTANDO'].includes(
        q.state.data?.status || '',
      )
        ? 2000
        : false,
  });
  const s = sessao.data;
  useEffect(() => {
    if (!s) return;
    if (['DOCUMENTOS', 'EXTRAINDO', 'FALHA_EXTRACAO'].includes(s.status))
      setEtapa(1);
    if (s.status === 'FALHA_IMPORTACAO' && s.cidade) {
      setBeneficiaria(s.unidade.identificador); setEtapa(3);
    } else if (['PRONTA', 'FALHA_IMPORTACAO'].includes(s.status))
      setEtapa((e) => Math.max(e, 2));
    if (['IMPORTANDO', 'IMPORTADA'].includes(s.status) && s.novoJobId)
      onImportar(s.novoJobId);
  }, [s?.status, s?.novoJobId]);
  useEffect(() => {
    setAceite(false);
    setPagina(1);
  }, [beneficiaria, s?.hash]);
  const previa = useQuery({
    queryKey: ['importacao-documental-previa', id, beneficiaria, pagina, s?.hash],
    queryFn: () => documentalApi.previa(id!, beneficiaria, pagina),
    enabled: !!id && !!beneficiaria && etapa === 3,
  });
  const executar = async (acao: () => Promise<unknown>) => {
    setOcupado(true);
    setErro('');
    try {
      await acao();
      await sessao.refetch();
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setOcupado(false);
    }
  };
  const processando =
    !!s && ['CARREGANDO', 'EXTRAINDO', 'IMPORTANDO'].includes(s.status);
  const falha = s?.status.startsWith('FALHA_');
  const importar = () =>
    executar(async () => {
      if (!s || !aceite || !previa.data || previa.data.hash !== s.hash ||
          previa.data.identUnidadeBeneficiaria !== beneficiaria) return;
      const r = await documentalApi.confirmar(s.id, beneficiaria, previa.data.hash);
      onImportar(r.jobId);
    });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !ocupado) onClose();
      }}
    >
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Importação a partir da documentação</DialogTitle>
          <DialogDescription>
            Contratação: {s?.identContratacao || 'Carregando…'}. Unidade de
            destino: {s?.unidade?.nome}{' '}
            {s?.unidade?.codigo && `· ${s.unidade.codigo} `}
            {s?.unidade?.uasg && `(UASG ${s.unidade.uasg})`}.
          </DialogDescription>
        </DialogHeader>
        <ol
          className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm"
          aria-label="Etapas da importação"
        >
          {etapas.map((nome, i) => (
            <li
              key={nome}
              aria-current={i === etapa ? 'step' : undefined}
              className={`rounded p-2 ${i === etapa ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}
            >
              {i + 1}. {nome}
            </li>
          ))}
        </ol>
        {(erro || sessao.error || previa.error || falha) && (
          <p
            role="alert"
            className="rounded border border-destructive p-3 text-sm text-destructive"
          >
            {erro ||
              (sessao.error && mensagemErro(sessao.error)) ||
              (previa.error && mensagemErro(previa.error)) ||
              s?.mensagem}
          </p>
        )}
        {!s && (
          <div className="py-6">
            {ocupado || sessao.isFetching ? (
              <Loader2 className="animate-spin" aria-label="Carregando" />
            ) : (
              <Button onClick={iniciar}>Tentar novamente</Button>
            )}
          </div>
        )}
        {s && etapa === 0 && (
          <div className="space-y-3 py-3">
            <p>
              Carregue as atas e seus documentos publicados no PNCP para esta
              contratação.
            </p>
            <Button
              disabled={ocupado || processando}
              onClick={() =>
                executar(() => documentalApi.etapa(s.id, 'carregar'))
              }
            >
              Carregar dados de documentos
            </Button>
          </div>
        )}
        {s && etapa === 1 && (
          <div className="space-y-3 py-3">
            <p>
              {s.atas} atas carregadas. Serão identificados os modelos com
              participantes e quantidades entre parênteses ou com uma linha por
              item e participante.
            </p>
            <p className="text-sm text-muted-foreground">
              As tabelas serão confrontadas com os itens, fornecedores, preços e
              quantidades homologadas no PNCP. Documentos ambíguos impedem a
              importação.
            </p>
            <Button
              disabled={ocupado || processando}
              onClick={() =>
                executar(() => documentalApi.etapa(s.id, 'extrair'))
              }
            >
              Identificar modelos e extrair tabelas
            </Button>
          </div>
        )}
        {s && etapa === 2 && (
          <div className="space-y-3">
            <p>
              {s.modelos.length} atas analisadas:{' '}
              {
                s.modelos.filter((m) => m.modelo === 'LINHA_POR_PARTICIPANTE')
                  .length
              }{' '}
              com linha por participante;{' '}
              {
                s.modelos.filter(
                  (m) => m.modelo === 'PARTICIPANTES_ENTRE_PARENTESES',
                ).length
              }{' '}
              com quantidades entre parênteses.
            </p>
            <fieldset className="rounded border p-3 space-y-2">
              <legend className="px-1">
                Selecione a beneficiária vinculada a este levantamento
              </legend>
              {s.cidades.map((c) => (
                <label
                  key={c.identUnidadeBeneficiaria ?? `${c.cidade}-${c.denominacao}`}
                  className={`flex items-center gap-3 border-b py-2 text-sm ${c.corresponde ? '' : 'text-muted-foreground'}`}
                >
                  <input
                    type="radio"
                    name="beneficiaria-documental"
                    value={c.identUnidadeBeneficiaria ?? ''}
                    disabled={!c.corresponde}
                    checked={beneficiaria === c.identUnidadeBeneficiaria}
                    onChange={() => setBeneficiaria(c.identUnidadeBeneficiaria ?? '')}
                  />
                  <span>
                    {c.cidade}{c.denominacao && ` (${c.denominacao})`} · {c.itens} itens em {c.atas} atas
                  </span>
                </label>
              ))}
            </fieldset>
            {!!s.pendencias?.length && (
              <ul className="list-disc pl-5" role="alert">
                {Array.from(new Set(s.pendencias)).map(mensagem => <li key={mensagem}>{mensagem}</li>)}
              </ul>
            )}
            {!s.cidades.some((c) => c.corresponde) && !s.pendencias?.length && (
              <p role="alert">
                As atas consultadas não identificaram parcelas da beneficiária de destino.
              </p>
            )}
            <Button disabled={!s.cidades.some(c => c.corresponde && c.identUnidadeBeneficiaria === beneficiaria)} onClick={() => setEtapa(3)}>
              Conferir itens da unidade
            </Button>
          </div>
        )}
        {s && etapa === 3 && (
          <div className="space-y-3">
            <p className="font-medium">Quantitativos de {s.unidade.nome}</p>
            <p className="text-sm text-muted-foreground">
              Os documentos informam as quantidades originais das atas.
              Fornecimentos já cadastrados, consumos e saldos serão preservados.
            </p>
            {previa.isFetching ? (
              <Loader2 className="animate-spin" aria-label="Carregando itens" />
            ) : (
              previa.data && (
                <>
                  <div className="overflow-x-auto border rounded">
                    <table className="w-full text-sm">
                      <thead className="bg-muted">
                        <tr>
                          {[
                            'Item no pregão',
                            'Ata',
                            'Descrição detalhada',
                            'Quantidade',
                            'Valor unitário',
                            'Valor total',
                          ].map((t) => (
                            <th className="p-2 text-left" key={t}>
                              {t}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {previa.data.itens.map((l) => (
                          <tr key={`${l.ata}-${l.item}`} className="border-t">
                            <td className="p-2">{l.item}</td>
                            <td className="p-2">
                              <a
                                className="underline"
                                target="_blank"
                                rel="noreferrer"
                                href={`${l.url}#page=${l.pagina}`}
                              >
                                {l.ata}
                              </a>
                            </td>
                            <td className="p-2 min-w-64">{l.descricao}
                              {l.textoParticipante && <div className="text-xs text-muted-foreground">{l.textoParticipante} · p. {l.pagina}</div>}
                            </td>
                            <td className="p-2">{quantidade(l.quantidade)}</td>
                            <td className="p-2 whitespace-nowrap">
                              {dinheiro(l.valorUnitario, 5)}
                            </td>
                            <td className="p-2 whitespace-nowrap">
                              {dinheiro(l.valorTotal)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex flex-wrap gap-3 items-center justify-between">
                    <span>
                      {previa.data.quantidadeItens} itens · Total:{' '}
                      {dinheiro(previa.data.valorTotal)}
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        disabled={pagina <= 1}
                        onClick={() => setPagina((p) => p - 1)}
                      >
                        Anterior
                      </Button>
                      <span>
                        {pagina}/{previa.data.paginas}
                      </span>
                      <Button
                        variant="outline"
                        disabled={pagina >= previa.data.paginas}
                        onClick={() => setPagina((p) => p + 1)}
                      >
                        Próxima
                      </Button>
                    </div>
                  </div>
                </>
              )
            )}
            <label className="flex items-start gap-3 rounded border p-3 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={aceite}
                onChange={(e) => setAceite(e.target.checked)}
                disabled={ocupado || !previa.data}
              />
              <span>{s.declaracao}</span>
            </label>
          </div>
        )}
        {processando && (
          <div role="status" className="space-y-2">
            <p className="text-sm">{s?.mensagem}</p>
            <Progress value={s?.progresso} />
          </div>
        )}
        <DialogFooter className="gap-2">
          <Button variant="outline" disabled={ocupado} onClick={onClose}>
            Fechar
          </Button>
          {s && !processando && etapa >= 2 && (
            <Button
              variant="outline"
              disabled={ocupado}
              onClick={() =>
                executar(async () => {
                  await documentalApi.etapa(s.id, 'carregar');
                  setEtapa(0);
                  setAceite(false);
                  setBeneficiaria('');
                })
              }
            >
              Refazer levantamento
            </Button>
          )}
          {etapa === 3 && (
            <>
              <Button
                variant="outline"
                disabled={ocupado}
                onClick={() => setEtapa(2)}
              >
                Voltar às unidades
              </Button>
              <Button
                disabled={
                  !aceite ||
                  ocupado ||
                  !previa.data ||
                  previa.isFetching ||
                  !!previa.error
                }
                onClick={importar}
              >
                {ocupado ? 'Iniciando…' : 'Importar'}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
