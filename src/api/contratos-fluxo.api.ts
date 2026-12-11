import api, { API_BASE_URL } from "./client";
import { useAuthStore } from "@/store/auth.store";

export async function acompanharContrato(id: string): Promise<any> {
  const token = useAuthStore.getState().token;
  const r = await fetch(
    `${API_BASE_URL}/contratos/fluxos/tarefas/${encodeURIComponent(id)}/stream`,
    {
      headers: {
        Accept: "text/event-stream",
        Authorization: `Bearer ${token}`,
      },
    },
  );
  if (!r.ok || !r.body)
    throw Error(
      "Não foi possível acompanhar a operação. Recarregue a página para retomá-la.",
    );
  const reader = r.body.getReader(),
    decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      buffer = buffer.replace(/\r\n/g, "\n");
      let index: number;
      while ((index = buffer.indexOf("\n\n")) >= 0) {
        const frame = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        const line = frame.split("\n").find((x) => x.startsWith("data:"));
        if (!line) continue;
        const task = JSON.parse(line.slice(5));
        if (task.status === "CONCLUIDA") return task.resultado;
        if (task.status === "FALHOU")
          throw Error(task.resultado?.message || "Falha na operação.");
      }
    }
  } finally {
    await reader.cancel();
  }
  throw Error(
    "A conexão terminou. Recarregue a página para recuperar o resultado persistido.",
  );
}
export async function iniciarContrato(tipo: string, entrada: unknown) {
  return (await api.post("/contratos/fluxos/tarefas", { tipo, entrada }))
    .data as { id: string };
}
