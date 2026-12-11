import { useQuery } from "@tanstack/react-query";
import api from "@/api/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
export function ContratoPeriodos({ id }: { id: string }) {
  const { data, isError } = useQuery({
    queryKey: ["contrato-periodos", id],
    queryFn: async () =>
      (await api.get(`/contratos/fluxos/periodos/${encodeURIComponent(id)}`))
        .data as any[],
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Períodos do contrato</CardTitle>
      </CardHeader>
      <CardContent>
        {isError ? (
          <p>Não foi possível consultar os períodos.</p>
        ) : !data?.length ? (
          <p>Nenhum período registrado.</p>
        ) : (
          <div className="space-y-3">
            {data.map((p) => (
              <div key={p.id} className="border rounded p-3">
                <p className="font-medium">
                  {p.chaveTermo === "BASE_EXISTENTE"
                    ? "Cadastro anterior à implantação dos períodos"
                    : `Termo ${p.chaveTermo}`}{" "}
                  · {p.superadoEm ? "Superado" : "Atual"}
                </p>
                <p>
                  {p.inicio.slice(0, 10).split("-").reverse().join("/")} a{" "}
                  {p.fim?.slice(0, 10).split("-").reverse().join("/") ||
                    "Sem término"}
                </p>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
