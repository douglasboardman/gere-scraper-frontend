import api from './client'
export interface SessaoDocumental {
  id: string; status: string; progresso: number; mensagem: string; hash: string | null;
  cidade?: string | null; novoJobId: string | null; identContratacao: string;
  unidade: { identificador: string; uasg: string; nome: string; cidade: string | null; codigo: string | null };
  cidades: { cidade: string; denominacao?: string; identUnidadeBeneficiaria: string | null; itens: number; atas: number; corresponde: boolean }[];
  pendencias: string[];
  modelos: { ata: string; modelo: string; linhas: number }[];
  atas: number; expiraEm: string; declaracao: string;
}
export interface PreviaDocumental {
  hash: string; identUnidadeBeneficiaria: string; pagina: number; paginas: number; quantidadeItens: number; valorTotal: string;
  itens: { item: number; descricao: string; quantidade: string; valorUnitario: string; valorTotal: string; ata: string; url: string; pagina: number; textoParticipante?: string }[];
}
const base = '/importacoes-documentais'
export const documentalApi = {
  retomar: async () => (await api.get<{ jobId: string; novoJobId: string | null; status: string } | null>(base)).data,
  iniciar: async (jobId: string) => (await api.post<SessaoDocumental>(base, { jobId })).data,
  cancelar: async (jobId: string) => { await api.patch(`${base}/${jobId}/cancelar`) },
  obter: async (id: string) => (await api.get<SessaoDocumental>(`${base}/${id}`)).data,
  etapa: async (id: string, etapa: 'carregar' | 'extrair') => (await api.post<SessaoDocumental>(`${base}/${id}/${etapa}`)).data,
  previa: async (id: string, identUnidadeBeneficiaria: string, pagina: number) => (await api.get<PreviaDocumental>(`${base}/${id}/previa`, { params: { identUnidadeBeneficiaria, pagina } })).data,
  confirmar: async (id: string, identUnidadeBeneficiaria: string, hash: string) => (await api.post<{ jobId: string; identContratacao: string }>(`${base}/${id}/confirmar`, { identUnidadeBeneficiaria, hash, declaracao: true })).data,
}
