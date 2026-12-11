import { acompanharContrato, iniciarContrato } from "@/api/contratos-fluxo.api";
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import api from "@/api/client";
import { unidadesApi } from "@/api/unidades.api";
import { usePermission } from "@/hooks/usePermission";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { getApiErrorMessage } from "@/lib/api-error";
import { toast } from "sonner";

const base = "/contratos/fluxos";
const dataCivil = (v?: string) =>
  v ? v.slice(0, 10).split("-").reverse().join("/") : "—";
const moeda = (v: unknown) =>
  Number(v).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 5,
  });
interface Linha {
  numero: string;
  identItem: string;
  descricao: string;
  preco: string;
  quantidade: string;
}
interface Operacao {
  id: string;
  hash: string;
  status: string;
  previa: {
    oficial: any;
    termo: any;
    itens: Linha[];
    anteriores: any[];
    requisicoes?: { identificador: string; status: string }[];
  };
  resultado?: { identContrato: string };
}
export function ContratoFluxoPage({
  renovacao = false,
}: {
  renovacao?: boolean;
}) {
  const { isAdmin, can } = usePermission(),
    navigate = useNavigate(),
    qc = useQueryClient(),
    [params, setParams] = useSearchParams();
  const [unidade, setUnidade] = useState(params.get("identUnidade") || ""),
    [selecionado, setSelecionado] = useState(""),
    [candidatos, setCandidatos] = useState<any[]>([]),
    [op, setOp] = useState<Operacao | null>(null),
    [consumos, setConsumos] = useState<Record<string, string>>({}),
    [busy, setBusy] = useState(false),
    [mensagem, setMensagem] = useState(""),
    [erro, setErro] = useState("");
  const unidades = useQuery({
    queryKey: ["unidades"],
    queryFn: unidadesApi.listar,
    enabled: isAdmin,
  });
  const lista = useQuery({
    queryKey: ["contrato-fluxo", renovacao, unidade],
    queryFn: async () =>
      (
        await api.get(`${base}/${renovacao ? "renovaveis" : "importaveis"}`, {
          params: { identUnidade: unidade || undefined },
        })
      ).data as any[],
    enabled: !isAdmin || !!unidade,
  });
  useEffect(() => {
    const id = params.get("operacao"),
      task = params.get("tarefa");
    if (id)
      api
        .get(`${base}/operacoes/${encodeURIComponent(id)}`)
        .then((r) => setOp(r.data))
        .catch((e) => setErro(getApiErrorMessage(e)));
    if (task)
      void executar(async () => {
        const { data: t } = await api.get(
          `${base}/operacoes/${encodeURIComponent(task)}`,
        );
        const data = await acompanharContrato(task);
        if (t.tipo === "TAREFA_CANDIDATOS") {
          setSelecionado(t.previa.identContratacao);
          setCandidatos(data);
        } else if (t.tipo === "TAREFA_PREPARAR") receberPrevia(data);
        else
          navigate(
            `/contratos/detalhe?id=${encodeURIComponent(data.identContrato)}`,
          );
      });
  }, []);
  async function executar(fn: () => Promise<void>) {
    setBusy(true);
    setErro("");
    setMensagem("");
    try {
      await fn();
    } catch (e) {
      setErro(getApiErrorMessage(e, "Não foi possível concluir a operação."));
    } finally {
      setBusy(false);
    }
  }
  async function trabalho(tipo: string, entrada: any) {
    const task = await iniciarContrato(tipo, {
      ...entrada,
      identUnidade: unidade || undefined,
    });
    setParams({
      ...(unidade ? { identUnidade: unidade } : {}),
      tarefa: task.id,
    });
    return acompanharContrato(task.id);
  }
  async function preparar(idPncp?: string) {
    await executar(async () => {
      const data = await trabalho(
        "PREPARAR",
        renovacao
          ? { identContrato: selecionado }
          : { identContratacao: selecionado, idPncp },
      );
      receberPrevia(data);
    });
  }
  function receberPrevia(data: any) {
    if (data.semNovidades || data.futuro) {
      setMensagem(data.message);
      setParams(unidade ? { identUnidade: unidade } : {});
      return;
    }
    setOp(data);
    setConsumos({});
    setParams({
      ...(unidade ? { identUnidade: unidade } : {}),
      operacao: data.id,
    });
  }
  if (!can("create:contratos"))
    return <p>Acesso restrito à gestão de contratos.</p>;
  if (op?.status === "CONCLUIDA")
    return (
      <div className="p-6 space-y-4">
        <PageHeader
          title="Operação concluída"
          subtitle="Os dados e o histórico do contrato foram registrados."
        />
        <Button
          onClick={() =>
            navigate(
              `/contratos/detalhe?id=${encodeURIComponent(op.resultado!.identContrato)}`,
            )
          }
        >
          Abrir contrato
        </Button>
      </div>
    );
  return (
    <div className="p-6 max-w-6xl mx-auto space-y-5">
      <PageHeader
        title={renovacao ? "Carregar Renovação" : "Importar Contrato"}
        subtitle={
          renovacao
            ? "Consulte o termo publicado e confira o novo período e seus fornecimentos."
            : "Importe um contrato publicado de uma contratação da Lei 14.133 já registrada pela unidade."
        }
      />
      {isAdmin && (
        <label className="block">
          Unidade
          <select
            className="block border rounded p-2 w-full"
            value={unidade}
            disabled={busy || !!op}
            onChange={(e) => {
              setUnidade(e.target.value);
              setSelecionado("");
              setCandidatos([]);
            }}
          >
            <option value="">Selecione a unidade</option>
            {unidades.data?.map((u) => (
              <option key={u.identificador} value={u.identificador}>
                {u.uasg} — {u.nome}
              </option>
            ))}
          </select>
        </label>
      )}
      {erro && (
        <p
          role="alert"
          className="border border-destructive text-destructive p-3 rounded"
        >
          {erro}
        </p>
      )}
      {mensagem && (
        <p role="status" className="border p-4 rounded">
          {mensagem}
        </p>
      )}
      {!op && (
        <Card>
          <CardContent className="p-5 space-y-4">
            <label className="block">
              {renovacao ? "Contrato" : "Contratação"}
              <select
                className="block border rounded p-2 w-full"
                value={selecionado}
                disabled={busy}
                onChange={(e) => {
                  setSelecionado(e.target.value);
                  setCandidatos([]);
                  setMensagem("");
                }}
              >
                <option value="">Selecione</option>
                {lista.data?.map((c) => (
                  <option key={c.identificador} value={c.identificador}>
                    {c.numContrato || c.numEdital} —{" "}
                    {c.fornecedor?.nome || c.objeto}
                  </option>
                ))}
              </select>
            </label>
            {lista.isLoading && <p>Carregando…</p>}
            {lista.isError && (
              <p role="alert">
                Não foi possível carregar a lista.{" "}
                <Button variant="outline" onClick={() => lista.refetch()}>
                  Tentar novamente
                </Button>
              </p>
            )}
            {lista.data?.length === 0 && (
              <p>Nenhum registro elegível para esta unidade.</p>
            )}
            <Button
              disabled={busy || !selecionado}
              onClick={() =>
                renovacao
                  ? preparar()
                  : executar(async () => {
                      const data = await trabalho("CANDIDATOS", {
                        identContratacao: selecionado,
                      });
                      setCandidatos(data);
                      setParams(unidade ? { identUnidade: unidade } : {});
                      if (!data.length)
                        setMensagem(
                          "Nenhum contrato publicado foi localizado para esta unidade.",
                        );
                    })
              }
            >
              {renovacao
                ? "Consultar renovação"
                : "Buscar contratos publicados"}
            </Button>
            {candidatos.map((c) => (
              <div
                key={c.id}
                className="border p-3 rounded flex justify-between gap-3"
              >
                <span>
                  {c.numero} — {c.fornecedor}
                </span>
                <Button
                  disabled={busy || c.jaImportado}
                  onClick={() => preparar(c.id)}
                >
                  {c.jaImportado ? "Já importado" : "Conferir itens"}
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
      {op && (
        <>
          <Card>
            <CardContent className="p-5 space-y-3">
              <h2 className="font-semibold">
                Conferência do contrato {op.previa.oficial.numeroContrato}
              </h2>
              <p>{op.previa.oficial.nomeRazaoSocialFornecedor}</p>
              <p>
                Período: {dataCivil(op.previa.termo.inicio)} a{" "}
                {dataCivil(op.previa.termo.fim)} · Termo:{" "}
                {op.previa.termo.chave}
              </p>
              <p>Valor global: {moeda(op.previa.oficial.valorGlobal)}</p>
              <p>
                Informe o consumo já ocorrido neste período. Confirme zero
                quando não houver consumo. O saldo anterior fica no histórico e
                não será somado.
              </p>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() =>
                  setConsumos(
                    Object.fromEntries(
                      op.previa.itens.map((i) => [i.numero, "0"]),
                    ),
                  )
                }
              >
                Declaro que não houve consumo neste período
              </Button>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr>
                      {[
                        "Item",
                        "Descrição",
                        "Preço anterior",
                        "Preço novo",
                        "Quantidade",
                        "Consumo no período",
                        "Saldo novo",
                      ].map((x) => (
                        <th className="text-left p-2" key={x}>
                          {x}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {op.previa.itens.map((i) => (
                      <tr className="border-t" key={i.numero}>
                        <td className="p-2">{i.numero}</td>
                        <td>{i.descricao}</td>
                        <td>
                          {moeda(
                            op.previa.anteriores.find(
                              (f) => f.identItem === i.identItem,
                            )?.valUnitHomologado ?? 0,
                          )}
                        </td>
                        <td>{moeda(i.preco)}</td>
                        <td>{i.quantidade}</td>
                        <td>
                          <Input
                            aria-label={`Consumo do item ${i.numero}`}
                            inputMode="decimal"
                            value={consumos[i.numero] ?? ""}
                            onChange={(e) =>
                              setConsumos({
                                ...consumos,
                                [i.numero]: e.target.value,
                              })
                            }
                          />
                        </td>
                        <td>
                          {consumos[i.numero] === undefined
                            ? "—"
                            : (
                                Number(i.quantidade) -
                                Number(consumos[i.numero].replace(",", "."))
                              ).toLocaleString("pt-BR", {
                                maximumFractionDigits: 5,
                              })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p>
                Os fornecimentos anteriores serão preservados. Requisições já
                aprovadas ou empenhadas manterão seus vínculos e valores.
              </p>
              {op.previa.requisicoes?.length ? (
                <div className="space-y-2">
                  <p>Requisições vinculadas aos fornecimentos anteriores:</p>
                  {op.previa.requisicoes.map((r) => (
                    <p key={r.identificador}>
                      <a
                        className="underline"
                        href={`/requisicoes/detalhe?id=${encodeURIComponent(r.identificador)}`}
                      >
                        {r.identificador}
                      </a>{" "}
                      — {r.status}
                    </p>
                  ))}
                  {op.previa.requisicoes.some(
                    (r) => r.status === "Enviada",
                  ) && (
                    <p role="alert">
                      Resolva as requisições enviadas antes de confirmar a
                      renovação e faça uma nova consulta.
                    </p>
                  )}
                </div>
              ) : null}
              {op.previa.anteriores.filter(
                (f) =>
                  !op.previa.itens.some((i) => i.identItem === f.identItem),
              ).length > 0 && (
                <p>
                  Há itens retirados do novo período. Seus fornecimentos
                  anteriores ficarão encerrados e preservados no histórico.
                </p>
              )}
              <div className="flex gap-3">
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setOp(null);
                    setParams(unidade ? { identUnidade: unidade } : {});
                    setConsumos({});
                  }}
                >
                  Voltar à consulta
                </Button>
                <Button
                  disabled={
                    busy ||
                    !!op.previa.requisicoes?.some(
                      (r) => r.status === "Enviada",
                    ) ||
                    op.previa.itens.some(
                      (i) =>
                        consumos[i.numero] === undefined ||
                        consumos[i.numero] === "",
                    )
                  }
                  onClick={() =>
                    executar(async () => {
                      const data = await trabalho("CONFIRMAR", {
                        id: op.id,
                        hash: op.hash,
                        consumos,
                      });
                      await qc.invalidateQueries();
                      toast.success("Operação concluída.");
                      setOp({ ...op, status: "CONCLUIDA", resultado: data });
                    })
                  }
                >
                  Confirmar {renovacao ? "renovação" : "importação"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </>
      )}
      {busy && (
        <p role="status" className="p-4 border rounded">
          Consultando as fontes oficiais e validando os dados. Aguarde…
        </p>
      )}
    </div>
  );
}
