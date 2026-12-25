export type StreamFormat = 'HLS' | 'TS' | 'MP4' | 'UDP' | 'OTHER';
export type StreamEngine = 'auto' | 'hls' | 'mpegts';
export type SourceId = 'master1' | 'master2' | 'local';

export interface Channel {
  id: string;
  name: string;
  url: string;
  group: string;
  logo?: string;
  format: StreamFormat;
  sourceId: SourceId;
  sourceLabel: string;
  isHttpOnly: boolean;
}

export interface PlaylistSourceStatus {
  id: SourceId;
  label: string;
  url: string;
  status: 'idle' | 'loading' | 'online' | 'error';
  count: number;
  error?: string;
  updatedAt?: string;
}

export interface PackagePlan {
  id: string;
  code: string;
  name: string;
  durationDays: number;
  priceLabel: string;
  description: string;
}

export interface AppConfig {
  brandName: string;
  brandTagline: string;
  whatsappNumber: string;
  paymentInfo: string;
  promoTitle: string;
  promoDescription: string;
  allowTrialPreview: boolean;
  packages: PackagePlan[];
  masterSources: Array<{
    id: 'master1' | 'master2';
    label: string;
    url: string;
  }>;
}

export interface LicenseState {
  active: boolean;
  mode: 'code' | 'trial';
  code?: string;
  deviceId: string;
  packageName: string;
  packageCode: string;
  activatedAt: string;
  expiresAt: string;
}
