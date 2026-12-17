import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  BusinessProfileDTO,
  CampaignDTO,
  CheckoutQuoteDTO,
  ConversationDTO,
  CreatorCard,
  CreatorProfileDTO,
  CreatorSearchInput,
  DealDetailDTO,
  DealListGroup,
  DealSummaryDTO,
  EarningsDTO,
  LegalProfileDTO,
  HelpArticleDTO,
  MessageDTO,
  MyCreatorProfileDTO,
  MyPromotionDTO,
  NotificationDTO,
  Page,
  LegalDocumentsDTO, PublicConfigDTO,
  MatchRequestSummary,
  RecommendedBusiness,
  StatsDTO,
  SupportTicketDTO,
  ActivityEventDTO,
  ApplicationDTO,
} from '@cm/shared';
import { api } from './index';

export const qk = {
  config: ['config'] as const,
  promotion: ['me', 'promotion'] as const,
  creators: (f: object) => ['creators', f] as const,
  creator: (id: string) => ['creator', id] as const,
  myCreator: ['me', 'creator-profile'] as const,
  myBusiness: ['me', 'business-profile'] as const,
  deals: (group: string) => ['deals', group] as const,
  dealsRoot: ['deals'] as const,
  deal: (id: string) => ['deal', id] as const,
  activity: (id: string) => ['deal', id, 'activity'] as const,
  checkout: (id: string) => ['deal', id, 'checkout'] as const,
  conversations: ['conversations'] as const,
  messages: (id: string) => ['conversations', id, 'messages'] as const,
  notifications: ['notifications'] as const,
  articles: (q: string, c: string) => ['help', q, c] as const,
  article: (slug: string) => ['help', 'article', slug] as const,
  tickets: ['support', 'tickets'] as const,
  ticket: (id: string) => ['support', 'ticket', id] as const,
  earnings: ['earnings'] as const,
  legal: ['legal'] as const,
  stats: (range: string) => ['stats', range] as const,
  campaigns: (f: object) => ['campaigns', f] as const,
  campaign: (id: string) => ['campaign', id] as const,
  applications: ['me', 'applications'] as const,
  saved: ['saved-creators'] as const,
};

export function useConfig() {
  return useQuery({ queryKey: qk.config, queryFn: () => api.get<PublicConfigDTO>('/v1/config', { anonymous: true }), staleTime: 5 * 60_000 });
}

export function usePromotion(enabled = true) {
  return useQuery({ queryKey: qk.promotion, queryFn: () => api.get<MyPromotionDTO>('/v1/me/promotion'), enabled, staleTime: 5 * 60_000 });
}

export type CreatorFilters = Omit<CreatorSearchInput, 'cursor' | 'limit'>;

export function useCreatorSearch(filters: CreatorFilters) {
  return useInfiniteQuery({
    queryKey: qk.creators(filters),
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      api.get<Page<CreatorCard>>('/v1/creators', { query: { ...(filters as Record<string, string | number | boolean | undefined>), cursor: pageParam, limit: 20 }, signal }),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useCreator(id: string) {
  return useQuery({ queryKey: qk.creator(id), queryFn: () => api.get<CreatorProfileDTO>(`/v1/creators/${id}`), enabled: !!id });
}

export function useSavedCreators() {
  return useQuery({ queryKey: qk.saved, queryFn: () => api.get<Page<CreatorProfileDTO>>('/v1/saved-creators') });
}

export function useMyCreatorProfile(enabled = true) {
  return useQuery({ queryKey: qk.myCreator, queryFn: () => api.get<MyCreatorProfileDTO>('/v1/creator/profile'), enabled });
}

export function useMyBusinessProfile(enabled = true) {
  return useQuery({ queryKey: qk.myBusiness, queryFn: () => api.get<BusinessProfileDTO>('/v1/business/profile'), enabled });
}

export interface DealListResponse extends Page<DealSummaryDTO> {
  counts?: Partial<Record<DealListGroup, number>>;
}

export function useDeals(group: DealListGroup | 'all') {
  return useQuery({
    queryKey: qk.deals(group),
    queryFn: () => api.get<DealListResponse>('/v1/deals', { query: { group: group === 'all' ? undefined : group, limit: 50 } }),
  });
}

export function useDeal(id: string, opts: { refetchInterval?: number | false } = {}) {
  return useQuery({
    queryKey: qk.deal(id),
    queryFn: () => api.get<DealDetailDTO>(`/v1/deals/${id}`),
    enabled: !!id,
    refetchInterval: opts.refetchInterval,
  });
}

export function useDealActivity(id: string, enabled: boolean) {
  return useQuery({ queryKey: qk.activity(id), queryFn: () => api.get<ActivityEventDTO[]>(`/v1/deals/${id}/activity`), enabled });
}

export function useCheckoutQuote(id: string) {
  return useQuery({ queryKey: qk.checkout(id), queryFn: () => api.get<CheckoutQuoteDTO>(`/v1/deals/${id}/checkout`), enabled: !!id, staleTime: 0 });
}

export function useConversations() {
  return useQuery({
    queryKey: qk.conversations,
    queryFn: () => api.get<{ items: ConversationDTO[]; totalUnread?: number }>('/v1/conversations'),
  });
}

export function useMessages(id: string) {
  return useQuery({
    queryKey: qk.messages(id),
    queryFn: () => api.get<{ items: MessageDTO[]; hasMore: boolean }>(`/v1/conversations/${id}/messages`, { query: { limit: 100 } }),
    enabled: !!id,
    refetchInterval: 10_000,
  });
}

export function useNotifications() {
  return useQuery({
    queryKey: qk.notifications,
    queryFn: () => api.get<{ items: NotificationDTO[]; nextCursor: number | null; unreadCount: number }>('/v1/notifications'),
    refetchInterval: 60_000,
  });
}

export function useHelpArticles(q: string, category: string) {
  return useQuery({
    queryKey: qk.articles(q, category),
    queryFn: () => api.get<{ items: HelpArticleDTO[] }>('/v1/help/articles', { query: { q: q || undefined, category: category || undefined } }),
  });
}

export function useHelpArticle(slug: string) {
  return useQuery({ queryKey: qk.article(slug), queryFn: () => api.get<HelpArticleDTO>(`/v1/help/articles/${encodeURIComponent(slug)}`), enabled: !!slug });
}

export function useTickets() {
  return useQuery({ queryKey: qk.tickets, queryFn: () => api.get<{ items: SupportTicketDTO[] }>('/v1/support/tickets') });
}

export function useTicket(id: string) {
  return useQuery({ queryKey: qk.ticket(id), queryFn: () => api.get<SupportTicketDTO>(`/v1/support/tickets/${id}`), enabled: !!id });
}

export function useLegal(enabled = true) {
  return useQuery({ queryKey: qk.legal, queryFn: () => api.get<LegalProfileDTO>('/v1/legal'), enabled });
}

export function useRecommendedBusinesses(enabled = true) {
  return useQuery({ queryKey: ['match', 'businesses'] as const, queryFn: () => api.get<{ items: RecommendedBusiness[] }>('/v1/match/businesses'), enabled });
}

export function useRecentMatchRequests() {
  return useQuery({ queryKey: ['match', 'requests'] as const, queryFn: () => api.get<{ items: MatchRequestSummary[] }>('/v1/match/requests') });
}

export function useInterestedCreators(enabled = true) {
  return useQuery({ queryKey: ['match', 'interested'] as const, queryFn: () => api.get<{ items: CreatorCard[] }>('/v1/match/interested'), enabled });
}

export function useEarnings() {
  return useQuery({ queryKey: qk.earnings, queryFn: () => api.get<EarningsDTO>('/v1/earnings') });
}

export function useStats(from?: string, to?: string) {
  return useQuery({
    queryKey: qk.stats(`${from ?? ''}:${to ?? ''}`),
    queryFn: () => api.get<StatsDTO>('/v1/stats', { query: { from, to } }),
  });
}

export function useCampaigns(filters: { q?: string; category?: string }) {
  return useQuery({
    queryKey: qk.campaigns(filters),
    queryFn: () => api.get<Page<CampaignDTO>>('/v1/campaigns', { query: { ...filters, limit: 30 } }),
  });
}

export function useCampaign(id: string) {
  return useQuery({ queryKey: qk.campaign(id), queryFn: () => api.get<CampaignDTO>(`/v1/campaigns/${id}`), enabled: !!id });
}

export function useMyApplications() {
  return useQuery({ queryKey: qk.applications, queryFn: () => api.get<{ items: ApplicationDTO[] } | ApplicationDTO[]>('/v1/my/applications') });
}

/** Invalidate everything a deal mutation can affect. */
export function useInvalidateDeal() {
  const qc = useQueryClient();
  return (id: string, fresh?: DealDetailDTO) => {
    if (fresh) qc.setQueryData(qk.deal(id), fresh);
    void qc.invalidateQueries({ queryKey: qk.dealsRoot });
    void qc.invalidateQueries({ queryKey: qk.deal(id) });
    void qc.invalidateQueries({ queryKey: qk.earnings });
    void qc.invalidateQueries({ queryKey: qk.notifications });
    void qc.invalidateQueries({ queryKey: qk.conversations });
  };
}

export function useLegalDocuments() {
  return useQuery({ queryKey: ['legal-documents'] as const, queryFn: () => api.get<LegalDocumentsDTO>('/v1/legal-documents', { anonymous: true }), staleTime: 10 * 60_000 });
}
