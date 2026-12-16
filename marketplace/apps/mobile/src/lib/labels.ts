import type { MarketingGoal } from '@cm/shared';

export const BUSINESS_TYPES = [
  { value: 'cafe_restaurant', label: 'Café or restaurant' },
  { value: 'retail', label: 'Retail' },
  { value: 'beauty_salon', label: 'Beauty or salon' },
  { value: 'fitness', label: 'Fitness' },
  { value: 'hospitality', label: 'Hotel or hospitality' },
  { value: 'events', label: 'Events' },
  { value: 'ecommerce', label: 'Online store' },
  { value: 'services', label: 'Services' },
  { value: 'other', label: 'Other' },
] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number]['value'];

export const MARKETING_GOAL_LABELS: Record<MarketingGoal, string> = {
  awareness: 'Get more people to know us',
  content_creation: 'Get content for our own channels',
  visits: 'Bring people in store',
  sales: 'Drive online sales',
  launch_event: 'Promote a launch or event',
  other: 'Something else',
};

export const LANGUAGES = ['English', 'Arabic', 'Hindi', 'Urdu', 'Tagalog', 'French', 'Russian'] as const;
