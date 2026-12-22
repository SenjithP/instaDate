import { apiRequest } from './apiClient';

export type SupportCategory = 'AGE_RESTRICTION' | 'ACCOUNT_ACCESS' | 'SAFETY' | 'OTHER';
export type SupportStatus = 'OPEN' | 'IN_REVIEW' | 'IN_PROGRESS' | 'RESOLVED';

export interface SupportTicketItem {
  id: string;
  category: SupportCategory;
  contactEmail: string;
  message: string;
  status: SupportStatus;
  createdAt: string;
  updatedAt: string;
}

export const supportApi = {
  createTicket(input: {
    category: SupportCategory;
    contactEmail: string;
    message: string;
    clientSubmissionId?: string;
  }): Promise<{ deduplicated?: boolean; ticket: SupportTicketItem }> {
    return apiRequest('/api/v1/support/tickets', {
      method: 'POST',
      body: input,
      authenticated: true,
    });
  },

  listTickets(): Promise<{ tickets: SupportTicketItem[] }> {
    return apiRequest('/api/v1/support/tickets', {
      method: 'GET',
      authenticated: true,
    });
  },

  getTicket(ticketId: string): Promise<{ ticket: SupportTicketItem }> {
    return apiRequest(`/api/v1/support/tickets/${encodeURIComponent(ticketId)}`, {
      method: 'GET',
      authenticated: true,
    });
  },
};
