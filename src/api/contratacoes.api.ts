import apiClient from './client'
import { isAxiosError } from 'axios'
import type { IContratacao, CriarContratacaoData } from '@/types'

export interface ContratacaoJaImportada {
  code: 'CONTRATACAO_JA_IMPORTADA'
  identContratacao: string
  uasgParticipante: string
  message: string
}

export function getContratacaoJaImportada(error: unknown): ContratacaoJaImportada | null {
  if (!isAxiosError<ContratacaoJaImportada>(error) || error.response?.status !== 409) return null
  const data = error.response.data
  return data?.code === 'CONTRATACAO_JA_IMPORTADA'
    && typeof data.identContratacao === 'string'
    && typeof data.uasgParticipante === 'string'
    && typeof data.message === 'string'
    ? data : null
}

export const contratacoesApi = {
  async listar(): Promise<IContratacao[]> {
    const { data } = await apiClient.get<IContratacao[]>('/contratacoes')
    return data
  },

  async listarPorUnidade(identUnidade: string): Promise<IContratacao[]> {
    const { data } = await apiClient.get<IContratacao[]>(`/contratacoes/unidade/${encodeURIComponent(identUnidade)}`)
    return data
  },

  async obter(identificador: string): Promise<IContratacao> {
    const { data } = await apiClient.get<IContratacao>(`/contratacoes/${encodeURIComponent(identificador)}`)
    return data
  },

  async criar(contratacaoData: CriarContratacaoData): Promise<{ contratacao: IContratacao; jobId: string; reimport?: boolean; message?: string }> {
    const { data } = await apiClient.post<{ contratacao: IContratacao; jobId: string; reimport?: boolean; message?: string }>('/contratacoes', contratacaoData)
    return data
  },

  async atualizar(identificador: string, data: Partial<IContratacao>): Promise<IContratacao> {
    const { data: result } = await apiClient.patch<IContratacao>(`/contratacoes/${encodeURIComponent(identificador)}`, data)
    return result
  },

  async deletar(identificador: string, identUnidadeBeneficiaria?: string): Promise<void> {
    await apiClient.delete(`/contratacoes/${encodeURIComponent(identificador)}`, {
      data: identUnidadeBeneficiaria ? { identUnidadeBeneficiaria } : undefined,
    })
  },
}
