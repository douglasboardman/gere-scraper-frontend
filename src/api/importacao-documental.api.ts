import api from './client'
export interface SessaoDocumental {
  id: string; status: string; progresso: number; mensagem: string; hash: string | null;
  cidade?: string | null; novoJobId: string | null; identContratacao: string;
  unidade: { uasg: string; nome: string; localidade: string | null };
  cidades: { cidade: string; itens: number; atas: number; corresponde: boolean }[];
  modelos: { ata: string; modelo: string; linhas: number }[];
  atas: number; expiraEm: string; declaracao: string;
}
export interface PreviaDocumental {
  hash: string; pagina: number; paginas: number; quantidadeItens: number; valorTotal: string;
  itens: { item: number; descricao: string; quantidade: string; valorUnitario: string; valorTotal: string; ata: string; url: string; pagina: number }[];
}
const base = '/importacoes-documentais'
export const documentalApi = {
  retomar: async () => (await api.get<{ jobId: string; novoJobId: string | null; status: string } | null>(base)).data,
  iniciar: async (jobId: string) => (await api.post<SessaoDocumental>(base, { jobId })).data,
  obter: async (id: string) => (await api.get<SessaoDocumental>(`${base}/${id}`)).data,
  etapa: async (id: string, etapa: 'carregar' | 'extrair') => (await api.post<SessaoDocumental>(`${base}/${id}/${etapa}`)).data,
  previa: async (id: string, cidade: string, pagina: number) => (await api.get<PreviaDocumental>(`${base}/${id}/previa`, { params: { cidade, pagina } })).data,
  confirmar: async (id: string, cidade: string, hash: string) => (await api.post<{ jobId: string; identContratacao: string }>(`${base}/${id}/confirmar`, { cidade, hash, declaracao: true })).data,
}
